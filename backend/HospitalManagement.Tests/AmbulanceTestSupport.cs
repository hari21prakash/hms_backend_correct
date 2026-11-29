using HospitalManagement.Api.Data;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Helpers;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace HospitalManagement.Tests;

/// <summary>Records every real-time event instead of sending it.</summary>
public sealed class RecordingAmbulanceBroadcaster : IAmbulanceBroadcaster
{
    public List<DispatchRequestDto> Created { get; } = [];
    public List<(DispatchRequestDto Request, PublicTrackingDto Public)> Changed { get; } = [];
    public List<DispatchAssignmentDto> Assignments { get; } = [];
    public List<(AmbulanceLocationEventDto Dispatch, PublicLocationUpdateDto Public, Guid RequestId)> Locations { get; } = [];
    public List<AmbulanceAvailabilityEventDto> Availability { get; } = [];
    public List<(Guid RequestId, string Number)> Arrivals { get; } = [];

    public Task RequestCreatedAsync(DispatchRequestDto request) { Created.Add(request); return Task.CompletedTask; }
    public Task RequestChangedAsync(DispatchRequestDto request, PublicTrackingDto publicView) { Changed.Add((request, publicView)); return Task.CompletedTask; }
    public Task AssignmentChangedAsync(DispatchAssignmentDto assignment) { Assignments.Add(assignment); return Task.CompletedTask; }
    public Task LocationChangedAsync(AmbulanceLocationEventDto dispatchEvent, PublicLocationUpdateDto publicUpdate, Guid requestId) { Locations.Add((dispatchEvent, publicUpdate, requestId)); return Task.CompletedTask; }
    public Task AmbulanceAvailabilityChangedAsync(AmbulanceAvailabilityEventDto availability) { Availability.Add(availability); return Task.CompletedTask; }
    public Task AmbulanceArrivedAsync(Guid requestId, string requestNumber, DateTime arrivedAt) { Arrivals.Add((requestId, requestNumber)); return Task.CompletedTask; }
}

/// <summary>A complete in-memory ambulance system: services wired exactly like Program.cs, plus a hospital administrator.</summary>
public sealed class AmbulanceWorld : IAsyncDisposable
{
    public required AppDbContext Db { get; init; }
    /// <summary>The store behind <see cref="Db"/>: a test can open further contexts on it, as concurrent web requests would.</summary>
    public required DbContextOptions<AppDbContext> DbOptions { get; init; }
    public required RecordingAmbulanceBroadcaster Broadcaster { get; init; }
    public required AmbulanceRequestService Requests { get; init; }
    public required AmbulanceService Ambulances { get; init; }
    public required AmbulanceProviderService Providers { get; init; }
    public required AmbulanceDispatchService Dispatch { get; init; }
    public required AmbulanceTrackingService Tracking { get; init; }
    public required User Admin { get; init; }
    public required AuditActor Staff { get; init; }
    public required AmbulanceCaller StaffCaller { get; init; }
    public static AmbulanceViewOptions FullView { get; } = new(IncludeLocation: true, IncludeDriver: true);

    public ValueTask DisposeAsync() => Db.DisposeAsync();

    public static async Task<AmbulanceWorld> CreateAsync(params IAmbulanceBroadcaster[] alsoSendTo)
    {
        var dbOptions = await TestSupport.CreateSeededOptionsAsync();
        var db = new AppDbContext(dbOptions);
        var role = await db.Roles.SingleAsync(item => item.Name == "Hospital Admin");
        var admin = new User
        {
            Id = Guid.NewGuid(), Email = "admin.amb@hospital.test", PasswordHash = "x",
            FirstName = "Hana", LastName = "Admin", RoleId = role.Id, IsActive = true,
        };
        db.Users.Add(admin);
        await db.SaveChangesAsync();

        var broadcaster = new RecordingAmbulanceBroadcaster();
        // Services get a composite so a test can ALSO exercise the real SignalR broadcaster; Broadcaster keeps the plain record.
        IAmbulanceBroadcaster used = alsoSendTo.Length == 0 ? broadcaster : new CompositeBroadcaster([broadcaster, .. alsoSendTo]);
        var requests = new AmbulanceRequestService(db, used);
        var publisher = new AmbulancePublisher(db, used, requests);
        return new AmbulanceWorld
        {
            Db = db,
            DbOptions = dbOptions,
            Broadcaster = broadcaster,
            Requests = requests,
            Ambulances = new AmbulanceService(db, used),
            Providers = new AmbulanceProviderService(db),
            Dispatch = new AmbulanceDispatchService(db, publisher),
            Tracking = new AmbulanceTrackingService(db, used, publisher),
            Admin = admin,
            Staff = new AuditActor(admin.Id, admin.Email, "Hospital Admin", "127.0.0.1"),
            StaffCaller = new AmbulanceCaller(admin.Id, null, null),
        };
    }

    public static AuditActor ActorOf(Guid userId, string email = "user@hospital.test", string role = "Ambulance Driver") => new(userId, email, role, "127.0.0.1");

    public async Task<(string Number, string Token, Guid Id)> BookAsync(double lat = 9.4500, double lon = 77.5500, string address = "NH 44, near the toll plaza")
    {
        var result = await Requests.CreateBookingAsync(new CreateAmbulanceBookingRequest
        {
            Latitude = lat, Longitude = lon, Address = address, EmergencyType = AmbulanceEmergencyType.Accident, InjuredCount = 2,
            RequesterName = "Witness", ContactPhone = "555-0199", Description = "Two-wheeler collision",
        }, CancellationToken.None);
        var id = await Db.AmbulanceRequests.AsNoTracking().Where(r => r.RequestNumber == result.RequestNumber).Select(r => r.Id).SingleAsync();
        return (result.RequestNumber, result.TrackingToken, id);
    }

    public async Task<Guid> AddHospitalDriverAsync(string email)
    {
        var driver = await Ambulances.CreateHospitalDriverAsync(new CreateAmbulanceDriverRequest
        {
            FirstName = "Dev", LastName = email.Split('@')[0], Email = email, Password = "validPassword123", Phone = "555-0111",
        }, StaffCaller, Staff, CancellationToken.None);
        return driver.UserId;
    }

    /// <summary>A hospital ambulance that is Available, active and has a driver: ready for dispatch.</summary>
    public async Task<(Guid AmbulanceId, Guid DriverId)> ReadyHospitalAmbulanceAsync(string vehicle, string driverEmail)
    {
        var created = await Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = vehicle, Type = AmbulanceType.AdvancedLifeSupport, Capacity = 2 },
            StaffCaller, Staff, FullView, CancellationToken.None);
        var driverId = await AddHospitalDriverAsync(driverEmail);
        await Ambulances.SetDriverAsync(created.Id, new SetAmbulanceDriverRequest { DriverUserId = driverId }, StaffCaller, Staff, FullView, CancellationToken.None);
        return (created.Id, driverId);
    }

    public async Task<AmbulanceRequestStatus> RequestStatusAsync(Guid requestId) =>
        await Db.AmbulanceRequests.AsNoTracking().Where(r => r.Id == requestId).Select(r => r.Status).SingleAsync();

    public async Task<AmbulanceStatus> AmbulanceStatusAsync(Guid ambulanceId) =>
        await Db.Ambulances.AsNoTracking().Where(a => a.Id == ambulanceId).Select(a => a.Status).SingleAsync();

    /// <summary>Drives one assignment up to (and including) the given step so tests can start from a specific state.</summary>
    public async Task<Guid> AssignAndDriveAsync(Guid requestId, Guid ambulanceId, Guid driverId, string upTo)
    {
        await Dispatch.AssignAsync(requestId, ambulanceId, Staff, FullView, CancellationToken.None);
        var actor = ActorOf(driverId);
        var steps = new List<Func<Task>>
        {
            () => Tracking.AcceptAsync(driverId, actor, CancellationToken.None),
            () => Tracking.StartTripAsync(driverId, actor, CancellationToken.None),
            () => Tracking.ArrivedAsync(driverId, actor, CancellationToken.None),
            () => Tracking.PatientPickedUpAsync(driverId, actor, CancellationToken.None),
            () => Tracking.CompleteAsync(driverId, actor, CancellationToken.None),
        };
        var names = new[] { "accept", "start", "arrived", "picked", "complete" };
        var count = upTo == "assigned" ? 0 : Array.IndexOf(names, upTo) + 1;
        for (var i = 0; i < count; i++) await steps[i]();
        return requestId;
    }

    /// <summary>Makes the next GPS update eligible again (the server throttles updates that arrive within a few seconds).</summary>
    public async Task AgeLastLocationAsync(Guid ambulanceId)
    {
        var ambulance = await Db.Ambulances.SingleAsync(a => a.Id == ambulanceId);
        if (ambulance.LastLocationAt is not null) ambulance.LastLocationAt = DateTime.UtcNow.AddSeconds(-30);
        await Db.SaveChangesAsync();
        Db.ChangeTracker.Clear();
    }
}

public sealed class CompositeBroadcaster(IReadOnlyList<IAmbulanceBroadcaster> targets) : IAmbulanceBroadcaster
{
    public Task RequestCreatedAsync(DispatchRequestDto request) => All(t => t.RequestCreatedAsync(request));
    public Task RequestChangedAsync(DispatchRequestDto request, PublicTrackingDto publicView) => All(t => t.RequestChangedAsync(request, publicView));
    public Task AssignmentChangedAsync(DispatchAssignmentDto assignment) => All(t => t.AssignmentChangedAsync(assignment));
    public Task LocationChangedAsync(AmbulanceLocationEventDto dispatchEvent, PublicLocationUpdateDto publicUpdate, Guid requestId) => All(t => t.LocationChangedAsync(dispatchEvent, publicUpdate, requestId));
    public Task AmbulanceAvailabilityChangedAsync(AmbulanceAvailabilityEventDto availability) => All(t => t.AmbulanceAvailabilityChangedAsync(availability));
    public Task AmbulanceArrivedAsync(Guid requestId, string requestNumber, DateTime arrivedAt) => All(t => t.AmbulanceArrivedAsync(requestId, requestNumber, arrivedAt));
    private async Task All(Func<IAmbulanceBroadcaster, Task> action) { foreach (var target in targets) await action(target); }
}

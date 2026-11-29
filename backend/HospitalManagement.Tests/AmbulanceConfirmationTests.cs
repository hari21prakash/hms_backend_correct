using System.Reflection;
using HospitalManagement.Api.Authorization;
using HospitalManagement.Api.Controllers;
using HospitalManagement.Api.Data;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Helpers;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>
/// Hospital/dispatch confirmation of pick-up and handover next to the driver's own buttons and the GPS detection:
/// every order of events, who is recorded, that exactly one transition is written, and that real concurrent requests cannot double-write.
/// (The in-memory provider does not enforce unique indexes or check constraints; see the other ambulance tests.)
/// </summary>
public class AmbulanceConfirmationTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private const double PickupLat = 9.4500, PickupLon = 77.5500;
    private const double HospitalLat = 9.5000, HospitalLon = 77.6000;
    private const double NearBy = 0.0003;        // about 33 m

    private sealed class Scenario : IAsyncDisposable
    {
        public required AmbulanceWorld World { get; init; }
        public required AmbulanceTrackingService Tracking { get; init; }
        public required AmbulanceDispatchService Dispatch { get; init; }
        public required ManualTimeProvider Clock { get; init; }
        public required StaticOptionsMonitor<AmbulanceAutomationOptions> Options { get; init; }
        public required Guid RequestId { get; init; }
        public required Guid AmbulanceId { get; init; }
        public required Guid DriverId { get; init; }
        public required AuditActor DriverActor { get; init; }
        public ValueTask DisposeAsync() => World.DisposeAsync();
    }

    /// <summary>Services on their OWN context over the same store, like a separate web request would get.</summary>
    private sealed class Separate : IAsyncDisposable
    {
        public required AppDbContext Db { get; init; }
        public required AmbulanceTrackingService Tracking { get; init; }
        public required AmbulanceDispatchService Dispatch { get; init; }
        public ValueTask DisposeAsync() => Db.DisposeAsync();
    }

    private static AmbulanceAutomationOptions WithHospital() =>
        new() { HospitalName = "City General", HospitalLatitude = HospitalLat, HospitalLongitude = HospitalLon };

    private static async Task<Scenario> StartAsync(AmbulanceAutomationOptions? options = null, bool accept = true)
    {
        var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync(PickupLat, PickupLon);
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("CONF 001", $"conf{Guid.NewGuid():N}@hospital.test");
        await world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);
        var clock = new ManualTimeProvider(DateTimeOffset.UtcNow.AddSeconds(2));
        var monitor = new StaticOptionsMonitor<AmbulanceAutomationOptions>(options ?? new AmbulanceAutomationOptions());
        var publisher = new AmbulancePublisher(world.Db, world.Broadcaster, world.Requests);
        var scenario = new Scenario
        {
            World = world, Clock = clock, Options = monitor, RequestId = booking.Id, AmbulanceId = ambulanceId, DriverId = driverId,
            DriverActor = AmbulanceWorld.ActorOf(driverId),
            Tracking = new AmbulanceTrackingService(world.Db, world.Broadcaster, publisher, monitor, clock),
            Dispatch = new AmbulanceDispatchService(world.Db, publisher, clock),
        };
        if (accept) await scenario.Tracking.AcceptAndStartAsync(driverId, scenario.DriverActor, Ct);
        return scenario;
    }

    private static Separate NewSeparate(Scenario s)
    {
        var db = new AppDbContext(s.World.DbOptions);
        var publisher = new AmbulancePublisher(db, s.World.Broadcaster, new AmbulanceRequestService(db, s.World.Broadcaster));
        return new Separate
        {
            Db = db,
            Tracking = new AmbulanceTrackingService(db, s.World.Broadcaster, publisher, s.Options, s.Clock),
            Dispatch = new AmbulanceDispatchService(db, publisher, s.Clock),
        };
    }

    private static Task<DriverLocationResultDto> PostAsync(Scenario s, double lat, double lon, int afterSeconds = 5)
    {
        s.Clock.Advance(TimeSpan.FromSeconds(afterSeconds));
        return s.Tracking.UpdateLocationAsync(s.DriverId, new DriverLocationRequest { Latitude = lat, Longitude = lon, AccuracyMeters = 10, SpeedKmh = 5 }, Ct, s.DriverActor);
    }

    private static Task<DriverLocationResultDto> AtPickupAsync(Scenario s) => PostAsync(s, PickupLat + NearBy, PickupLon);
    private static Task<DriverLocationResultDto> AtHospitalAsync(Scenario s) => PostAsync(s, HospitalLat + NearBy, HospitalLon);

    private static async Task<string?> UntilArrivalAsync(Func<Task<DriverLocationResultDto>> post, int max = 8)
    {
        for (var i = 0; i < max; i++)
        {
            var result = await post();
            if (result.ArrivalEvent is not null) return result.ArrivalEvent;
        }
        return null;
    }

    private static async Task ArriveByGpsAsync(Scenario s) => Assert.Equal("ArrivedAtPickup", await UntilArrivalAsync(() => AtPickupAsync(s)));

    private static async Task<DispatchRequestDto> RequestAsync(Scenario s) =>
        await s.Dispatch.GetRequestAsync(s.RequestId, AmbulanceWorld.FullView, Ct);

    private static Task<AmbulanceAssignment> AssignmentAsync(Scenario s) => s.World.Db.AmbulanceAssignments.AsNoTracking().SingleAsync();
    private static Task<int> HistoryCountAsync(Scenario s, string toStatus) =>
        s.World.Db.AmbulanceStatusHistories.AsNoTracking().CountAsync(h => h.RequestId == s.RequestId && h.ToStatus == toStatus);
    private static Task<string?> HistoryNoteAsync(Scenario s, string toStatus) =>
        s.World.Db.AmbulanceStatusHistories.AsNoTracking().Where(h => h.RequestId == s.RequestId && h.ToStatus == toStatus).Select(h => h.Note).SingleAsync();

    // ------------------------------------------------------------------------------------------------ pick-up
    [Fact]
    public async Task DispatcherConfirmsPickup_ItIsRecordedWithWhoWhenAndSource_AndTheDashboardIsTold()
    {
        await using var s = await StartAsync();
        await ArriveByGpsAsync(s);

        var waiting = (await RequestAsync(s)).ActiveAssignment!;
        Assert.Equal("Pickup", waiting.PendingConfirmation);                    // the dashboard shows it as waiting for confirmation
        Assert.Equal(AmbulanceRules.ArrivalAuto, waiting.ArrivalMethod);          // and that GPS detected the arrival

        s.Clock.Advance(TimeSpan.FromSeconds(5));
        var changed = s.World.Broadcaster.Changed.Count;
        var result = await s.Dispatch.ConfirmPickupAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Equal(AmbulanceRequestStatus.PatientPickedUp, result.Status);
        Assert.Null(result.ActiveAssignment!.PendingConfirmation);
        Assert.Equal(AmbulanceRules.SourceDispatcher, result.ActiveAssignment.PickupConfirmedSource);
        Assert.Equal(AmbulanceRules.SourceDispatcher, result.Trip!.PickupSource);
        Assert.Equal("Hana Admin", result.Trip.PickupBy);
        Assert.NotNull(result.Trip.PickedUpAt);

        var assignment = await AssignmentAsync(s);
        Assert.Equal(AssignmentStatus.PickedUp, assignment.Status);
        Assert.Equal(s.World.Admin.Id, assignment.PickupConfirmedByUserId);
        Assert.Equal(AmbulanceStatus.OnTrip, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
        Assert.Equal(1, await HistoryCountAsync(s, "PatientPickedUp"));
        Assert.Contains("dispatch", (await HistoryNoteAsync(s, "PatientPickedUp"))!);

        Assert.True(s.World.Broadcaster.Changed.Count > changed);                // real-time update for every dashboard
        var announced = s.World.Broadcaster.Changed[^1].Request;
        Assert.Equal(AmbulanceRequestStatus.PatientPickedUp, announced.Status);
        Assert.Equal(AmbulanceRules.SourceDispatcher, announced.ActiveAssignment!.PickupConfirmedSource);
        Assert.Equal(AmbulanceStatus.OnTrip, s.World.Broadcaster.Availability[^1].Status);
    }

    [Fact]
    public async Task DriverTapAfterDispatchConfirmed_IsAHarmlessNoOp_TheFirstConfirmationWins()
    {
        await using var s = await StartAsync();
        await ArriveByGpsAsync(s);
        await s.Dispatch.ConfirmPickupAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);
        var changed = s.World.Broadcaster.Changed.Count;

        var driver = await s.Tracking.PatientPickedUpAsync(s.DriverId, s.DriverActor, Ct);          // the driver's screen had not refreshed yet

        Assert.Equal(AssignmentStatus.PickedUp, driver!.Status);
        Assert.Equal(AmbulanceRules.SourceDispatcher, driver.PickupConfirmedSource);                  // still credited to dispatch
        Assert.Equal(1, await HistoryCountAsync(s, "PatientPickedUp"));
        Assert.Equal(changed, s.World.Broadcaster.Changed.Count);                                     // and no second dashboard event
    }

    [Fact]
    public async Task DispatchConfirmationAfterTheDriverConfirmed_IsAHarmlessNoOp_AndARepeatDriverTapIsStillRefused()
    {
        await using var s = await StartAsync();
        await ArriveByGpsAsync(s);
        s.Clock.Advance(TimeSpan.FromSeconds(5));
        await s.Tracking.PatientPickedUpAsync(s.DriverId, s.DriverActor, Ct);
        var changed = s.World.Broadcaster.Changed.Count;

        var result = await s.Dispatch.ConfirmPickupAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Equal(AmbulanceRequestStatus.PatientPickedUp, result.Status);
        Assert.Equal(AmbulanceRules.SourceDriver, result.Trip!.PickupSource);                          // the driver was first
        Assert.StartsWith("Dev", result.Trip.PickupBy);                                                // and is named
        Assert.Equal(1, await HistoryCountAsync(s, "PatientPickedUp"));
        Assert.Equal(changed, s.World.Broadcaster.Changed.Count);
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.PatientPickedUpAsync(s.DriverId, s.DriverActor, Ct));   // the same actor repeating is still a conflict
    }

    [Fact]
    public async Task DispatcherCannotConfirmPickup_BeforeTheAmbulanceHasArrived_OrWithoutAnAmbulance()
    {
        await using var s = await StartAsync();                                       // trip started, still travelling to the patient
        await Assert.ThrowsAsync<ConflictException>(() => s.Dispatch.ConfirmPickupAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct));
        Assert.Equal(AmbulanceRequestStatus.Dispatched, await s.World.RequestStatusAsync(s.RequestId));

        await using var pending = await StartAsync(accept: false);                    // assigned, driver has not accepted
        await Assert.ThrowsAsync<ConflictException>(() => pending.Dispatch.ConfirmPickupAsync(pending.RequestId, pending.World.Staff, AmbulanceWorld.FullView, Ct));

        var unassigned = await s.World.BookAsync();                                   // a request that has no ambulance at all
        await Assert.ThrowsAsync<ConflictException>(() => s.Dispatch.ConfirmPickupAsync(unassigned.Id, s.World.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => s.Dispatch.ConfirmPickupAsync(Guid.NewGuid(), s.World.Staff, AmbulanceWorld.FullView, Ct));
    }

    [Fact]
    public async Task GpsArrivalThenALateManualTap_RecordsOneArrival_AndManualFirstThenGpsAlsoRecordsOne()
    {
        await using var gpsFirst = await StartAsync();
        await ArriveByGpsAsync(gpsFirst);
        var changed = gpsFirst.World.Broadcaster.Changed.Count;
        var late = await gpsFirst.Tracking.ArrivedAsync(gpsFirst.DriverId, gpsFirst.DriverActor, Ct);   // the button was tapped just as GPS decided
        Assert.Equal(AssignmentStatus.Arrived, late!.Status);
        Assert.Equal(AmbulanceRules.ArrivalAuto, late.ArrivalMethod);                                  // still credited to GPS
        Assert.Equal(1, await HistoryCountAsync(gpsFirst, "Arrived"));
        Assert.Equal(changed, gpsFirst.World.Broadcaster.Changed.Count);

        await using var manualFirst = await StartAsync();
        await AtPickupAsync(manualFirst);
        await manualFirst.Tracking.ArrivedAsync(manualFirst.DriverId, manualFirst.DriverActor, Ct);
        for (var i = 0; i < 6; i++) Assert.Null((await AtPickupAsync(manualFirst)).ArrivalEvent);       // the later GPS fixes are ignored
        Assert.Equal(1, await HistoryCountAsync(manualFirst, "Arrived"));
        Assert.Equal(AmbulanceRules.ArrivalManual, (await AssignmentAsync(manualFirst)).ArrivalMethod);
    }

    // ------------------------------------------------------------------------------------------------ handover
    private static async Task ArriveAndConfirmPickupAsync(Scenario s, bool byDispatch)
    {
        await ArriveByGpsAsync(s);
        s.Clock.Advance(TimeSpan.FromSeconds(5));
        if (byDispatch) await s.Dispatch.ConfirmPickupAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);
        else await s.Tracking.PatientPickedUpAsync(s.DriverId, s.DriverActor, Ct);
    }

    [Fact]
    public async Task DispatcherConfirmsHandover_CompletesTheTrip_ReleasesTheAmbulance_AndNothingCanBeAddedAfterwards()
    {
        await using var s = await StartAsync(WithHospital());
        await ArriveAndConfirmPickupAsync(s, byDispatch: false);
        Assert.Equal("ArrivedAtHospital", await UntilArrivalAsync(() => AtHospitalAsync(s)));
        Assert.Equal("Handover", (await RequestAsync(s)).ActiveAssignment!.PendingConfirmation);       // waiting for the handover confirmation
        Assert.Equal(AmbulanceStatus.OnTrip, await s.World.AmbulanceStatusAsync(s.AmbulanceId));        // GPS alone never releases it

        s.Clock.Advance(TimeSpan.FromSeconds(5));
        var result = await s.Dispatch.ConfirmHandoverAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Equal(AmbulanceRequestStatus.AtHospital, result.Status);                               // dispatch still finishes the request itself
        Assert.Null(result.ActiveAssignment);
        Assert.Equal(AmbulanceRules.SourceDispatcher, result.Trip!.HandoverSource);                   // yet who/when stays visible
        Assert.Equal("Hana Admin", result.Trip.HandoverBy);
        Assert.NotNull(result.Trip.HandedOverAt);
        Assert.Equal(AmbulanceRules.ArrivalAuto, result.Trip.HospitalArrivalMethod);

        var assignment = await AssignmentAsync(s);
        Assert.Equal(AssignmentStatus.Completed, assignment.Status);
        Assert.False(assignment.IsActive);
        Assert.Equal(s.World.Admin.Id, assignment.HandoverConfirmedByUserId);
        Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));     // released only now
        Assert.Equal(1, await HistoryCountAsync(s, "AtHospital"));
        Assert.Equal(AmbulanceStatus.Available, s.World.Broadcaster.Availability[^1].Status);
        Assert.Contains(s.World.Broadcaster.Changed, c => c.Request.Id == s.RequestId && c.Request.ActiveAssignment is null && c.Request.Trip!.HandoverSource == AmbulanceRules.SourceDispatcher);

        // a completed trip receives nothing more
        var changed = s.World.Broadcaster.Changed.Count;
        await Assert.ThrowsAsync<NotFoundException>(() => s.Tracking.CompleteAsync(s.DriverId, s.DriverActor, Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => s.Tracking.PatientPickedUpAsync(s.DriverId, s.DriverActor, Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => s.Tracking.HospitalArrivedAsync(s.DriverId, s.DriverActor, Ct));
        await Assert.ThrowsAsync<ConflictException>(() => AtHospitalAsync(s));                          // no more GPS
        await Assert.ThrowsAsync<ConflictException>(() => s.Dispatch.ConfirmPickupAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct));
        var again = await s.Dispatch.ConfirmHandoverAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);   // idempotent
        Assert.Equal(AmbulanceRequestStatus.AtHospital, again.Status);
        Assert.Equal(changed, s.World.Broadcaster.Changed.Count);
        Assert.Equal(1, await HistoryCountAsync(s, "AtHospital"));
        Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
    }

    [Fact]
    public async Task DispatcherHandover_WithoutAnyRecordedHospitalArrival_RecordsItAsManual()
    {
        await using var s = await StartAsync();                                       // no hospital configured: arrival cannot be detected
        await ArriveAndConfirmPickupAsync(s, byDispatch: true);
        Assert.Null((await RequestAsync(s)).ActiveAssignment!.PendingConfirmation);   // not at the hospital as far as the system knows

        s.Clock.Advance(TimeSpan.FromSeconds(5));
        var result = await s.Dispatch.ConfirmHandoverAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Equal(AmbulanceRequestStatus.AtHospital, result.Status);
        Assert.Equal(AmbulanceRules.ArrivalManual, (await AssignmentAsync(s)).HospitalArrivalMethod);
        Assert.Contains("Handover confirmed by dispatch", (await HistoryNoteAsync(s, "AtHospital"))!);
        Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
    }

    [Fact]
    public async Task DispatcherCannotConfirmHandover_BeforeThePatientIsPickedUp()
    {
        await using var s = await StartAsync();
        await Assert.ThrowsAsync<ConflictException>(() => s.Dispatch.ConfirmHandoverAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct));
        await ArriveByGpsAsync(s);
        await Assert.ThrowsAsync<ConflictException>(() => s.Dispatch.ConfirmHandoverAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct));
        Assert.Equal(AmbulanceStatus.Dispatched, await s.World.AmbulanceStatusAsync(s.AmbulanceId));   // nothing was released
        Assert.True((await AssignmentAsync(s)).IsActive);
    }

    [Fact]
    public async Task DriverHandoverFirst_ThenDispatchConfirmation_IsANoOp_AndRecordsTheDriver()
    {
        await using var s = await StartAsync();
        await ArriveAndConfirmPickupAsync(s, byDispatch: false);
        s.Clock.Advance(TimeSpan.FromSeconds(5));
        Assert.Null(await s.Tracking.CompleteAsync(s.DriverId, s.DriverActor, Ct));
        var changed = s.World.Broadcaster.Changed.Count;

        var result = await s.Dispatch.ConfirmHandoverAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Equal(AmbulanceRules.SourceDriver, result.Trip!.HandoverSource);
        Assert.StartsWith("Dev", result.Trip.HandoverBy);
        Assert.Equal(changed, s.World.Broadcaster.Changed.Count);
        Assert.Equal(1, await HistoryCountAsync(s, "AtHospital"));
        Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
    }

    // ------------------------------------------------------------------------------------------------ permissions
    [Theory]
    [InlineData(nameof(AmbulanceDispatchController.ConfirmPickup))]
    [InlineData(nameof(AmbulanceDispatchController.ConfirmHandover))]
    public void DispatchConfirmations_RequireTheRequestManagementPermission_OnTheServer(string action)
    {
        var method = typeof(AmbulanceDispatchController).GetMethod(action)!;
        var permission = method.GetCustomAttributes<HasPermissionAttribute>(inherit: true).Single();
        Assert.Equal("Permission:ambulances.requests.manage", permission.Policy);
        Assert.NotNull(typeof(AmbulanceDispatchController).GetCustomAttribute<AuthorizeAttribute>());                       // and a signed-in user
    }

    [Fact]
    public void TheHospitalArrivalFallback_IsADriverOnlyEndpoint()
    {
        var method = typeof(AmbulanceDriversController).GetMethod(nameof(AmbulanceDriversController.HospitalArrived))!;
        Assert.Equal("Permission:ambulances.driver.status", method.GetCustomAttributes<HasPermissionAttribute>(inherit: true).Single().Policy);
    }

    // ------------------------------------------------------------------------------------------------ real concurrency
    // Each side gets its own DbContext over the same store, exactly as two simultaneous web requests would.

    [Fact]
    public async Task GpsAndManualArrivalAtTheSameInstant_NeverRecordTwoArrivals()
    {
        for (var round = 0; round < 6; round++)
        {
            await using var s = await StartAsync();
            for (var i = 0; i < 3; i++) Assert.Null((await AtPickupAsync(s)).ArrivalEvent);                 // 10 s inside: one more good fix completes the dwell
            s.Clock.Advance(TimeSpan.FromSeconds(5));
            await using var gps = NewSeparate(s);
            await using var manual = NewSeparate(s);

            // Task.Run puts the two requests on different threads: the in-memory provider completes most awaits synchronously, so
            // without it the second call would simply start after the first had finished and nothing would be tested.
            var gpsTask = Task.Run(() => gps.Tracking.UpdateLocationAsync(s.DriverId,
                new DriverLocationRequest { Latitude = PickupLat + NearBy, Longitude = PickupLon, AccuracyMeters = 10, SpeedKmh = 5 }, Ct, s.DriverActor));
            var manualTask = Task.Run(() => manual.Tracking.ArrivedAsync(s.DriverId, s.DriverActor, Ct));
            await Task.WhenAll(gpsTask, manualTask);                                                          // neither may fail

            Assert.Equal(1, await HistoryCountAsync(s, "Arrived"));
            Assert.Equal(AmbulanceRequestStatus.Arrived, await s.World.RequestStatusAsync(s.RequestId));
            Assert.Equal(AssignmentStatus.Arrived, (await AssignmentAsync(s)).Status);
        }
    }

    [Fact]
    public async Task DriverAndDispatchConfirmingPickupAtTheSameInstant_RecordOneConfirmation()
    {
        for (var round = 0; round < 6; round++)
        {
            await using var s = await StartAsync();
            await ArriveByGpsAsync(s);
            s.Clock.Advance(TimeSpan.FromSeconds(5));
            await using var driverSide = NewSeparate(s);
            await using var dispatchSide = NewSeparate(s);

            await Task.WhenAll(
                Task.Run(() => driverSide.Tracking.PatientPickedUpAsync(s.DriverId, s.DriverActor, Ct)),
                Task.Run(() => dispatchSide.Dispatch.ConfirmPickupAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct)));

            Assert.Equal(1, await HistoryCountAsync(s, "PatientPickedUp"));
            var assignment = await AssignmentAsync(s);
            Assert.Equal(AssignmentStatus.PickedUp, assignment.Status);
            var expectedUser = assignment.PickupConfirmedSource == AmbulanceRules.SourceDriver ? s.DriverId : s.World.Admin.Id;
            Assert.Equal(expectedUser, assignment.PickupConfirmedByUserId);                                  // the recorded source and user agree
            Assert.Equal(AmbulanceStatus.OnTrip, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
        }
    }

    [Fact]
    public async Task DriverAndDispatchConfirmingHandoverAtTheSameInstant_CompleteTheTripOnce()
    {
        for (var round = 0; round < 6; round++)
        {
            await using var s = await StartAsync();
            await ArriveAndConfirmPickupAsync(s, byDispatch: false);
            s.Clock.Advance(TimeSpan.FromSeconds(5));
            await using var driverSide = NewSeparate(s);
            await using var dispatchSide = NewSeparate(s);

            var driverTask = Task.Run(() => driverSide.Tracking.CompleteAsync(s.DriverId, s.DriverActor, Ct));
            var dispatchTask = Task.Run(() => dispatchSide.Dispatch.ConfirmHandoverAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct));
            try { await driverTask; } catch (NotFoundException) { /* dispatch completed it first: the driver's trip is already over */ }
            await dispatchTask;                                                                              // dispatch never fails: it either completes or finds it done

            Assert.Equal(1, await HistoryCountAsync(s, "AtHospital"));
            var assignment = await AssignmentAsync(s);
            Assert.Equal(AssignmentStatus.Completed, assignment.Status);
            Assert.False(assignment.IsActive);
            var expectedUser = assignment.HandoverConfirmedSource == AmbulanceRules.SourceDriver ? s.DriverId : s.World.Admin.Id;
            Assert.Equal(expectedUser, assignment.HandoverConfirmedByUserId);
            Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
        }
    }
}

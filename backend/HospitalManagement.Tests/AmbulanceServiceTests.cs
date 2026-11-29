using System.Reflection;
using System.Text.Json;
using HospitalManagement.Api.Controllers;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>
/// Ambulance module tests on the in-memory provider. The in-memory provider does not enforce unique indexes, check constraints
/// or foreign keys, so database-level protection (one active assignment per request/ambulance, coordinate checks, provider
/// approval constraint) is covered by the migration and PostgreSQL, not by these tests.
/// </summary>
public class AmbulanceServiceTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    // ===================================================================== public booking
    [Fact]
    public async Task Booking_CreatesRequest_WithUniqueNumbers_AndStoresOnlyTheTokenHash()
    {
        await using var world = await AmbulanceWorld.CreateAsync();

        var first = await world.BookAsync();
        var second = await world.BookAsync(9.46, 77.56, "Second road");

        Assert.Matches(@"^AMB-\d{4}-\d{6}$", first.Number);
        Assert.NotEqual(first.Number, second.Number);
        Assert.NotEqual(first.Token, second.Token);
        Assert.True(first.Token.Length >= 40);                          // 256 bits, base64url
        Assert.DoesNotContain('+', first.Token);
        Assert.DoesNotContain('/', first.Token);

        var stored = await world.Db.AmbulanceRequests.AsNoTracking().SingleAsync(r => r.Id == first.Id);
        Assert.Equal(AmbulanceRequestStatus.Requested, stored.Status);
        Assert.Equal(AmbulanceRules.HashToken(first.Token), stored.TrackingTokenHash);
        Assert.NotEqual(first.Token, stored.TrackingTokenHash);
        Assert.DoesNotContain(first.Token, JsonSerializer.Serialize(stored));  // the secret itself is never persisted

        // history records the public booking (no user) and the dispatch hub was told
        var history = await world.Db.AmbulanceStatusHistories.AsNoTracking().SingleAsync(h => h.RequestId == first.Id);
        Assert.Equal("Requested", history.ToStatus);
        Assert.Null(history.ChangedByUserId);
        Assert.Contains(world.Broadcaster.Created, r => r.RequestNumber == first.Number);
    }

    [Fact]
    public async Task Booking_ReturnsTrackingPath_WithTheTokenInTheFragment()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var result = await world.Requests.CreateBookingAsync(new CreateAmbulanceBookingRequest
        {
            Latitude = 12.97, Longitude = 77.59, Address = "MG Road", InjuredCount = 1,
        }, Ct);

        Assert.Equal($"/ambulance/track/{result.RequestNumber}#t={result.TrackingToken}", result.TrackingPath);
        Assert.DoesNotContain("?", result.TrackingPath);   // never in the query string
    }

    [Theory]
    [InlineData(91, 77)]
    [InlineData(-91, 77)]
    [InlineData(10, 181)]
    [InlineData(10, -181)]
    [InlineData(double.NaN, 10)]
    [InlineData(10, double.PositiveInfinity)]
    public async Task Booking_WithInvalidCoordinates_IsRejected_AndNothingIsSaved(double lat, double lon)
    {
        await using var world = await AmbulanceWorld.CreateAsync();

        await Assert.ThrowsAsync<RequestValidationException>(() => world.Requests.CreateBookingAsync(
            new CreateAmbulanceBookingRequest { Latitude = lat, Longitude = lon, Address = "x", InjuredCount = 1 }, Ct));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Requests.CreateBookingAsync(
            new CreateAmbulanceBookingRequest { Latitude = null, Longitude = null, Address = "x", InjuredCount = 1 }, Ct));
        Assert.Equal(0, await world.Db.AmbulanceRequests.CountAsync());
    }

    [Fact]
    public async Task Booking_RejectsOtherInvalidInput()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        CreateAmbulanceBookingRequest Valid() => new() { Latitude = 10, Longitude = 10, Address = "Somewhere", InjuredCount = 1 };

        var noAddress = Valid(); noAddress.Address = "   ";
        var noInjured = Valid(); noInjured.InjuredCount = 0;
        var tooMany = Valid(); tooMany.InjuredCount = 101;
        var badPhone = Valid(); badPhone.ContactPhone = "call me maybe";
        var badType = Valid(); badType.EmergencyType = (AmbulanceEmergencyType)99;

        foreach (var request in new[] { noAddress, noInjured, tooMany, badPhone, badType })
            await Assert.ThrowsAsync<RequestValidationException>(() => world.Requests.CreateBookingAsync(request, Ct));
        Assert.Equal(0, await world.Db.AmbulanceRequests.CountAsync());
    }

    // ===================================================================== secure tracking token
    [Fact]
    public async Task Tracking_WithTheCorrectToken_ReturnsOnlyPublicInformation()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("TN 01 AB 1001", "driver1@hospital.test");
        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "start");
        await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.40, Longitude = 77.50, SpeedKmh = 50 }, Ct);

        var view = await world.Requests.GetPublicTrackingAsync(booking.Number, booking.Token, Ct);

        Assert.Equal(AmbulanceRequestStatus.Dispatched, view.Status);
        Assert.Equal("TN 01 AB 1001", view.VehicleNumber);
        Assert.Equal(AmbulanceType.AdvancedLifeSupport, view.AmbulanceType);
        Assert.True(view.IsTrackingActive);
        Assert.NotNull(view.Location);
        Assert.NotNull(view.EtaMinutes);
        Assert.Equal(9.4500, view.Destination.Latitude);

        // Nothing about the driver, the requester or any patient may be reachable from the public DTO.
        var json = JsonSerializer.Serialize(view).ToLowerInvariant();
        foreach (var forbidden in new[] { "driver", "phone", "email", "dev", "witness", "555-01", "patient" })
            Assert.DoesNotContain(forbidden, json);
        var propertyNames = typeof(PublicTrackingDto).GetProperties().Select(p => p.Name.ToLowerInvariant());
        Assert.DoesNotContain(propertyNames, name => name.Contains("driver") || name.Contains("phone") || name.Contains("patient") || name.Contains("requester"));
    }

    [Fact]
    public async Task Tracking_WithWrongToken_OrUnknownNumber_FailsWithTheSameGenericError()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var one = await world.BookAsync();
        var two = await world.BookAsync(9.46, 77.56, "Other");

        var wrongToken = await Assert.ThrowsAsync<NotFoundException>(() => world.Requests.GetPublicTrackingAsync(one.Number, "A".PadRight(43, 'A'), Ct));
        var otherRequestsToken = await Assert.ThrowsAsync<NotFoundException>(() => world.Requests.GetPublicTrackingAsync(one.Number, two.Token, Ct));
        var missingToken = await Assert.ThrowsAsync<NotFoundException>(() => world.Requests.GetPublicTrackingAsync(one.Number, null, Ct));
        var emptyToken = await Assert.ThrowsAsync<NotFoundException>(() => world.Requests.GetPublicTrackingAsync(one.Number, "", Ct));
        var unknownNumber = await Assert.ThrowsAsync<NotFoundException>(() => world.Requests.GetPublicTrackingAsync("AMB-2099-999999", one.Token, Ct));

        // identical message: a guesser learns nothing about which request numbers exist
        var messages = new[] { wrongToken, otherRequestsToken, missingToken, emptyToken, unknownNumber }.Select(e => e.Message).Distinct().ToList();
        Assert.Single(messages);

        Assert.Null(await world.Requests.ValidateTrackingAccessAsync(one.Number, two.Token, Ct));
        Assert.Equal(one.Id, await world.Requests.ValidateTrackingAccessAsync(one.Number.ToLowerInvariant(), one.Token, Ct));
    }

    [Fact]
    public async Task Tracking_DoesNotShowGps_WhenTheTripIsNotUnderWay()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("TN 01 AB 1002", "driver2@hospital.test");

        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "accept");
        var beforeTrip = await world.Requests.GetPublicTrackingAsync(booking.Number, booking.Token, Ct);
        Assert.False(beforeTrip.IsTrackingActive);
        Assert.Null(beforeTrip.Location);
        Assert.Equal("TN 01 AB 1002", beforeTrip.VehicleNumber);     // assignment is visible, GPS is not

        await world.Tracking.StartTripAsync(driverId, AmbulanceWorld.ActorOf(driverId), Ct);
        await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.40, Longitude = 77.50 }, Ct);
        Assert.NotNull((await world.Requests.GetPublicTrackingAsync(booking.Number, booking.Token, Ct)).Location);

        foreach (var step in new Func<Task>[]
        {
            () => world.Tracking.ArrivedAsync(driverId, AmbulanceWorld.ActorOf(driverId), Ct),
            () => world.Tracking.PatientPickedUpAsync(driverId, AmbulanceWorld.ActorOf(driverId), Ct),
            () => world.Tracking.CompleteAsync(driverId, AmbulanceWorld.ActorOf(driverId), Ct),
        }) await step();

        var afterTrip = await world.Requests.GetPublicTrackingAsync(booking.Number, booking.Token, Ct);
        Assert.False(afterTrip.IsTrackingActive);
        Assert.Null(afterTrip.Location);                              // the ambulance's last position is no longer exposed
        Assert.Equal(AmbulanceRequestStatus.AtHospital, afterTrip.Status);
    }

    // ===================================================================== providers
    private static SaveProviderRequest ProviderRequest(string name, string license, string adminEmail) => new()
    {
        Name = name, ContactPerson = "Contact", Email = $"{license.ToLowerInvariant()}@provider.test", Phone = "555-0100",
        Address = "1 Fleet Street", LicenseNumber = license,
        AdminFirstName = "Pat", AdminLastName = name.Split(' ')[0], AdminEmail = adminEmail, AdminPassword = "validPassword123",
    };

    private static async Task<(Guid ProviderId, AmbulanceCaller AdminCaller, Guid AdminUserId)> AddProviderAsync(AmbulanceWorld world, string name, string license, string adminEmail)
    {
        var provider = await world.Providers.CreateAsync(ProviderRequest(name, license, adminEmail), world.StaffCaller, world.Staff, Ct);
        var adminId = await world.Db.Users.AsNoTracking().Where(u => u.Email == adminEmail).Select(u => u.Id).SingleAsync();
        var caller = await AmbulanceCaller.ResolveAsync(world.Db, adminId, Ct);
        return (provider.Id, caller, adminId);
    }

    [Fact]
    public async Task Provider_StartsPending_AndOnlyAnApprovedProviderCanReceiveDispatchAssignments()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var (providerId, adminCaller, adminId) = await AddProviderAsync(world, "Alpha Ambulances", "LIC-A", "alpha.admin@provider.test");
        Assert.Equal(ProviderStatus.Pending, (await world.Providers.GetAsync(providerId, world.StaffCaller, true, Ct)).Status);
        Assert.True(adminCaller.IsProviderScoped);
        Assert.Equal(ProviderUserRole.ProviderAdmin, adminCaller.ProviderRole);

        // the provider registers a vehicle and a driver
        var admin = AmbulanceWorld.ActorOf(adminId, "alpha.admin@provider.test", "Ambulance Provider Admin");
        var vehicle = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "EXT 100", Type = AmbulanceType.BasicLifeSupport },
            adminCaller, admin, AmbulanceWorld.FullView, Ct);
        Assert.Equal(AmbulanceOwnerType.External, vehicle.OwnerType);
        Assert.Equal(providerId, vehicle.ProviderId);
        var driver = await world.Providers.CreateDriverAsync(providerId, new CreateAmbulanceDriverRequest
            { FirstName = "Ext", LastName = "Driver", Email = "ext.driver@provider.test", Password = "validPassword123" }, adminCaller, false, admin, Ct);
        await world.Ambulances.SetDriverAsync(vehicle.Id, new SetAmbulanceDriverRequest { DriverUserId = driver.UserId }, adminCaller, admin, AmbulanceWorld.FullView, Ct);

        var booking = await world.BookAsync();

        // Pending: never dispatchable, and not listed as available
        var pending = await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.AssignAsync(booking.Id, vehicle.Id, world.Staff, AmbulanceWorld.FullView, Ct));
        Assert.Contains("not Approved", pending.Message);
        Assert.DoesNotContain(await world.Ambulances.GetAvailableAsync(booking.Id, world.StaffCaller, AmbulanceWorld.FullView, Ct), a => a.Id == vehicle.Id);

        await world.Providers.SetApprovalAsync(providerId, new ProviderApprovalRequest { Decision = ProviderDecision.Approve }, world.StaffCaller, world.Staff, Ct);
        var approved = await world.Providers.GetAsync(providerId, world.StaffCaller, true, Ct);
        Assert.Equal(ProviderStatus.Approved, approved.Status);
        Assert.Equal("Hana Admin", approved.ReviewedBy);
        Assert.Contains(await world.Ambulances.GetAvailableAsync(booking.Id, world.StaffCaller, AmbulanceWorld.FullView, Ct), a => a.Id == vehicle.Id);

        // Suspended: never dispatchable again
        await world.Providers.SetApprovalAsync(providerId, new ProviderApprovalRequest { Decision = ProviderDecision.Suspend, Reason = "Licence check" }, world.StaffCaller, world.Staff, Ct);
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.AssignAsync(booking.Id, vehicle.Id, world.Staff, AmbulanceWorld.FullView, Ct));

        // Reinstated: dispatchable
        await world.Providers.SetApprovalAsync(providerId, new ProviderApprovalRequest { Decision = ProviderDecision.Reinstate }, world.StaffCaller, world.Staff, Ct);
        await world.Dispatch.AssignAsync(booking.Id, vehicle.Id, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(AmbulanceRequestStatus.Assigned, await world.RequestStatusAsync(booking.Id));
    }

    [Fact]
    public async Task Provider_Rejection_NeedsAReason_AndInvalidDecisionsAreRefused()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var (providerId, _, _) = await AddProviderAsync(world, "Beta Ambulances", "LIC-B", "beta.admin@provider.test");

        await Assert.ThrowsAsync<RequestValidationException>(() => world.Providers.SetApprovalAsync(providerId,
            new ProviderApprovalRequest { Decision = ProviderDecision.Reject }, world.StaffCaller, world.Staff, Ct));
        await Assert.ThrowsAsync<ConflictException>(() => world.Providers.SetApprovalAsync(providerId,
            new ProviderApprovalRequest { Decision = ProviderDecision.Suspend, Reason = "x" }, world.StaffCaller, world.Staff, Ct));   // Pending cannot be suspended
        await Assert.ThrowsAsync<ConflictException>(() => world.Providers.SetApprovalAsync(providerId,
            new ProviderApprovalRequest { Decision = ProviderDecision.Reinstate }, world.StaffCaller, world.Staff, Ct));

        var rejected = await world.Providers.SetApprovalAsync(providerId,
            new ProviderApprovalRequest { Decision = ProviderDecision.Reject, Reason = "Incomplete documents" }, world.StaffCaller, world.Staff, Ct);
        Assert.Equal(ProviderStatus.Rejected, rejected.Status);
        Assert.Equal("Incomplete documents", rejected.StatusReason);
        await Assert.ThrowsAsync<ConflictException>(() => world.Providers.SetApprovalAsync(providerId,
            new ProviderApprovalRequest { Decision = ProviderDecision.Approve }, world.StaffCaller, world.Staff, Ct));   // a rejected provider must re-register
    }

    [Fact]
    public async Task ProviderOwnership_AProviderAdminOnlySeesAndManagesItsOwnOrganisation()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var a = await AddProviderAsync(world, "Alpha Ambulances", "LIC-A", "alpha.admin@provider.test");
        var b = await AddProviderAsync(world, "Beta Ambulances", "LIC-B", "beta.admin@provider.test");
        var actorA = AmbulanceWorld.ActorOf(a.AdminUserId, "alpha.admin@provider.test", "Ambulance Provider Admin");

        var hospitalVehicle = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "HOSP 001" }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);
        var betaVehicle = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "BETA 001", ProviderId = b.ProviderId }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);

        // lists are filtered to the provider
        var providers = await world.Providers.ListAsync(a.AdminCaller, false, Ct);
        Assert.Equal(a.ProviderId, Assert.Single(providers).Id);
        var fleet = await world.Ambulances.ListAsync(new AmbulanceQuery(), a.AdminCaller, AmbulanceWorld.FullView, Ct);
        Assert.DoesNotContain(fleet, v => v.Id == hospitalVehicle.Id || v.Id == betaVehicle.Id);

        // every cross-organisation action is forbidden
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Providers.GetAsync(b.ProviderId, a.AdminCaller, false, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Providers.UpdateAsync(b.ProviderId, ProviderRequest("Beta Ambulances", "LIC-B", "x@y.test"), a.AdminCaller, false, actorA, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Providers.ListDriversAsync(b.ProviderId, a.AdminCaller, false, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Providers.CreateDriverAsync(b.ProviderId,
            new CreateAmbulanceDriverRequest { FirstName = "X", LastName = "Y", Email = "x@y.test", Password = "validPassword123" }, a.AdminCaller, false, actorA, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Ambulances.GetAsync(betaVehicle.Id, a.AdminCaller, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Ambulances.UpdateAsync(betaVehicle.Id, new SaveAmbulanceRequest { VehicleNumber = "BETA 001" }, a.AdminCaller, actorA, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Ambulances.GetAsync(hospitalVehicle.Id, a.AdminCaller, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Ambulances.CreateAsync(
            new SaveAmbulanceRequest { VehicleNumber = "SNEAKY 1", ProviderId = b.ProviderId }, a.AdminCaller, actorA, AmbulanceWorld.FullView, Ct));

        // nobody approves themselves, registers providers, or creates hospital drivers
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Providers.SetApprovalAsync(a.ProviderId,
            new ProviderApprovalRequest { Decision = ProviderDecision.Approve }, a.AdminCaller, actorA, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Providers.CreateAsync(ProviderRequest("Gamma Ambulances", "LIC-C", "g@y.test"), a.AdminCaller, actorA, Ct));
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Ambulances.CreateHospitalDriverAsync(
            new CreateAmbulanceDriverRequest { FirstName = "X", LastName = "Y", Email = "h@y.test", Password = "validPassword123" }, a.AdminCaller, actorA, Ct));

        // a hospital user with no providers.manage permission cannot use the provider registry either
        await Assert.ThrowsAsync<ForbiddenException>(() => world.Providers.ListAsync(world.StaffCaller, canManageProviders: false, Ct));
        Assert.Equal(2, (await world.Providers.ListAsync(world.StaffCaller, true, Ct)).Count);
    }

    [Fact]
    public async Task ProviderDrivers_CanOnlyDriveTheirOwnProvidersAmbulances()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var a = await AddProviderAsync(world, "Alpha Ambulances", "LIC-A", "alpha.admin@provider.test");
        var b = await AddProviderAsync(world, "Beta Ambulances", "LIC-B", "beta.admin@provider.test");
        var actorA = AmbulanceWorld.ActorOf(a.AdminUserId);
        var actorB = AmbulanceWorld.ActorOf(b.AdminUserId);

        var driverA = await world.Providers.CreateDriverAsync(a.ProviderId, new CreateAmbulanceDriverRequest
            { FirstName = "Da", LastName = "A", Email = "da@provider.test", Password = "validPassword123" }, a.AdminCaller, false, actorA, Ct);
        var vehicleA = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "ALPHA 1" }, a.AdminCaller, actorA, AmbulanceWorld.FullView, Ct);
        var vehicleB = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "BETA 1" }, b.AdminCaller, actorB, AmbulanceWorld.FullView, Ct);
        var hospitalVehicle = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "HOSP 9" }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);

        await Assert.ThrowsAsync<RequestValidationException>(() => world.Ambulances.SetDriverAsync(vehicleB.Id,
            new SetAmbulanceDriverRequest { DriverUserId = driverA.UserId }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Ambulances.SetDriverAsync(hospitalVehicle.Id,
            new SetAmbulanceDriverRequest { DriverUserId = driverA.UserId }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Ambulances.SetDriverAsync(vehicleA.Id,
            new SetAmbulanceDriverRequest { DriverUserId = world.Admin.Id }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));   // not a driver

        var set = await world.Ambulances.SetDriverAsync(vehicleA.Id, new SetAmbulanceDriverRequest { DriverUserId = driverA.UserId }, a.AdminCaller, actorA, AmbulanceWorld.FullView, Ct);
        Assert.Equal(driverA.UserId, set.DriverUserId);

        // a driver can drive only one ambulance
        var second = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "ALPHA 2" }, a.AdminCaller, actorA, AmbulanceWorld.FullView, Ct);
        await Assert.ThrowsAsync<ConflictException>(() => world.Ambulances.SetDriverAsync(second.Id,
            new SetAmbulanceDriverRequest { DriverUserId = driverA.UserId }, a.AdminCaller, actorA, AmbulanceWorld.FullView, Ct));
    }

    // ===================================================================== assignment
    [Fact]
    public async Task Assign_ReservesTheAmbulance_RecordsHistoryAndAudit_AndBroadcasts()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("TN 01 AB 2001", "driver3@hospital.test");

        var result = await world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Equal(AmbulanceRequestStatus.Assigned, result.Status);
        Assert.Equal("TN 01 AB 2001", result.ActiveAssignment!.VehicleNumber);
        Assert.Equal(AssignmentStatus.Pending, result.ActiveAssignment.Status);
        Assert.Equal(AmbulanceStatus.Reserved, await world.AmbulanceStatusAsync(ambulanceId));

        var assignment = await world.Db.AmbulanceAssignments.AsNoTracking().SingleAsync();
        Assert.True(assignment.IsActive);
        Assert.Equal(driverId, assignment.DriverUserId);
        Assert.Equal(world.Admin.Id, assignment.AssignedByUserId);

        // Requested -> Accepted -> Assigned, each with the acting user and a server timestamp
        var history = await world.Db.AmbulanceStatusHistories.AsNoTracking()
            .Where(h => h.RequestId == booking.Id).OrderBy(h => h.ChangedAt).ToListAsync();
        Assert.Equal(new[] { "Requested", "Accepted", "Assigned" }, history.Select(h => h.ToStatus).ToArray());
        Assert.All(history.Skip(1), h => Assert.Equal(world.Admin.Id, h.ChangedByUserId));
        Assert.Contains(await world.Db.AuditLogs.Select(l => l.Action).ToListAsync(), action => action == "AmbulanceAssigned");
        Assert.NotEmpty(world.Broadcaster.Changed);
        Assert.Contains(world.Broadcaster.Availability, e => e.AmbulanceId == ambulanceId && e.Status == AmbulanceStatus.Reserved);
        Assert.Contains(world.Broadcaster.Assignments, a => a.AmbulanceId == ambulanceId);
    }

    [Fact]
    public async Task Assign_TheSameRequestOrTheSameAmbulanceTwice_IsRefused()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var first = await world.BookAsync();
        var second = await world.BookAsync(9.47, 77.57, "Second");
        var (ambulance1, _) = await world.ReadyHospitalAmbulanceAsync("TN 01 AB 3001", "d4@hospital.test");
        var (ambulance2, _) = await world.ReadyHospitalAmbulanceAsync("TN 01 AB 3002", "d5@hospital.test");

        await world.Dispatch.AssignAsync(first.Id, ambulance1, world.Staff, AmbulanceWorld.FullView, Ct);

        // same request, another ambulance
        var sameRequest = await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.AssignAsync(first.Id, ambulance2, world.Staff, AmbulanceWorld.FullView, Ct));
        Assert.Contains("cannot be assigned", sameRequest.Message);
        // same ambulance, another request
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.AssignAsync(second.Id, ambulance1, world.Staff, AmbulanceWorld.FullView, Ct));

        Assert.Equal(1, await world.Db.AmbulanceAssignments.CountAsync(a => a.IsActive));
        Assert.Equal(AmbulanceStatus.Available, await world.AmbulanceStatusAsync(ambulance2));
        Assert.Equal(AmbulanceRequestStatus.Requested, await world.RequestStatusAsync(second.Id));
    }

    [Fact]
    public async Task Assign_RefusesAmbulancesThatAreNotReadyForDispatch()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();

        var noDriver = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "NO DRIVER 1" }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);
        var (outOfService, _) = await world.ReadyHospitalAmbulanceAsync("OOS 001", "d6@hospital.test");
        await world.Ambulances.SetAvailabilityAsync(outOfService, new SetAvailabilityRequest { Status = AmbulanceStatus.OutOfService, Note = "Service" }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);
        var (inactive, _) = await world.ReadyHospitalAmbulanceAsync("INACT 001", "d7@hospital.test");
        await world.Ambulances.UpdateAsync(inactive, new SaveAmbulanceRequest { VehicleNumber = "INACT 001", IsActive = false }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);

        foreach (var id in new[] { noDriver.Id, outOfService, inactive })
            await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.AssignAsync(booking.Id, id, world.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => world.Dispatch.AssignAsync(booking.Id, Guid.NewGuid(), world.Staff, AmbulanceWorld.FullView, Ct));

        var available = await world.Ambulances.GetAvailableAsync(booking.Id, world.StaffCaller, AmbulanceWorld.FullView, Ct);
        Assert.Empty(available);
        Assert.Equal(AmbulanceRequestStatus.Requested, await world.RequestStatusAsync(booking.Id));
    }

    [Fact]
    public async Task Available_AreOrderedByDistanceFromTheAccident()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync(9.4500, 77.5500);
        var (near, nearDriver) = await world.ReadyHospitalAmbulanceAsync("NEAR 1", "near@hospital.test");
        var (far, farDriver) = await world.ReadyHospitalAmbulanceAsync("FAR 1", "far@hospital.test");
        foreach (var (id, lat, lon) in new[] { (near, 9.4600, 77.5600), (far, 10.50, 78.50) })
        {
            var ambulance = await world.Db.Ambulances.SingleAsync(a => a.Id == id);
            ambulance.CurrentLatitude = lat; ambulance.CurrentLongitude = lon; ambulance.LastLocationAt = DateTime.UtcNow;
        }
        await world.Db.SaveChangesAsync();

        var list = await world.Ambulances.GetAvailableAsync(booking.Id, world.StaffCaller, AmbulanceWorld.FullView, Ct);

        Assert.Equal(new[] { "NEAR 1", "FAR 1" }, list.Select(a => a.VehicleNumber).ToArray());
        Assert.True(list[0].DistanceKm < list[1].DistanceKm);
        Assert.All(list, a => Assert.True(a.DispatchEligible));
        // without the tracking permission, GPS and distance-from-GPS are not leaked
        var redacted = await world.Ambulances.GetAvailableAsync(booking.Id, world.StaffCaller, new AmbulanceViewOptions(false, false), Ct);
        Assert.All(redacted, a => { Assert.Null(a.Location); Assert.Null(a.DriverName); Assert.Null(a.DriverPhone); Assert.Null(a.DistanceKm); });
    }

    [Fact]
    public async Task Availability_CanOnlyBeSetManuallyToAvailableOrOutOfService_AndNotDuringATrip()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("AV 001", "d8@hospital.test");

        foreach (var forbidden in new[] { AmbulanceStatus.Reserved, AmbulanceStatus.Dispatched, AmbulanceStatus.OnTrip })
            await Assert.ThrowsAsync<RequestValidationException>(() => world.Ambulances.SetAvailabilityAsync(ambulanceId,
                new SetAvailabilityRequest { Status = forbidden }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));

        var oos = await world.Ambulances.SetAvailabilityAsync(ambulanceId, new SetAvailabilityRequest { Status = AmbulanceStatus.OutOfService, Note = "Tyres" }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(AmbulanceStatus.OutOfService, oos.Status);
        await world.Ambulances.SetAvailabilityAsync(ambulanceId, new SetAvailabilityRequest { Status = AmbulanceStatus.Available }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);

        var history = await world.Db.AmbulanceStatusHistories.AsNoTracking().Where(h => h.AmbulanceId == ambulanceId && h.Scope == StatusHistoryScope.Ambulance).ToListAsync();
        Assert.Contains(history, h => h.ToStatus == "OutOfService" && h.Note == "Tyres" && h.ChangedByUserId == world.Admin.Id);

        await world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);
        await Assert.ThrowsAsync<ConflictException>(() => world.Ambulances.SetAvailabilityAsync(ambulanceId,
            new SetAvailabilityRequest { Status = AmbulanceStatus.OutOfService }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<ConflictException>(() => world.Ambulances.SetDriverAsync(ambulanceId,
            new SetAmbulanceDriverRequest { DriverUserId = null }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));
    }

    [Fact]
    public async Task Ambulance_VehicleNumbersAreUnique_AndUpdatesPreserveHistory()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var created = await world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "tn 01 xy 9999", Type = AmbulanceType.IcuAmbulance }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal("TN 01 XY 9999", created.VehicleNumber);          // normalised
        await Assert.ThrowsAsync<ConflictException>(() => world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "TN 01 XY 9999" }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Ambulances.CreateAsync(new SaveAmbulanceRequest { VehicleNumber = "!!" }, world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct));

        var historyBefore = await world.Db.AmbulanceStatusHistories.CountAsync();
        var updated = await world.Ambulances.UpdateAsync(created.Id, new SaveAmbulanceRequest { VehicleNumber = "TN 01 XY 9999", Type = AmbulanceType.NeonatalAmbulance, Make = "Force", Capacity = 3 },
            world.StaffCaller, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(AmbulanceType.NeonatalAmbulance, updated.Type);
        Assert.Equal(AmbulanceOwnerType.Hospital, updated.OwnerType);                       // ownership never changes on update
        Assert.True(await world.Db.AmbulanceStatusHistories.CountAsync() >= historyBefore); // nothing was removed
    }

    // ===================================================================== driver workflow
    [Fact]
    public async Task Driver_FullTrip_MovesRequestAssignmentAndAmbulanceThroughEveryStatus()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("TRIP 001", "trip@hospital.test");
        var actor = AmbulanceWorld.ActorOf(driverId);
        await world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);

        var mine = await world.Tracking.GetMyAssignmentAsync(driverId, Ct);
        Assert.Equal(AssignmentStatus.Pending, mine!.Status);
        Assert.Equal(booking.Number, mine.RequestNumber);
        Assert.False(mine.TrackingRequired);

        await world.Tracking.AcceptAsync(driverId, actor, Ct);
        Assert.Equal(AmbulanceRequestStatus.Assigned, await world.RequestStatusAsync(booking.Id));

        var started = await world.Tracking.StartTripAsync(driverId, actor, Ct);
        Assert.True(started!.TrackingRequired);
        Assert.Equal(AmbulanceRequestStatus.Dispatched, await world.RequestStatusAsync(booking.Id));
        Assert.Equal(AmbulanceStatus.Dispatched, await world.AmbulanceStatusAsync(ambulanceId));

        await world.Tracking.ArrivedAsync(driverId, actor, Ct);
        Assert.Equal(AmbulanceRequestStatus.Arrived, await world.RequestStatusAsync(booking.Id));
        Assert.Contains(world.Broadcaster.Arrivals, a => a.RequestId == booking.Id);       // the public page is told the ambulance arrived

        await world.Tracking.PatientPickedUpAsync(driverId, actor, Ct);
        Assert.Equal(AmbulanceRequestStatus.PatientPickedUp, await world.RequestStatusAsync(booking.Id));
        Assert.Equal(AmbulanceStatus.OnTrip, await world.AmbulanceStatusAsync(ambulanceId));

        var finished = await world.Tracking.CompleteAsync(driverId, actor, Ct);
        Assert.Null(finished);                                                              // no active assignment any more
        Assert.Equal(AmbulanceRequestStatus.AtHospital, await world.RequestStatusAsync(booking.Id));
        Assert.Equal(AmbulanceStatus.Available, await world.AmbulanceStatusAsync(ambulanceId));
        Assert.Null(await world.Tracking.GetMyAssignmentAsync(driverId, Ct));
        Assert.False((await world.Db.AmbulanceAssignments.AsNoTracking().SingleAsync()).IsActive);

        await world.Dispatch.CompleteAsync(booking.Id, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(AmbulanceRequestStatus.Completed, await world.RequestStatusAsync(booking.Id));

        var statuses = await world.Db.AmbulanceStatusHistories.AsNoTracking().Where(h => h.RequestId == booking.Id).OrderBy(h => h.ChangedAt).Select(h => h.ToStatus).ToListAsync();
        Assert.Equal(new[] { "Requested", "Accepted", "Assigned", "Dispatched", "Arrived", "PatientPickedUp", "AtHospital", "Completed" }, statuses);
    }

    [Fact]
    public async Task Driver_CanOnlyActOnTheirOwnAssignment()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverA) = await world.ReadyHospitalAmbulanceAsync("OWN 001", "a@hospital.test");
        var driverB = await world.AddHospitalDriverAsync("b@hospital.test");
        await world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);

        var actorB = AmbulanceWorld.ActorOf(driverB);
        Assert.Null(await world.Tracking.GetMyAssignmentAsync(driverB, Ct));
        Assert.NotNull(await world.Tracking.GetMyAssignmentAsync(driverA, Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => world.Tracking.AcceptAsync(driverB, actorB, Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => world.Tracking.StartTripAsync(driverB, actorB, Ct));
        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.UpdateLocationAsync(driverB, new DriverLocationRequest { Latitude = 1, Longitude = 1 }, Ct));

        Assert.Equal(AssignmentStatus.Pending, (await world.Db.AmbulanceAssignments.AsNoTracking().SingleAsync()).Status);   // untouched by driver B
    }

    [Fact]
    public async Task Driver_CannotSkipOrRepeatSteps()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("SEQ 001", "seq@hospital.test");
        var actor = AmbulanceWorld.ActorOf(driverId);
        await world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);

        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.StartTripAsync(driverId, actor, Ct));        // before accepting
        await world.Tracking.AcceptAsync(driverId, actor, Ct);
        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.AcceptAsync(driverId, actor, Ct));           // twice
        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.ArrivedAsync(driverId, actor, Ct));          // before starting
        await world.Tracking.StartTripAsync(driverId, actor, Ct);
        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.PatientPickedUpAsync(driverId, actor, Ct));  // before arriving
        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.CompleteAsync(driverId, actor, Ct));         // before pick-up
        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.DeclineAsync(driverId, "too late", actor, Ct)); // trip under way
    }

    [Fact]
    public async Task Driver_Decline_FreesTheAmbulance_AndSendsTheRequestBackToTheQueue()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (first, driver1) = await world.ReadyHospitalAmbulanceAsync("DEC 001", "dec1@hospital.test");
        var (second, _) = await world.ReadyHospitalAmbulanceAsync("DEC 002", "dec2@hospital.test");
        await world.Dispatch.AssignAsync(booking.Id, first, world.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Null(await world.Tracking.DeclineAsync(driver1, "Vehicle breakdown", AmbulanceWorld.ActorOf(driver1), Ct));

        Assert.Equal(AmbulanceRequestStatus.Accepted, await world.RequestStatusAsync(booking.Id));
        Assert.Equal(AmbulanceStatus.Available, await world.AmbulanceStatusAsync(first));
        var declined = await world.Db.AmbulanceAssignments.AsNoTracking().SingleAsync();
        Assert.Equal(AssignmentStatus.Declined, declined.Status);
        Assert.False(declined.IsActive);
        Assert.Equal("Vehicle breakdown", declined.DeclineReason);

        // dispatch can pick another ambulance; the history of the first assignment is kept
        await world.Dispatch.AssignAsync(booking.Id, second, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(2, await world.Db.AmbulanceAssignments.CountAsync());
        Assert.Equal(1, await world.Db.AmbulanceAssignments.CountAsync(a => a.IsActive));
    }

    [Fact]
    public async Task Cancel_DuringATrip_StopsTracking_AndFreesTheAmbulance()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("CAN 001", "can@hospital.test");
        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "start");
        await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.4, Longitude = 77.5 }, Ct);

        await Assert.ThrowsAsync<RequestValidationException>(() => world.Dispatch.CancelAsync(booking.Id, "  ", world.Staff, AmbulanceWorld.FullView, Ct));
        var cancelled = await world.Dispatch.CancelAsync(booking.Id, "Patient taken by relatives", world.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Equal(AmbulanceRequestStatus.Cancelled, cancelled.Status);
        Assert.Null(cancelled.ActiveAssignment);
        Assert.Equal(AmbulanceStatus.Available, await world.AmbulanceStatusAsync(ambulanceId));
        Assert.Equal(AssignmentStatus.Cancelled, (await world.Db.AmbulanceAssignments.AsNoTracking().SingleAsync()).Status);
        Assert.Null(await world.Tracking.GetMyAssignmentAsync(driverId, Ct));
        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.4, Longitude = 77.5 }, Ct));
        Assert.Equal(1, await world.Db.AmbulanceLocationHistories.CountAsync());               // GPS history is preserved
        var publicView = await world.Requests.GetPublicTrackingAsync(booking.Number, booking.Token, Ct);
        Assert.Null(publicView.Location);
    }

    // ===================================================================== invalid request transitions
    [Fact]
    public async Task RequestStatus_InvalidTransitionsAreRefused()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("TRN 001", "trn@hospital.test");

        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.CompleteAsync(booking.Id, world.Staff, AmbulanceWorld.FullView, Ct));            // Requested -> Completed
        await world.Dispatch.AcceptAsync(booking.Id, world.Staff, AmbulanceWorld.FullView, Ct);
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.AcceptAsync(booking.Id, world.Staff, AmbulanceWorld.FullView, Ct));              // Accepted -> Accepted

        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "picked");
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.CancelAsync(booking.Id, "too late", world.Staff, AmbulanceWorld.FullView, Ct));    // after pick-up
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.RejectAsync(booking.Id, "no", world.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct));

        Assert.False(AmbulanceRules.CanTransition(AmbulanceRequestStatus.Completed, AmbulanceRequestStatus.Requested));
        Assert.False(AmbulanceRules.CanTransition(AmbulanceRequestStatus.Cancelled, AmbulanceRequestStatus.Accepted));
        Assert.False(AmbulanceRules.CanTransition(AmbulanceRequestStatus.Rejected, AmbulanceRequestStatus.Assigned));
        Assert.False(AmbulanceRules.CanTransition(AmbulanceRequestStatus.Requested, AmbulanceRequestStatus.Dispatched));
        Assert.True(AmbulanceRules.CanTransition(AmbulanceRequestStatus.Assigned, AmbulanceRequestStatus.Dispatched));
    }

    [Fact]
    public async Task Reject_RequiresAReason_AndClosesTheRequest()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Dispatch.RejectAsync(booking.Id, null, world.Staff, AmbulanceWorld.FullView, Ct));

        var rejected = await world.Dispatch.RejectAsync(booking.Id, "Duplicate of AMB-0001", world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(AmbulanceRequestStatus.Rejected, rejected.Status);
        Assert.Equal("Duplicate of AMB-0001", rejected.StatusReason);
        Assert.Equal("The request could not be accepted", (await world.Requests.GetPublicTrackingAsync(booking.Number, booking.Token, Ct)).StatusLabel);
    }

    // ===================================================================== GPS
    [Fact]
    public async Task Gps_ValidUpdate_IsStoredWithServerTime_UpdatesTheAmbulance_AndIsBroadcast()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("GPS 001", "gps@hospital.test");
        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "start");
        var before = DateTime.UtcNow;

        var result = await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest
        {
            Latitude = 9.4400, Longitude = 77.5400, AccuracyMeters = 12.5, SpeedKmh = 48, Heading = 90,
            ClientTimestamp = DateTime.UtcNow.AddHours(-1).AddMinutes(59),   // device clock is irrelevant to the stored time
        }, Ct);

        Assert.True(result.Accepted);
        var ambulance = await world.Db.Ambulances.AsNoTracking().SingleAsync(a => a.Id == ambulanceId);
        Assert.Equal(9.4400, ambulance.CurrentLatitude);
        Assert.Equal(77.5400, ambulance.CurrentLongitude);
        Assert.Equal(12.5, ambulance.LocationAccuracyMeters);
        Assert.Equal(48, ambulance.LocationSpeedKmh);
        Assert.InRange(ambulance.LastLocationAt!.Value, before, DateTime.UtcNow);

        var point = await world.Db.AmbulanceLocationHistories.AsNoTracking().SingleAsync();
        Assert.Equal(9.4400, point.Latitude);
        Assert.Equal(12.5, point.AccuracyMeters);
        Assert.Equal(48, point.SpeedKmh);
        Assert.InRange(point.ReceivedAt, before, DateTime.UtcNow);

        var pushed = Assert.Single(world.Broadcaster.Locations);
        Assert.Equal(booking.Id, pushed.RequestId);
        Assert.Equal("GPS 001", pushed.Dispatch.VehicleNumber);
        Assert.Equal(9.4400, pushed.Public.Location.Latitude);
        Assert.NotNull(pushed.Public.EtaMinutes);
    }

    [Fact]
    public async Task Gps_InvalidValues_AreRejected_StaleFixesIgnored_AndFastUpdatesThrottled()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("GPS 002", "gps2@hospital.test");
        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "start");

        foreach (var bad in new[]
        {
            new DriverLocationRequest { Latitude = 95, Longitude = 10 },
            new DriverLocationRequest { Latitude = 10, Longitude = 200 },
            new DriverLocationRequest { Latitude = double.NaN, Longitude = 10 },
            new DriverLocationRequest { Latitude = null, Longitude = null },
            new DriverLocationRequest { Latitude = 10, Longitude = 10, AccuracyMeters = -1 },
            new DriverLocationRequest { Latitude = 10, Longitude = 10, SpeedKmh = 900 },
            new DriverLocationRequest { Latitude = 10, Longitude = 10, Heading = 400 },
        }) await Assert.ThrowsAsync<RequestValidationException>(() => world.Tracking.UpdateLocationAsync(driverId, bad, Ct));
        Assert.Equal(0, await world.Db.AmbulanceLocationHistories.CountAsync());

        // an old buffered fix must not look live
        var stale = await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.4, Longitude = 77.5, ClientTimestamp = DateTime.UtcNow.AddMinutes(-10) }, Ct);
        Assert.False(stale.Accepted);
        Assert.Equal("stale", stale.Reason);

        Assert.True((await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.4, Longitude = 77.5 }, Ct)).Accepted);
        var throttled = await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.41, Longitude = 77.51 }, Ct);
        Assert.False(throttled.Accepted);
        Assert.Equal("throttled", throttled.Reason);
        Assert.Equal(1, await world.Db.AmbulanceLocationHistories.CountAsync());

        await world.AgeLastLocationAsync(ambulanceId);
        Assert.True((await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.41, Longitude = 77.51 }, Ct)).Accepted);
        Assert.Equal(2, await world.Db.AmbulanceLocationHistories.CountAsync());
    }

    [Fact]
    public async Task Gps_IsRefusedBeforeTheTripStarts()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("GPS 003", "gps3@hospital.test");
        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "accept");

        await Assert.ThrowsAsync<ConflictException>(() => world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.4, Longitude = 77.5 }, Ct));
        Assert.Empty(world.Broadcaster.Locations);
    }

    // ===================================================================== patient linking
    [Fact]
    public async Task LinkPatient_OnlyAfterPickUp_IsIdempotent_AndRefusesADifferentPatient()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("LNK 001", "lnk@hospital.test");
        var patient = new Api.Models.Patient { PatientNumber = "EM-2026-0001", FirstName = "Unknown", LastName = "Patient", RegisteredAt = DateTime.UtcNow, IsEmergencyRegistration = true };
        var other = new Api.Models.Patient { PatientNumber = "PAT-2026-000001", FirstName = "Raj", LastName = "Kumar", RegisteredAt = DateTime.UtcNow };
        world.Db.Patients.AddRange(patient, other);
        await world.Db.SaveChangesAsync();

        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "arrived");
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.LinkPatientAsync(booking.Id, patient.Id, world.Staff, AmbulanceWorld.FullView, Ct));   // not picked up yet

        await world.Tracking.PatientPickedUpAsync(driverId, AmbulanceWorld.ActorOf(driverId), Ct);
        var linked = await world.Dispatch.LinkPatientAsync(booking.Id, patient.Id, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(patient.Id, linked.PatientId);
        Assert.Equal("EM-2026-0001", linked.PatientNumber);

        var stored = await world.Db.AmbulanceRequests.AsNoTracking().SingleAsync();
        Assert.Equal(world.Admin.Id, stored.PatientLinkedByUserId);
        Assert.NotNull(stored.PatientLinkedAt);

        // linking the same patient again changes nothing (no duplicate audit row); a different patient is refused
        await world.Dispatch.LinkPatientAsync(booking.Id, patient.Id, world.Staff, AmbulanceWorld.FullView, Ct);
        Assert.Equal(1, await world.Db.AuditLogs.CountAsync(l => l.Action == "AmbulanceRequestPatientLinked"));
        await Assert.ThrowsAsync<ConflictException>(() => world.Dispatch.LinkPatientAsync(booking.Id, other.Id, world.Staff, AmbulanceWorld.FullView, Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => world.Dispatch.LinkPatientAsync(booking.Id, Guid.NewGuid(), world.Staff, AmbulanceWorld.FullView, Ct));

        // no patient record was created or altered by linking
        Assert.Equal(2, await world.Db.Patients.CountAsync());
        Assert.Equal("Unknown", (await world.Db.Patients.AsNoTracking().SingleAsync(p => p.Id == patient.Id)).FirstName);

        // the public page still exposes nothing about the patient
        var publicJson = JsonSerializer.Serialize(await world.Requests.GetPublicTrackingAsync(booking.Number, booking.Token, Ct)).ToLowerInvariant();
        Assert.DoesNotContain("em-2026", publicJson);
        Assert.DoesNotContain("patientnumber", publicJson);
        Assert.DoesNotContain("patientid", publicJson);
    }

    // ===================================================================== permissions and routes
    [Fact]
    public async Task Permissions_AreGrantedOnlyToTheIntendedRoles()
    {
        await using var db = await TestSupport.CreateSeededContextAsync();
        async Task<HashSet<string>> For(string role) => (await db.RolePermissions
            .Where(link => link.Role.Name == role).Select(link => link.Permission.Code).ToListAsync()).ToHashSet();

        var driver = await For("Ambulance Driver");
        Assert.Equal(new HashSet<string> { "ambulances.driver.location", "ambulances.driver.status" }, driver);

        var providerAdmin = await For("Ambulance Provider Admin");
        Assert.Equal(new HashSet<string> { "ambulances.read", "ambulances.manage", "ambulances.tracking.read" }, providerAdmin);
        Assert.DoesNotContain("ambulances.dispatch", providerAdmin);
        Assert.DoesNotContain("ambulances.requests.read", providerAdmin);   // the hub and dispatch desk stay closed to providers
        Assert.DoesNotContain("ambulances.providers.manage", providerAdmin);

        var receptionist = await For("Receptionist");
        foreach (var code in new[] { "ambulances.read", "ambulances.requests.read", "ambulances.requests.manage", "ambulances.dispatch", "ambulances.tracking.read" })
            Assert.Contains(code, receptionist);
        foreach (var code in new[] { "ambulances.manage", "ambulances.providers.manage", "ambulances.driver.location", "ambulances.driver.status" })
            Assert.DoesNotContain(code, receptionist);

        foreach (var role in new[] { "Doctor", "Nurse", "Pharmacist", "Lab Technician", "Accountant", "Patient" })
            Assert.DoesNotContain(await For(role), code => code.StartsWith("ambulances."));

        var admin = await For("Hospital Admin");
        foreach (var code in new[] { "ambulances.manage", "ambulances.dispatch", "ambulances.providers.manage" })
            Assert.Contains(code, admin);

        // the existing emergency permission is untouched
        Assert.Contains("emergency.manage", await For("Doctor"));
        Assert.Contains("emergency.manage", await For("Receptionist"));
    }

    [Fact]
    public async Task DispatchDesk_RefusesProviderLinkedUsers_EvenIfTheyWereGivenThePermission()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var a = await AddProviderAsync(world, "Alpha Ambulances", "LIC-A", "alpha.admin@provider.test");
        var resolver = new AmbulanceCallerResolver(world.Db);

        await Assert.ThrowsAsync<ForbiddenException>(() => resolver.RequireHospitalStaffAsync(a.AdminUserId, Ct));
        var staff = await resolver.RequireHospitalStaffAsync(world.Admin.Id, Ct);
        Assert.False(staff.IsProviderScoped);
    }

    [Fact]
    public void Controllers_ArePublicOnlyWhereIntended_AndRateLimited()
    {
        // public booking + tracking: anonymous and rate limited
        Assert.NotEmpty(typeof(AmbulanceRequestsController).GetCustomAttributes<AllowAnonymousAttribute>());
        var publicActions = typeof(AmbulanceRequestsController).GetMethods().Where(m => m.DeclaringType == typeof(AmbulanceRequestsController) && m.GetCustomAttributes<HttpMethodAttribute>().Any()).ToList();
        Assert.Equal(2, publicActions.Count);
        Assert.All(publicActions, action => Assert.NotEmpty(action.GetCustomAttributes<EnableRateLimitingAttribute>()));

        // every other ambulance controller requires authentication, and its actions require a permission
        foreach (var type in new[] { typeof(AmbulancesController), typeof(AmbulanceDispatchController), typeof(AmbulanceDriversController), typeof(AmbulanceProvidersController) })
        {
            Assert.NotEmpty(type.GetCustomAttributes<AuthorizeAttribute>(inherit: true));
            Assert.Empty(type.GetCustomAttributes<AllowAnonymousAttribute>());
        }

        // permission-gated actions (the provider controller checks permissions inside the action for its mixed hospital/provider access)
        foreach (var type in new[] { typeof(AmbulancesController), typeof(AmbulanceDispatchController), typeof(AmbulanceDriversController) })
            foreach (var action in type.GetMethods().Where(m => m.DeclaringType == type && m.GetCustomAttributes<HttpMethodAttribute>().Any()))
                Assert.Contains(action.GetCustomAttributes<AuthorizeAttribute>(true), a => a.Policy!.StartsWith("Permission:ambulances."));

        // approval and registration are hospital-administrator-only by permission
        var approval = typeof(AmbulanceProvidersController).GetMethod(nameof(AmbulanceProvidersController.SetApproval))!;
        Assert.Contains(approval.GetCustomAttributes<AuthorizeAttribute>(), a => a.Policy == "Permission:ambulances.providers.manage");
        var register = typeof(AmbulanceProvidersController).GetMethod(nameof(AmbulanceProvidersController.Create))!;
        Assert.Contains(register.GetCustomAttributes<AuthorizeAttribute>(), a => a.Policy == "Permission:ambulances.providers.manage");

        // driver endpoints take no id from the caller: there is no Guid parameter on any of them
        foreach (var action in typeof(AmbulanceDriversController).GetMethods().Where(m => m.DeclaringType == typeof(AmbulanceDriversController) && m.GetCustomAttributes<HttpMethodAttribute>().Any()))
            Assert.DoesNotContain(action.GetParameters(), p => p.ParameterType == typeof(Guid) || p.ParameterType == typeof(Guid?));

        // the existing emergency controller stays authenticated and permission-gated
        Assert.NotEmpty(typeof(EmergencyController).GetCustomAttributes<AuthorizeAttribute>(inherit: true));
        Assert.Empty(typeof(EmergencyController).GetCustomAttributes<AllowAnonymousAttribute>());
    }
}

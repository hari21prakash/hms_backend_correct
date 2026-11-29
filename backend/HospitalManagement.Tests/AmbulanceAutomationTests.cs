using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Helpers;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>A clock the test moves by hand, so a 15 second dwell takes no real time.</summary>
public sealed class ManualTimeProvider(DateTimeOffset start) : TimeProvider
{
    private DateTimeOffset _now = start;
    public override DateTimeOffset GetUtcNow() => _now;
    public void Advance(TimeSpan by) => _now += by;
}

public sealed class StaticOptionsMonitor<T>(T value) : IOptionsMonitor<T>
{
    public T CurrentValue { get; set; } = value;
    public T Get(string? name) => CurrentValue;
    public IDisposable? OnChange(Action<T, string?> listener) => null;
}

// =====================================================================================================================
/// <summary>The pure geofence rules. No database, no clock: every threshold is an explicit argument.</summary>
public class GeofenceTests
{
    private static readonly DateTime T0 = new(2026, 11, 22, 10, 0, 0, DateTimeKind.Utc);
    private const double Lat = 9.45, Lon = 77.55;
    private static readonly GeofenceSettings Pickup = new(100, 50, TimeSpan.FromSeconds(15), 200);
    private static readonly GeofenceSettings Hospital = new(150, 50, TimeSpan.FromSeconds(15), 200);

    /// <summary>A fix <paramref name="northDegrees"/> north of the target (0.001 degrees is about 111 m), received <paramref name="seconds"/> after T0.</summary>
    private static GeoFix Fix(double seconds, double northDegrees = 0.0003, double? accuracy = 10) =>
        new(Lat + northDegrees, Lon, accuracy, T0.AddSeconds(seconds));

    private static GeofenceResult Run(GeofenceSettings settings, params GeoFix[] fixes) => Geofence.Evaluate(fixes, Lat, Lon, settings);

    [Fact]
    public void Distance_IsTheHaversineGreatCircleDistanceInMetres()
    {
        Assert.Equal(0, Geofence.DistanceMeters(Lat, Lon, Lat, Lon), 3);
        Assert.InRange(Geofence.DistanceMeters(0, 0, 0.001, 0), 110.7, 111.7);      // 0.001 degree of latitude is about 111.2 m
        Assert.InRange(Geofence.DistanceMeters(0, 0, 0, 0.001), 110.7, 111.7);      // and of longitude at the equator
        Assert.Equal(Geofence.DistanceMeters(Lat, Lon, Lat + 0.01, Lon + 0.01), Geofence.DistanceMeters(Lat + 0.01, Lon + 0.01, Lat, Lon), 6);
    }

    [Fact]
    public void NoFix_IsNeverArrival() => Assert.Equal(GeofenceOutcome.NoFix, Run(Pickup).Outcome);

    [Fact]
    public void InsideForTheFullDwellTime_Arrives_AndReportsWhenTheAmbulanceEnteredTheZone()
    {
        var result = Run(Pickup, Fix(0), Fix(5), Fix(10), Fix(15));
        Assert.True(result.Arrived);
        Assert.Equal(T0, result.InsideSince);
        Assert.Equal(T0.AddSeconds(15), result.Fix!.Value.At);
    }

    [Fact]
    public void InsideForLessThanTheDwellTime_DoesNotArrive()
    {
        Assert.Equal(GeofenceOutcome.DwellNotMet, Run(Pickup, Fix(0)).Outcome);                          // one fix proves nothing
        Assert.Equal(GeofenceOutcome.DwellNotMet, Run(Pickup, Fix(0), Fix(5), Fix(10)).Outcome);
        Assert.Equal(GeofenceOutcome.DwellNotMet, Run(Pickup, Fix(0), Fix(7), Fix(14.9)).Outcome);       // just short
        Assert.True(Run(Pickup, Fix(0), Fix(7.5), Fix(15)).Arrived);                                     // exactly the dwell time
    }

    [Fact]
    public void TheRadiusIsInclusiveAtTheEdge_AndOutsideNeverArrives()
    {
        Assert.True(Run(Pickup, Fix(0, 0.00089), Fix(5, 0.00089), Fix(10, 0.00089), Fix(15, 0.00089)).Arrived);          // about 99 m
        var outside = Run(Pickup, Fix(0, 0.00091), Fix(5, 0.00091), Fix(10, 0.00091), Fix(15, 0.00091));                // about 101 m
        Assert.Equal(GeofenceOutcome.OutsideZone, outside.Outcome);
        Assert.InRange(outside.DistanceMeters!.Value, 100, 103);
    }

    [Fact]
    public void ThePickupAndHospitalRadiiAreIndependentSettings()
    {
        // about 120 m: outside the 100 m pickup zone, inside the 150 m hospital zone
        var fixes = new[] { Fix(0, 0.00108), Fix(5, 0.00108), Fix(10, 0.00108), Fix(15, 0.00108) };
        Assert.Equal(GeofenceOutcome.OutsideZone, Run(Pickup, fixes).Outcome);
        Assert.True(Run(Hospital, fixes).Arrived);
    }

    [Fact]
    public void AccuracyIsValidated_AtTheLimitItPasses_BeyondItOrUnknownItFails()
    {
        Assert.True(Run(Pickup, Fix(0, accuracy: 50), Fix(5, accuracy: 50), Fix(10, accuracy: 50), Fix(15, accuracy: 50)).Arrived);
        Assert.Equal(GeofenceOutcome.AccuracyTooLow, Run(Pickup, Fix(0, accuracy: 50.1), Fix(5, accuracy: 50.1), Fix(10, accuracy: 50.1), Fix(15, accuracy: 50.1)).Outcome);
        Assert.Equal(GeofenceOutcome.AccuracyUnknown, Run(Pickup, Fix(0, accuracy: null), Fix(5, accuracy: null), Fix(10, accuracy: null), Fix(15, accuracy: null)).Outcome);
    }

    [Fact]
    public void APoorFixInTheMiddleRestartsTheDwell_SoAnUntrustedPositionNeverCountsAsInside()
    {
        Assert.Equal(GeofenceOutcome.DwellNotMet, Run(Pickup, Fix(0), Fix(5), Fix(10, accuracy: 80), Fix(15), Fix(20)).Outcome);
        // the dwell is then measured from the first GOOD fix after the poor one
        Assert.Equal(GeofenceOutcome.DwellNotMet, Run(Pickup, Fix(0, accuracy: 80), Fix(5, accuracy: 80), Fix(10), Fix(15), Fix(20)).Outcome);
        Assert.True(Run(Pickup, Fix(0, accuracy: 80), Fix(5, accuracy: 80), Fix(10), Fix(15), Fix(20), Fix(25)).Arrived);
    }

    [Fact]
    public void LeavingTheZoneAndComingBack_StartsTheDwellAgain()
    {
        var leftAndReturned = new[] { Fix(5), Fix(10), Fix(15), Fix(20, 0.003), Fix(25), Fix(30), Fix(35) };      // Fix(20, 0.003) is about 333 m away
        Assert.Equal(GeofenceOutcome.DwellNotMet, Geofence.Evaluate(leftAndReturned, Lat, Lon, Pickup).Outcome);
        Assert.True(Geofence.Evaluate([.. leftAndReturned, Fix(40)], Lat, Lon, Pickup).Arrived);
    }

    [Fact]
    public void AnImpossibleJumpBetweenFixes_IsTreatedAsAGlitch_AndRestartsTheDwell()
    {
        // A very large zone, so two points 8 km apart are both "inside". 8 km in 5 s is far beyond 200 km/h.
        var huge = new GeofenceSettings(5000, 50, TimeSpan.FromSeconds(15), 200);
        GeoFix At(double seconds, double north) => new(Lat + north, Lon, 10, T0.AddSeconds(seconds));
        var fixes = new List<GeoFix> { At(5, 0.036), At(10, -0.036), At(15, -0.036), At(20, -0.036) };
        Assert.True(Geofence.IsImplausibleJump(fixes[0], fixes[1], 200));
        Assert.Equal(GeofenceOutcome.DwellNotMet, Geofence.Evaluate(fixes, Lat, Lon, huge).Outcome);              // only 10 s since the jump
        fixes.Add(At(25, -0.036));
        var arrived = Geofence.Evaluate(fixes, Lat, Lon, huge);
        Assert.True(arrived.Arrived);
        Assert.Equal(T0.AddSeconds(10), arrived.InsideSince);                                                    // measured from AFTER the jump
    }

    [Fact]
    public void NormalGpsJitter_IsNotAJump()
    {
        Assert.False(Geofence.IsImplausibleJump(Fix(0, 0), Fix(3, 0.00009), 200));                                // about 10 m in 3 s
        Assert.False(Geofence.IsImplausibleJump(Fix(0, 0), Fix(0, 0.00009), 200));                                // same instant, within jitter
        Assert.True(Geofence.IsImplausibleJump(Fix(0, 0), Fix(0, 0.002), 200));                                   // 220 m at the same instant
    }

    [Fact]
    public void Options_FallBackToSafeDefaults_SoATypoCanNeverDisableTheChecks()
    {
        var broken = new AmbulanceAutomationOptions
        {
            PickupRadiusMeters = 0, HospitalRadiusMeters = -5, MaxAccuracyMeters = double.NaN, DwellSeconds = -1, MaxPlausibleSpeedKmh = 0,
        };
        Assert.Equal(new GeofenceSettings(100, 50, TimeSpan.FromSeconds(15), 200), broken.PickupSettings());
        Assert.Equal(new GeofenceSettings(150, 50, TimeSpan.FromSeconds(15), 200), broken.HospitalSettings());
        Assert.False(new AmbulanceAutomationOptions().HasHospitalLocation);
        Assert.False(new AmbulanceAutomationOptions { HospitalLatitude = 95, HospitalLongitude = 10 }.HasHospitalLocation);
        Assert.True(new AmbulanceAutomationOptions { HospitalLatitude = 9.5, HospitalLongitude = 77.6 }.HasHospitalLocation);
    }
}

// =====================================================================================================================
/// <summary>
/// The GPS-assisted driver workflow through the real tracking service on the in-memory provider, with a hand-driven clock.
/// As elsewhere, unique indexes and check constraints are not enforced by the in-memory provider.
/// </summary>
public class AmbulanceAutomationWorkflowTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private const double PickupLat = 9.4500, PickupLon = 77.5500;
    private const double HospitalLat = 9.5000, HospitalLon = 77.6000;
    private const double NearBy = 0.0003;        // about 33 m
    private const double FarAway = 0.003;        // about 333 m

    private sealed class Scenario : IAsyncDisposable
    {
        public required AmbulanceWorld World { get; init; }
        public required AmbulanceTrackingService Tracking { get; init; }
        public required ManualTimeProvider Clock { get; init; }
        public required StaticOptionsMonitor<AmbulanceAutomationOptions> Options { get; init; }
        public required Guid RequestId { get; init; }
        public required Guid AmbulanceId { get; init; }
        public required Guid DriverId { get; init; }
        public required AuditActor Actor { get; init; }
        public ValueTask DisposeAsync() => World.DisposeAsync();
    }

    private static AmbulanceAutomationOptions WithHospital() =>
        new() { HospitalName = "City General", HospitalLatitude = HospitalLat, HospitalLongitude = HospitalLon };

    private static async Task<Scenario> StartAsync(AmbulanceAutomationOptions? options = null, bool acceptAndStart = true)
    {
        var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync(PickupLat, PickupLon);
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("AUTO 001", $"auto{Guid.NewGuid():N}@hospital.test");
        await world.Dispatch.AssignAsync(booking.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);
        var clock = new ManualTimeProvider(DateTimeOffset.UtcNow.AddSeconds(2));
        var monitor = new StaticOptionsMonitor<AmbulanceAutomationOptions>(options ?? new AmbulanceAutomationOptions());
        var tracking = new AmbulanceTrackingService(world.Db, world.Broadcaster, new AmbulancePublisher(world.Db, world.Broadcaster, world.Requests), monitor, clock);
        var scenario = new Scenario
        {
            World = world, Tracking = tracking, Clock = clock, Options = monitor, RequestId = booking.Id, AmbulanceId = ambulanceId,
            DriverId = driverId, Actor = AmbulanceWorld.ActorOf(driverId),
        };
        if (acceptAndStart) await tracking.AcceptAndStartAsync(driverId, scenario.Actor, Ct);
        return scenario;
    }

    /// <summary>Advances the clock, then posts one GPS fix (the server stamps it with the clock's time).</summary>
    private static async Task<DriverLocationResultDto> PostAsync(Scenario s, double lat, double lon, double? accuracy = 10, int afterSeconds = 5)
    {
        s.Clock.Advance(TimeSpan.FromSeconds(afterSeconds));
        return await s.Tracking.UpdateLocationAsync(
            s.DriverId, new DriverLocationRequest { Latitude = lat, Longitude = lon, AccuracyMeters = accuracy, SpeedKmh = 5 }, Ct, s.Actor);
    }

    private static Task<DriverLocationResultDto> AtPickupAsync(Scenario s, double north = NearBy, double? accuracy = 10, int afterSeconds = 5) =>
        PostAsync(s, PickupLat + north, PickupLon, accuracy, afterSeconds);

    private static Task<DriverLocationResultDto> AtHospitalAsync(Scenario s, double north = NearBy, double? accuracy = 10, int afterSeconds = 5) =>
        PostAsync(s, HospitalLat + north, HospitalLon, accuracy, afterSeconds);

    private static async Task<string?> UntilArrivalAsync(Func<Task<DriverLocationResultDto>> post, int maxFixes = 8)
    {
        for (var i = 0; i < maxFixes; i++)
        {
            var result = await post();
            Assert.True(result.Accepted);
            if (result.ArrivalEvent is not null) return result.ArrivalEvent;
        }
        return null;
    }

    private static Task<int> HistoryCountAsync(Scenario s, string toStatus) =>
        s.World.Db.AmbulanceStatusHistories.AsNoTracking().CountAsync(h => h.RequestId == s.RequestId && h.ToStatus == toStatus);

    private static Task<AmbulanceAssignment> AssignmentAsync(Scenario s) =>
        s.World.Db.AmbulanceAssignments.AsNoTracking().SingleAsync();

    // ------------------------------------------------------------------------------------------------ accept = start
    [Fact]
    public async Task Accept_StartsTheTripAndTrackingInOneStep_AndRepeatingItChangesNothing()
    {
        await using var s = await StartAsync(acceptAndStart: false);
        Assert.False((await s.Tracking.GetMyAssignmentAsync(s.DriverId, Ct))!.TrackingRequired);

        var started = await s.Tracking.AcceptAndStartAsync(s.DriverId, s.Actor, Ct);

        Assert.Equal(AssignmentStatus.EnRoute, started!.Status);
        Assert.True(started.TrackingRequired);                                                        // the GPS watch starts now
        Assert.Equal(AmbulanceRequestStatus.Dispatched, await s.World.RequestStatusAsync(s.RequestId));
        Assert.Equal(AmbulanceStatus.Dispatched, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
        var assignment = await AssignmentAsync(s);
        Assert.NotNull(assignment.AcceptedAt);
        Assert.NotNull(assignment.StartedAt);

        // a double tap or a retry after a lost response: no new history, no new real-time event
        var histories = await s.World.Db.AmbulanceStatusHistories.CountAsync();
        var broadcasts = s.World.Broadcaster.Changed.Count;
        var again = await s.Tracking.AcceptAndStartAsync(s.DriverId, s.Actor, Ct);
        Assert.Equal(AssignmentStatus.EnRoute, again!.Status);
        Assert.Equal(histories, await s.World.Db.AmbulanceStatusHistories.CountAsync());
        Assert.Equal(broadcasts, s.World.Broadcaster.Changed.Count);
    }

    [Fact]
    public async Task Accept_AnnouncesTheStartedTripToTheDispatchDashboard()
    {
        await using var s = await StartAsync(acceptAndStart: false);
        var before = s.World.Broadcaster.Changed.Count;
        await s.Tracking.AcceptAndStartAsync(s.DriverId, s.Actor, Ct);
        Assert.Equal(before + 1, s.World.Broadcaster.Changed.Count);
        Assert.Equal(AmbulanceRequestStatus.Dispatched, s.World.Broadcaster.Changed[^1].Request.Status);
    }

    [Fact]
    public async Task Accept_IsRefusedOnceTheTripIsPastThatStep_AndForAnotherDriver()
    {
        await using var s = await StartAsync();
        await AtPickupAsync(s);
        await s.Tracking.ArrivedAsync(s.DriverId, s.Actor, Ct);
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.AcceptAndStartAsync(s.DriverId, s.Actor, Ct));        // already Arrived

        var other = await s.World.AddHospitalDriverAsync("other.driver@hospital.test");
        await Assert.ThrowsAsync<NotFoundException>(() => s.Tracking.AcceptAndStartAsync(other, AmbulanceWorld.ActorOf(other), Ct));
        await Assert.ThrowsAsync<NotFoundException>(() => s.Tracking.HospitalArrivedAsync(other, AmbulanceWorld.ActorOf(other), Ct));
    }

    // ------------------------------------------------------------------------------------------------ pickup arrival
    [Fact]
    public async Task PickupArrival_IsRecordedByTheServerAfterTheDwellTime_WithTimeCoordinatesAndMethod()
    {
        await using var s = await StartAsync();
        var broadcasts = s.World.Broadcaster.Changed.Count;

        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);                                           // t=5  : first fix
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);                                           // t=10
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);                                           // t=15 : only 10 s inside
        Assert.Equal(AmbulanceRequestStatus.Dispatched, await s.World.RequestStatusAsync(s.RequestId));
        var last = await AtPickupAsync(s);                                                            // t=20 : 15 s inside
        Assert.Equal("ArrivedAtPickup", last.ArrivalEvent);

        Assert.Equal(AmbulanceRequestStatus.Arrived, await s.World.RequestStatusAsync(s.RequestId));
        var assignment = await AssignmentAsync(s);
        Assert.Equal(AssignmentStatus.Arrived, assignment.Status);
        Assert.Equal(AmbulanceRules.ArrivalAuto, assignment.ArrivalMethod);
        Assert.Equal(PickupLat + NearBy, assignment.ArrivedLatitude!.Value, 6);
        Assert.Equal(PickupLon, assignment.ArrivedLongitude!.Value, 6);
        Assert.Equal(10d, assignment.ArrivedAccuracyMeters);
        Assert.NotNull(assignment.ArrivedAt);
        Assert.True(assignment.IsActive);                                                             // tracking continues; the trip is not over

        Assert.Contains(s.World.Broadcaster.Arrivals, a => a.RequestId == s.RequestId);               // the public page is told
        Assert.Equal(broadcasts + 1, s.World.Broadcaster.Changed.Count);                              // exactly one dashboard update
        Assert.Equal(1, await HistoryCountAsync(s, "Arrived"));
    }

    [Fact]
    public async Task PickupArrival_IsNeverRecordedTwice_WhateverTheLaterGpsFixesSay()
    {
        await using var s = await StartAsync();
        Assert.Equal("ArrivedAtPickup", await UntilArrivalAsync(() => AtPickupAsync(s)));
        var broadcasts = s.World.Broadcaster.Changed.Count;
        var arrivals = s.World.Broadcaster.Arrivals.Count;

        for (var i = 0; i < 6; i++) Assert.Null((await AtPickupAsync(s)).ArrivalEvent);               // still parked at the scene
        await AtPickupAsync(s, FarAway);                                                              // and driving off again

        Assert.Equal(1, await HistoryCountAsync(s, "Arrived"));
        Assert.Equal(arrivals, s.World.Broadcaster.Arrivals.Count);
        Assert.Equal(broadcasts, s.World.Broadcaster.Changed.Count);                                  // no duplicate SignalR updates either
        Assert.Equal(AssignmentStatus.Arrived, (await AssignmentAsync(s)).Status);
    }

    [Fact]
    public async Task PickupArrival_NeedsGoodAccuracy_PoorOrMissingAccuracyNeverCounts()
    {
        await using var s = await StartAsync();
        for (var i = 0; i < 8; i++) Assert.Null((await AtPickupAsync(s, accuracy: 80)).ArrivalEvent);      // 40 s at the scene, but inaccurate
        for (var i = 0; i < 8; i++) Assert.Null((await AtPickupAsync(s, accuracy: null)).ArrivalEvent);    // accuracy not reported at all
        Assert.Equal(AmbulanceRequestStatus.Dispatched, await s.World.RequestStatusAsync(s.RequestId));
        Assert.Null((await AssignmentAsync(s)).ArrivalMethod);

        // the dwell is counted from the first GOOD fix: t=...+5, +10, +15 are not enough, the 4th good fix is
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Equal("ArrivedAtPickup", (await AtPickupAsync(s)).ArrivalEvent);
    }

    [Fact]
    public async Task PickupArrival_IsNotRecordedWhileOutsideTheZone_AndEnteringAndLeavingRestartsTheDwell()
    {
        await using var s = await StartAsync();
        for (var i = 0; i < 6; i++) Assert.Null((await AtPickupAsync(s, FarAway)).ArrivalEvent);           // close, but 333 m away

        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Null((await AtPickupAsync(s, FarAway)).ArrivalEvent);                                       // leaves the zone: dwell restarts
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Equal("ArrivedAtPickup", (await AtPickupAsync(s)).ArrivalEvent);
    }

    [Fact]
    public async Task Gps_DuplicateAndTooFrequentUpdates_AreIdempotent_AndNeverCreateAnArrival()
    {
        await using var s = await StartAsync();
        Assert.True((await AtPickupAsync(s)).Accepted);
        var stored = await s.World.Db.AmbulanceLocationHistories.CountAsync();

        for (var i = 0; i < 5; i++)
        {
            var repeat = await AtPickupAsync(s, afterSeconds: 0);                                      // the same instant, again and again
            Assert.False(repeat.Accepted);
            Assert.Equal("throttled", repeat.Reason);
            Assert.Null(repeat.ArrivalEvent);
        }
        Assert.Equal(stored, await s.World.Db.AmbulanceLocationHistories.CountAsync());
        Assert.Equal(AmbulanceRequestStatus.Dispatched, await s.World.RequestStatusAsync(s.RequestId));
    }

    [Fact]
    public async Task PickupArrival_IsNeverRecordedFromFixesBeforeTheTripStarted_OrWhenAutomationIsSwitchedOff()
    {
        await using var disabled = await StartAsync(new AmbulanceAutomationOptions { Enabled = false });
        var dto = await disabled.Tracking.GetMyAssignmentAsync(disabled.DriverId, Ct);
        Assert.False(dto!.AutoPickupArrival);
        for (var i = 0; i < 10; i++) Assert.Null((await AtPickupAsync(disabled)).ArrivalEvent);          // 50 s at the scene
        Assert.Equal(AmbulanceRequestStatus.Dispatched, await disabled.World.RequestStatusAsync(disabled.RequestId));

        await using var notStarted = await StartAsync(acceptAndStart: false);
        await Assert.ThrowsAsync<ConflictException>(() => AtPickupAsync(notStarted));                    // GPS is refused before the trip
    }

    [Fact]
    public async Task ManualArrival_StillWorksAsTheFallback_AndIsRecordedAsManual()
    {
        await using var s = await StartAsync();
        await AtPickupAsync(s, FarAway);                                                                 // GPS works but the app never detected the arrival
        var dto = await s.Tracking.ArrivedAsync(s.DriverId, s.Actor, Ct);

        Assert.Equal(AssignmentStatus.Arrived, dto!.Status);
        var assignment = await AssignmentAsync(s);
        Assert.Equal(AmbulanceRules.ArrivalManual, assignment.ArrivalMethod);
        Assert.Equal(PickupLat + FarAway, assignment.ArrivedLatitude!.Value, 6);                         // the last known position is kept
        Assert.Equal(1, await HistoryCountAsync(s, "Arrived"));
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.ArrivedAsync(s.DriverId, s.Actor, Ct));   // and cannot be repeated
    }

    // ------------------------------------------------------------------------------------------------ pickup + hospital
    private static async Task ArriveAndPickUpAsync(Scenario s)
    {
        Assert.Equal("ArrivedAtPickup", await UntilArrivalAsync(() => AtPickupAsync(s)));
        s.Clock.Advance(TimeSpan.FromSeconds(5));
        var dto = await s.Tracking.PatientPickedUpAsync(s.DriverId, s.Actor, Ct);
        Assert.Equal(AssignmentStatus.PickedUp, dto!.Status);
    }

    [Fact]
    public async Task HospitalArrival_IsRecordedByTheServer_ThenTheDriverConfirmsTheHandover()
    {
        await using var s = await StartAsync(WithHospital());
        var dto = await s.Tracking.GetMyAssignmentAsync(s.DriverId, Ct);
        Assert.Equal("City General", dto!.HospitalName);
        Assert.Equal(HospitalLat, dto.HospitalLatitude);
        Assert.True(dto.AutoPickupArrival);
        Assert.True(dto.AutoHospitalArrival);
        Assert.Equal(50d, dto.MaxAccuracyMeters);

        await ArriveAndPickUpAsync(s);

        // still near the pickup point after pick-up: that is NOT the hospital
        for (var i = 0; i < 6; i++) Assert.Null((await AtPickupAsync(s)).ArrivalEvent);
        Assert.Equal(AmbulanceRequestStatus.PatientPickedUp, await s.World.RequestStatusAsync(s.RequestId));

        var broadcasts = s.World.Broadcaster.Changed.Count;
        Assert.Equal("ArrivedAtHospital", await UntilArrivalAsync(() => AtHospitalAsync(s)));

        Assert.Equal(AmbulanceRequestStatus.AtHospital, await s.World.RequestStatusAsync(s.RequestId));
        Assert.Equal(AmbulanceStatus.OnTrip, await s.World.AmbulanceStatusAsync(s.AmbulanceId));          // not released yet
        var assignment = await AssignmentAsync(s);
        Assert.Equal(AssignmentStatus.PickedUp, assignment.Status);                                         // GPS alone never completes the trip
        Assert.True(assignment.IsActive);
        Assert.Equal(AmbulanceRules.ArrivalAuto, assignment.HospitalArrivalMethod);
        Assert.NotNull(assignment.HospitalArrivedAt);
        Assert.Equal(HospitalLat + NearBy, assignment.HospitalArrivedLatitude!.Value, 6);
        Assert.Equal(HospitalLon, assignment.HospitalArrivedLongitude!.Value, 6);
        Assert.Equal(broadcasts + 1, s.World.Broadcaster.Changed.Count);

        // more fixes at the hospital change nothing
        for (var i = 0; i < 4; i++) Assert.Null((await AtHospitalAsync(s)).ArrivalEvent);
        Assert.Equal(1, await HistoryCountAsync(s, "AtHospital"));

        var shown = await s.Tracking.GetMyAssignmentAsync(s.DriverId, Ct);
        Assert.Equal(AmbulanceRequestStatus.AtHospital, shown!.RequestStatus);                              // the screen now offers "Confirm Patient Handover"

        s.Clock.Advance(TimeSpan.FromSeconds(5));
        Assert.Null(await s.Tracking.CompleteAsync(s.DriverId, s.Actor, Ct));                               // handover
        var finished = await AssignmentAsync(s);
        Assert.Equal(AssignmentStatus.Completed, finished.Status);
        Assert.False(finished.IsActive);
        Assert.NotNull(finished.CompletedAt);
        Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));         // released only now
        Assert.Equal(AmbulanceRequestStatus.AtHospital, await s.World.RequestStatusAsync(s.RequestId));     // dispatch still finishes the request
        Assert.Equal(1, await HistoryCountAsync(s, "AtHospital"));                                          // the handover did not repeat it

        await Assert.ThrowsAsync<ConflictException>(() => AtHospitalAsync(s));                              // a finished trip accepts no more GPS
        await Assert.ThrowsAsync<NotFoundException>(() => s.Tracking.HospitalArrivedAsync(s.DriverId, s.Actor, Ct));

        await s.World.Dispatch.CompleteAsync(s.RequestId, s.World.Staff, AmbulanceWorld.FullView, Ct);
        var statuses = await s.World.Db.AmbulanceStatusHistories.AsNoTracking().Where(h => h.RequestId == s.RequestId).OrderBy(h => h.ChangedAt).Select(h => h.ToStatus).ToListAsync();
        Assert.Equal(new[] { "Requested", "Accepted", "Assigned", "Dispatched", "Arrived", "PatientPickedUp", "AtHospital", "Completed" }, statuses);
    }

    [Fact]
    public async Task HospitalArrival_WithoutAConfiguredHospital_IsNeverAutomatic_SoTheDriverUsesTheFallback()
    {
        await using var s = await StartAsync();                                                             // no hospital coordinates
        var dto = await s.Tracking.GetMyAssignmentAsync(s.DriverId, Ct);
        Assert.False(dto!.AutoHospitalArrival);
        Assert.Null(dto.HospitalLatitude);
        await ArriveAndPickUpAsync(s);

        for (var i = 0; i < 8; i++) Assert.Null((await AtHospitalAsync(s)).ArrivalEvent);
        Assert.Equal(AmbulanceRequestStatus.PatientPickedUp, await s.World.RequestStatusAsync(s.RequestId));

        var manual = await s.Tracking.HospitalArrivedAsync(s.DriverId, s.Actor, Ct);
        Assert.Equal(AmbulanceRequestStatus.AtHospital, manual!.RequestStatus);
        Assert.Equal(AssignmentStatus.PickedUp, manual.Status);
        var assignment = await AssignmentAsync(s);
        Assert.Equal(AmbulanceRules.ArrivalManual, assignment.HospitalArrivalMethod);
        Assert.NotNull(assignment.HospitalArrivedAt);

        // repeating the fallback is harmless
        var broadcasts = s.World.Broadcaster.Changed.Count;
        await s.Tracking.HospitalArrivedAsync(s.DriverId, s.Actor, Ct);
        Assert.Equal(1, await HistoryCountAsync(s, "AtHospital"));
        Assert.Equal(broadcasts, s.World.Broadcaster.Changed.Count);

        Assert.Null(await s.Tracking.CompleteAsync(s.DriverId, s.Actor, Ct));
        Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
    }

    [Fact]
    public async Task Handover_WithoutAnyHospitalArrivalStep_StillWorks_AsBefore()
    {
        await using var s = await StartAsync();
        await ArriveAndPickUpAsync(s);
        Assert.Null(await s.Tracking.CompleteAsync(s.DriverId, s.Actor, Ct));

        Assert.Equal(AmbulanceRequestStatus.AtHospital, await s.World.RequestStatusAsync(s.RequestId));
        Assert.Equal(AmbulanceStatus.Available, await s.World.AmbulanceStatusAsync(s.AmbulanceId));
        Assert.Equal(AmbulanceRules.ArrivalManual, (await AssignmentAsync(s)).HospitalArrivalMethod);
    }

    [Fact]
    public async Task InvalidTransitions_AreRefused_TheDriverCannotSkipTheConfirmations()
    {
        await using var s = await StartAsync(WithHospital());
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.PatientPickedUpAsync(s.DriverId, s.Actor, Ct));   // not at the scene yet
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.HospitalArrivedAsync(s.DriverId, s.Actor, Ct));   // no patient on board
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.CompleteAsync(s.DriverId, s.Actor, Ct));          // no handover without a pick-up

        Assert.Equal("ArrivedAtPickup", await UntilArrivalAsync(() => AtPickupAsync(s)));
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.HospitalArrivedAsync(s.DriverId, s.Actor, Ct));   // still not picked up
        await Assert.ThrowsAsync<ConflictException>(() => s.Tracking.CompleteAsync(s.DriverId, s.Actor, Ct));

        // being at the hospital's door before the patient is on board records nothing
        for (var i = 0; i < 8; i++) Assert.Null((await AtHospitalAsync(s)).ArrivalEvent);
        Assert.Equal(AmbulanceRequestStatus.Arrived, await s.World.RequestStatusAsync(s.RequestId));
    }

    [Fact]
    public async Task ChangingTheHospitalDestination_TakesEffectImmediately_ForTheNextFixes()
    {
        await using var s = await StartAsync(WithHospital());
        await ArriveAndPickUpAsync(s);

        // the hospital moves (for example to another entrance or wing) before the ambulance gets there
        const double newLat = HospitalLat + 0.02;                                                            // about 2.2 km further north
        s.Options.CurrentValue = new AmbulanceAutomationOptions { HospitalName = "New Wing", HospitalLatitude = newLat, HospitalLongitude = HospitalLon };
        Assert.Equal("New Wing", (await s.Tracking.GetMyAssignmentAsync(s.DriverId, Ct))!.HospitalName);

        for (var i = 0; i < 6; i++) Assert.Null((await AtHospitalAsync(s)).ArrivalEvent);                    // the OLD location no longer counts
        Assert.Equal(AmbulanceRequestStatus.PatientPickedUp, await s.World.RequestStatusAsync(s.RequestId));

        Assert.Equal("ArrivedAtHospital", await UntilArrivalAsync(() => PostAsync(s, newLat + NearBy, HospitalLon)));
        Assert.Equal(AmbulanceRequestStatus.AtHospital, await s.World.RequestStatusAsync(s.RequestId));
    }
}

using System.Security.Claims;
using System.Text.Json;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Hubs;
using HospitalManagement.Api.Services;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace HospitalManagement.Tests;

// ---------------------------------------------------------------------------------------------------------------------
// Fakes: no network, no server. They record what a hub does and what the broadcaster sends to which group.
// ---------------------------------------------------------------------------------------------------------------------
internal sealed class FakeCallerContext(string connectionId, ClaimsPrincipal? user) : HubCallerContext
{
    public bool Aborted { get; private set; }
    public override string ConnectionId { get; } = connectionId;
    public override string? UserIdentifier => null;
    public override ClaimsPrincipal? User { get; } = user;
    public override IDictionary<object, object?> Items { get; } = new Dictionary<object, object?>();
    public override IFeatureCollection Features { get; } = new FeatureCollection();
    public override CancellationToken ConnectionAborted => CancellationToken.None;
    public override void Abort() => Aborted = true;
}

internal sealed class FakeGroups : IGroupManager
{
    public List<(string Connection, string Group)> Added { get; } = [];
    public List<(string Connection, string Group)> Removed { get; } = [];
    public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) { Added.Add((connectionId, groupName)); return Task.CompletedTask; }
    public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) { Removed.Add((connectionId, groupName)); return Task.CompletedTask; }
}

internal sealed record Sent(string Target, string Method, object?[] Args);

internal sealed class RecordingProxy(string target, List<Sent> log) : IClientProxy
{
    public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) { log.Add(new Sent(target, method, args)); return Task.CompletedTask; }
}

internal sealed class RecordingClients(List<Sent> log) : IHubClients
{
    private IClientProxy P(string target) => new RecordingProxy(target, log);
    public IClientProxy All => P("ALL");
    public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => P("ALL-EXCEPT");
    public IClientProxy Client(string connectionId) => P($"client:{connectionId}");
    public IClientProxy Clients(IReadOnlyList<string> connectionIds) => P("CLIENTS");
    public IClientProxy Group(string groupName) => P($"group:{groupName}");
    public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => P($"group:{groupName}");
    public IClientProxy Groups(IReadOnlyList<string> groupNames) => P("GROUPS");
    public IClientProxy User(string userId) => P($"user:{userId}");
    public IClientProxy Users(IReadOnlyList<string> userIds) => P("USERS");
}

internal sealed class RecordingHubContext<THub>(List<Sent> log) : IHubContext<THub> where THub : Hub
{
    public IHubClients Clients { get; } = new RecordingClients(log);
    public IGroupManager Groups { get; } = new FakeGroups();
}

public class AmbulanceHubTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private static ClaimsPrincipal Staff(params string[] permissions) => new(new ClaimsIdentity(
        permissions.Select(code => new Claim("permission", code)).Append(new Claim("sub", Guid.NewGuid().ToString())), "test"));

    private static AmbulanceTrackingHub TrackingHub(AmbulanceWorld world, string connection, out FakeCallerContext context, out FakeGroups groups)
    {
        context = new FakeCallerContext(connection, new ClaimsPrincipal(new ClaimsIdentity()));   // anonymous browser
        groups = new FakeGroups();
        return new AmbulanceTrackingHub(world.Requests) { Context = context, Groups = groups };
    }

    // ===================================================================== tracking hub: subscriptions
    [Fact]
    public async Task TrackingHub_ValidRequestNumberAndToken_JoinsOnlyThatRequestsGroup()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var hub = TrackingHub(world, "conn-1", out _, out var groups);

        Assert.True(await hub.Subscribe(booking.Number, booking.Token));

        var joined = Assert.Single(groups.Added);
        Assert.Equal(("conn-1", AmbulanceTrackingHub.GroupFor(booking.Id)), joined);
    }

    [Fact]
    public async Task TrackingHub_WrongTokenOrUnknownRequest_IsRefusedWithTheSameGenericMessage_AndJoinsNothing()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var one = await world.BookAsync();
        var two = await world.BookAsync(9.46, 77.56, "Other");
        var hub = TrackingHub(world, "conn-2", out _, out var groups);

        var wrongToken = await Assert.ThrowsAsync<HubException>(() => hub.Subscribe(one.Number, two.Token));
        var unknown = await Assert.ThrowsAsync<HubException>(() => hub.Subscribe("AMB-2099-000001", one.Token));
        var empty = await Assert.ThrowsAsync<HubException>(() => hub.Subscribe(one.Number, ""));

        Assert.Equal(AmbulanceTrackingHub.NotFoundMessage, wrongToken.Message);
        Assert.Equal(wrongToken.Message, unknown.Message);
        Assert.Equal(wrongToken.Message, empty.Message);
        Assert.Empty(groups.Added);
    }

    [Fact]
    public async Task TrackingHub_AConnectionFollowsExactlyOneRequest_AndSwitchingLeavesTheOldGroup()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var a = await world.BookAsync();
        var b = await world.BookAsync(9.46, 77.56, "Other");
        var hub = TrackingHub(world, "conn-3", out _, out var groups);

        await hub.Subscribe(a.Number, a.Token);
        await hub.Subscribe(b.Number, b.Token);

        Assert.Equal(AmbulanceTrackingHub.GroupFor(a.Id), Assert.Single(groups.Removed).Group);
        Assert.Equal(AmbulanceTrackingHub.GroupFor(b.Id), groups.Added.Last().Group);

        await hub.Unsubscribe();
        Assert.Equal(AmbulanceTrackingHub.GroupFor(b.Id), groups.Removed.Last().Group);
        Assert.NotEqual(AmbulanceTrackingHub.GroupFor(a.Id), AmbulanceTrackingHub.GroupFor(b.Id));
    }

    [Fact]
    public async Task TrackingHub_LimitsGuessingAttemptsPerConnection()
    {
        await using var world = await AmbulanceWorld.CreateAsync();
        var booking = await world.BookAsync();
        var hub = TrackingHub(world, "conn-4", out _, out var groups);

        for (var i = 0; i < AmbulanceTrackingHub.MaxSubscribeAttemptsPerConnection; i++)
            await Assert.ThrowsAsync<HubException>(() => hub.Subscribe(booking.Number, $"guess-{i}".PadRight(30, 'x')));

        // even the CORRECT token is refused once the connection has used up its attempts
        var blocked = await Assert.ThrowsAsync<HubException>(() => hub.Subscribe(booking.Number, booking.Token));
        Assert.Contains("Too many attempts", blocked.Message);
        Assert.Empty(groups.Added);
    }

    [Fact]
    public void TrackingHub_HasNoWayToListOrFollowEverything()
    {
        var methods = typeof(AmbulanceTrackingHub).GetMethods(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.DeclaredOnly)
            .Select(m => m.Name).OrderBy(n => n).ToArray();
        Assert.Equal(new[] { "Subscribe", "Unsubscribe" }, methods);
    }

    // ===================================================================== dispatch hub: authorization
    private static async Task<(FakeCallerContext Context, FakeGroups Groups)> ConnectDispatchAsync(ClaimsPrincipal? user)
    {
        var context = new FakeCallerContext("dispatch-conn", user);
        var groups = new FakeGroups();
        var hub = new AmbulanceDispatchHub { Context = context, Groups = groups };
        await hub.OnConnectedAsync();
        return (context, groups);
    }

    [Fact]
    public async Task DispatchHub_StaffWithADispatchPermission_JoinsTheDispatchGroup()
    {
        var (context, groups) = await ConnectDispatchAsync(Staff("ambulances.dispatch"));
        Assert.False(context.Aborted);
        Assert.Equal(new[] { AmbulanceDispatchHub.DispatchGroup }, groups.Added.Select(g => g.Group).ToArray());

        var (_, viaRequests) = await ConnectDispatchAsync(Staff("ambulances.requests.read"));
        Assert.Equal(new[] { AmbulanceDispatchHub.DispatchGroup }, viaRequests.Added.Select(g => g.Group).ToArray());
    }

    [Fact]
    public async Task DispatchHub_LiveGps_NeedsTheTrackingPermissionOnTopOfDispatchAccess()
    {
        var (_, groups) = await ConnectDispatchAsync(Staff("ambulances.dispatch", "ambulances.tracking.read"));
        Assert.Equal(new[] { AmbulanceDispatchHub.DispatchGroup, AmbulanceDispatchHub.TrackingGroup }, groups.Added.Select(g => g.Group).ToArray());
    }

    [Theory]
    [InlineData("ambulances.tracking.read")]                       // a provider administrator: GPS permission but no dispatch access
    [InlineData("ambulances.read", "ambulances.manage")]
    [InlineData("ambulances.driver.location", "ambulances.driver.status")]
    [InlineData("patients.read", "dashboard.read")]
    public async Task DispatchHub_UsersWithoutDispatchAccess_AreDisconnected_AndJoinNoGroup(params string[] permissions)
    {
        var (context, groups) = await ConnectDispatchAsync(Staff(permissions));
        Assert.True(context.Aborted);
        Assert.Empty(groups.Added);
    }

    [Fact]
    public async Task DispatchHub_AnAnonymousConnection_IsDisconnected()
    {
        var (context, groups) = await ConnectDispatchAsync(new ClaimsPrincipal(new ClaimsIdentity()));
        Assert.True(context.Aborted);
        Assert.Empty(groups.Added);

        var (nullUserContext, nullGroups) = await ConnectDispatchAsync(null);
        Assert.True(nullUserContext.Aborted);
        Assert.Empty(nullGroups.Added);
    }

    [Fact]
    public void Hubs_RequireTheCorrectAuthentication()
    {
        Assert.NotEmpty(typeof(AmbulanceDispatchHub).GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true));
        Assert.NotEmpty(typeof(AmbulanceTrackingHub).GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AllowAnonymousAttribute), true));
        Assert.Equal("/hubs/ambulance-tracking", AmbulanceTrackingHub.Path);
        Assert.Equal("/hubs/ambulance-dispatch", AmbulanceDispatchHub.Path);
        Assert.NotEqual(AmbulanceTrackingHub.Path, AmbulanceDispatchHub.Path);
    }

    // ===================================================================== broadcasting end to end
    private static (SignalRAmbulanceBroadcaster Broadcaster, List<Sent> TrackingLog, List<Sent> DispatchLog) RealBroadcaster()
    {
        var trackingLog = new List<Sent>();
        var dispatchLog = new List<Sent>();
        var broadcaster = new SignalRAmbulanceBroadcaster(
            new RecordingHubContext<AmbulanceTrackingHub>(trackingLog),
            new RecordingHubContext<AmbulanceDispatchHub>(dispatchLog),
            NullLogger<SignalRAmbulanceBroadcaster>.Instance);
        return (broadcaster, trackingLog, dispatchLog);
    }

    [Fact]
    public async Task Broadcast_Booking_NotifiesTheDispatchGroupOnly()
    {
        var (broadcaster, trackingLog, dispatchLog) = RealBroadcaster();
        await using var world = await AmbulanceWorld.CreateAsync(broadcaster);

        var booking = await world.BookAsync();

        var sent = Assert.Single(dispatchLog);
        Assert.Equal($"group:{AmbulanceDispatchHub.DispatchGroup}", sent.Target);
        Assert.Equal(AmbulanceClientMethods.RequestCreated, sent.Method);
        Assert.Equal(booking.Number, ((DispatchRequestDto)sent.Args[0]!).RequestNumber);
        Assert.Empty(trackingLog);                                  // nobody on the public side was messaged
    }

    [Fact]
    public async Task Broadcast_Assignment_ReachesDispatch_AndOnlyTheBookersTrackingGroup()
    {
        var (broadcaster, trackingLog, dispatchLog) = RealBroadcaster();
        await using var world = await AmbulanceWorld.CreateAsync(broadcaster);
        var mine = await world.BookAsync();
        var other = await world.BookAsync(9.9, 77.9, "Somewhere else");
        var (ambulanceId, _) = await world.ReadyHospitalAmbulanceAsync("BC 001", "bc@hospital.test");
        trackingLog.Clear(); dispatchLog.Clear();

        await world.Dispatch.AssignAsync(mine.Id, ambulanceId, world.Staff, AmbulanceWorld.FullView, Ct);

        Assert.Contains(dispatchLog, s => s.Method == AmbulanceClientMethods.RequestUpdated && s.Target == $"group:{AmbulanceDispatchHub.DispatchGroup}");
        Assert.Contains(dispatchLog, s => s.Method == AmbulanceClientMethods.AssignmentUpdated);
        Assert.Contains(dispatchLog, s => s.Method == AmbulanceClientMethods.AmbulanceAvailability);

        // the public side gets ONE message, to the group of the request that changed
        var publicMessage = Assert.Single(trackingLog);
        Assert.Equal($"group:{AmbulanceTrackingHub.GroupFor(mine.Id)}", publicMessage.Target);
        Assert.Equal(AmbulanceClientMethods.TrackingUpdated, publicMessage.Method);
        Assert.DoesNotContain(trackingLog, s => s.Target == $"group:{AmbulanceTrackingHub.GroupFor(other.Id)}");
        Assert.DoesNotContain(trackingLog.Concat(dispatchLog), s => s.Target is "ALL" or "ALL-EXCEPT" or "CLIENTS" or "GROUPS" or "USERS");
    }

    [Fact]
    public async Task Broadcast_Location_GoesToTheGpsGroupAndTheOneRequestGroup_WithNoDriverDataOnThePublicChannel()
    {
        var (broadcaster, trackingLog, dispatchLog) = RealBroadcaster();
        await using var world = await AmbulanceWorld.CreateAsync(broadcaster);
        var mine = await world.BookAsync();
        var other = await world.BookAsync(9.9, 77.9, "Somewhere else");
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("BC 002", "bc2@hospital.test");
        await world.AssignAndDriveAsync(mine.Id, ambulanceId, driverId, "start");
        trackingLog.Clear(); dispatchLog.Clear();

        await world.Tracking.UpdateLocationAsync(driverId, new DriverLocationRequest { Latitude = 9.44, Longitude = 77.54, SpeedKmh = 40, AccuracyMeters = 8 }, Ct);

        var toStaff = Assert.Single(dispatchLog);
        Assert.Equal($"group:{AmbulanceDispatchHub.TrackingGroup}", toStaff.Target);                      // GPS never goes to the general dispatch group
        Assert.Equal(AmbulanceClientMethods.AmbulanceLocation, toStaff.Method);
        Assert.Equal("BC 002", ((AmbulanceLocationEventDto)toStaff.Args[0]!).VehicleNumber);

        var toPublic = Assert.Single(trackingLog);
        Assert.Equal($"group:{AmbulanceTrackingHub.GroupFor(mine.Id)}", toPublic.Target);
        Assert.Equal(AmbulanceClientMethods.LocationUpdated, toPublic.Method);
        var update = (PublicLocationUpdateDto)toPublic.Args[0]!;
        Assert.Equal(9.44, update.Location.Latitude);
        Assert.NotNull(update.EtaMinutes);
        Assert.NotEqual(AmbulanceTrackingHub.GroupFor(mine.Id), AmbulanceTrackingHub.GroupFor(other.Id));

        var json = JsonSerializer.Serialize(update).ToLowerInvariant();
        foreach (var forbidden in new[] { "driver", "phone", "vehicle", "requester", "patient" })
            Assert.DoesNotContain(forbidden, json);
    }

    [Fact]
    public async Task Broadcast_Arrival_IsSentToTheRequestsTrackingGroup()
    {
        var (broadcaster, trackingLog, _) = RealBroadcaster();
        await using var world = await AmbulanceWorld.CreateAsync(broadcaster);
        var booking = await world.BookAsync();
        var (ambulanceId, driverId) = await world.ReadyHospitalAmbulanceAsync("BC 003", "bc3@hospital.test");
        await world.AssignAndDriveAsync(booking.Id, ambulanceId, driverId, "start");
        trackingLog.Clear();

        await world.Tracking.ArrivedAsync(driverId, AmbulanceWorld.ActorOf(driverId), Ct);

        Assert.Contains(trackingLog, s => s.Method == AmbulanceClientMethods.AmbulanceArrived && s.Target == $"group:{AmbulanceTrackingHub.GroupFor(booking.Id)}");
        Assert.Contains(trackingLog, s => s.Method == AmbulanceClientMethods.TrackingUpdated &&
            ((PublicTrackingDto)s.Args[0]!).Status == HospitalManagement.Api.Models.Enums.AmbulanceRequestStatus.Arrived);
    }

    [Fact]
    public async Task Broadcast_AFailingHubNeverBreaksTheRequest()
    {
        var failing = new SignalRAmbulanceBroadcaster(new ThrowingHubContext<AmbulanceTrackingHub>(), new ThrowingHubContext<AmbulanceDispatchHub>(), NullLogger<SignalRAmbulanceBroadcaster>.Instance);
        await using var world = await AmbulanceWorld.CreateAsync(failing);

        var booking = await world.BookAsync();          // would throw if delivery errors escaped
        Assert.Equal(1, await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.CountAsync(world.Db.AmbulanceRequests));
        Assert.NotNull(booking.Token);
    }

    private sealed class ThrowingHubContext<THub> : IHubContext<THub> where THub : Hub
    {
        public IHubClients Clients { get; } = new ThrowingClients();
        public IGroupManager Groups { get; } = new FakeGroups();
    }

    private sealed class ThrowingClients : IHubClients
    {
        private static IClientProxy Boom() => new Boomer();
        public IClientProxy All => Boom();
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => Boom();
        public IClientProxy Client(string connectionId) => Boom();
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => Boom();
        public IClientProxy Group(string groupName) => Boom();
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => Boom();
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => Boom();
        public IClientProxy User(string userId) => Boom();
        public IClientProxy Users(IReadOnlyList<string> userIds) => Boom();
        private sealed class Boomer : IClientProxy
        {
            public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) => throw new InvalidOperationException("hub is down");
        }
    }
}

using System.Reflection;
using System.Security.Claims;
using HospitalManagement.Api.Authorization;
using HospitalManagement.Api.Controllers;
using HospitalManagement.Api.Hubs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>Authentication / authorization wiring for the notification endpoints, the hub and the two new business endpoints.</summary>
public class NotificationSecurityTests
{
    private static string? PermissionOf(MemberInfo member) =>
        member.GetCustomAttributes<AuthorizeAttribute>().Select(a => a.Policy).FirstOrDefault(p => p is not null && p.StartsWith("Permission:"))?[11..];

    [Fact]
    public void EveryNotificationEndpoint_RequiresAnAuthenticatedUser_AndTheDashboardPermission()
    {
        var controller = typeof(NotificationsController);
        Assert.Contains(controller.GetCustomAttributes<AuthorizeAttribute>(), _ => true);
        Assert.Empty(controller.GetCustomAttributes<AllowAnonymousAttribute>());

        var actions = controller.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Where(m => m.GetCustomAttributes<HttpMethodAttribute>().Any()).ToList();
        Assert.True(actions.Count >= 4);                                           // list, read, read-all, unread-count
        foreach (var action in actions)
        {
            Assert.Empty(action.GetCustomAttributes<AllowAnonymousAttribute>());
            Assert.Equal("dashboard.read", PermissionOf(action));
        }
    }

    [Fact]
    public void TheHub_RequiresAuthenticationAndThePermission_AndExposesNoClientCallableMethods()
    {
        Assert.Equal("dashboard.read", PermissionOf(typeof(NotificationHub)));
        Assert.Empty(typeof(NotificationHub).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly));
    }

    [Fact]
    public void TheUserIdProvider_UsesTheTokenSubject()
    {
        var provider = new SubjectUserIdProvider();
        var id = Guid.NewGuid().ToString();
        var identity = new ClaimsIdentity([new Claim("sub", id), new Claim("email", "x@y.z")], "test");
        var connection = new Microsoft.AspNetCore.Connections.DefaultConnectionContext(Guid.NewGuid().ToString()) { User = new ClaimsPrincipal(identity) };
        var context = new Microsoft.AspNetCore.SignalR.HubConnectionContext(connection, new Microsoft.AspNetCore.SignalR.HubConnectionContextOptions(), Microsoft.Extensions.Logging.Abstractions.NullLoggerFactory.Instance);
        Assert.Equal(id, provider.GetUserId(context));
    }

    // ---- permission matrix for the endpoints that raise notifications, across all nine roles ----

    private static async Task<bool> IsAuthorizedAsync(IAuthorizationService authorization, IReadOnlyCollection<string> permissions, string permission)
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity(permissions.Select(p => new Claim(PermissionAuthorizationHandler.ClaimType, p)), "test"));
        var policy = await new PermissionPolicyProvider(Microsoft.Extensions.Options.Options.Create(new AuthorizationOptions())).GetPolicyAsync($"Permission:{permission}");
        return (await authorization.AuthorizeAsync(principal, null, policy!)).Succeeded;
    }

    private static IAuthorizationService BuildAuthorization()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        services.AddSingleton<IAuthorizationHandler, PermissionAuthorizationHandler>();
        return services.BuildServiceProvider().GetRequiredService<IAuthorizationService>();
    }

    private static async Task<Dictionary<string, HashSet<string>>> GrantsByRoleAsync(World w) =>
        (await w.Db.Roles.Include(r => r.RolePermissions).ThenInclude(rp => rp.Permission).ToListAsync())
        .ToDictionary(r => r.Name, r => r.RolePermissions.Select(rp => rp.Permission.Code).ToHashSet());

    [Fact]
    public async Task AllNineBusinessRoles_CanUseNotifications_AmbulanceOnlyRolesCannot_AndOnlyTheRightOnesCanRaiseThem()
    {
        await using var w = await World.CreateAsync();
        var grants = await GrantsByRoleAsync(w);
        var authorization = BuildAuthorization();

        // The ambulance module added two roles that exist only for the ambulance workflow. They are deliberately
        // NOT given dashboard.read, which guards both the notification REST endpoints and the notification hub.
        string[] ambulanceOnlyRoles = ["Ambulance Driver", "Ambulance Provider Admin"];

        Assert.Equal(11, grants.Count);
        Assert.All(ambulanceOnlyRoles, role => Assert.True(grants.ContainsKey(role), $"{role} must be seeded"));

        foreach (var (role, permissions) in grants.Where(g => !ambulanceOnlyRoles.Contains(g.Key)))
            Assert.True(await IsAuthorizedAsync(authorization, permissions.ToList(), "dashboard.read"), $"{role} must be able to read its own notifications");
        Assert.Equal(9, grants.Count(g => !ambulanceOnlyRoles.Contains(g.Key)));

        // The two ambulance-only roles must not reach notifications (REST or hub), the dashboard, or any raise permission.
        foreach (var role in ambulanceOnlyRoles)
        {
            var permissions = grants[role].ToList();
            Assert.False(await IsAuthorizedAsync(authorization, permissions, "dashboard.read"), $"{role} must not read notifications");
            Assert.False(await IsAuthorizedAsync(authorization, permissions, "appointments.manage"), $"{role} must not cancel appointments");
            Assert.False(await IsAuthorizedAsync(authorization, permissions, "laboratory.manage"), $"{role} must not record lab results");
        }

        // POST /api/appointments/{id}/cancel  => appointments.manage
        var cancellers = new List<string>();
        // POST /api/laboratory/{id}/result    => laboratory.manage
        var resultRecorders = new List<string>();
        foreach (var (role, permissions) in grants)
        {
            if (await IsAuthorizedAsync(authorization, permissions.ToList(), "appointments.manage")) cancellers.Add(role);
            if (await IsAuthorizedAsync(authorization, permissions.ToList(), "laboratory.manage")) resultRecorders.Add(role);
        }

        Assert.Equal(new[] { "Doctor", "Hospital Admin", "Receptionist", "Super Admin" }, cancellers.OrderBy(r => r).ToArray());
        Assert.Equal(new[] { "Hospital Admin", "Lab Technician", "Super Admin" }, resultRecorders.OrderBy(r => r).ToArray());
        Assert.DoesNotContain("Patient", cancellers);
        Assert.DoesNotContain("Patient", resultRecorders);
    }

    [Fact]
    public async Task ARoleWithoutDashboardRead_IsDenied()
    {
        await using var w = await World.CreateAsync();
        Assert.False(await IsAuthorizedAsync(BuildAuthorization(), ["patients.read"], "dashboard.read"));
        Assert.False(await IsAuthorizedAsync(BuildAuthorization(), [], "dashboard.read"));
    }

    [Fact]
    public void TheNewBusinessEndpoints_AreGuardedByTheirManagePermissions()
    {
        Assert.Equal("appointments.manage", PermissionOf(typeof(AppointmentsController).GetMethod(nameof(AppointmentsController.Cancel))!));
        Assert.Equal("laboratory.manage", PermissionOf(typeof(LaboratoryController).GetMethod(nameof(LaboratoryController.RecordResult))!));
    }
}

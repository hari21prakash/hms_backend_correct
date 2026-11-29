using HospitalManagement.Api.Data;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

public class RbacSeederTests
{
    [Fact]
    public async Task SeedAsync_CreatesReportsPermission_AndAssignsItToAccountant()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);
        await RbacSeeder.SeedAsync(dbContext);

        var reportsPermission = await dbContext.Permissions.SingleAsync(permission => permission.Code == "reports.read");
        var accountantRole = await dbContext.Roles.SingleAsync(role => role.Name == "Accountant");
        var hasPermission = await dbContext.RolePermissions.AnyAsync(rolePermission =>
            rolePermission.RoleId == accountantRole.Id && rolePermission.PermissionId == reportsPermission.Id);

        Assert.True(hasPermission);
    }

    [Fact]
    public async Task SeedAsync_IsIdempotent_ForRolesAndPermissions()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);

        await RbacSeeder.SeedAsync(dbContext);
        await RbacSeeder.SeedAsync(dbContext);

        // 9 original roles + "Ambulance Driver" and "Ambulance Provider Admin" (ambulance module).
        Assert.Equal(11, await dbContext.Roles.CountAsync());
        Assert.True(await dbContext.Permissions.AnyAsync(permission => permission.Code == "reports.read"));
    }

    [Fact]
    public async Task SeedAsync_OnExistingDatabase_GrantsNewPermissionToDefaultRoles_WithoutOverwritingCustomGrants()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);
        await RbacSeeder.SeedAsync(dbContext);

        // Simulate a database created before pharmacy.dispense existed...
        var dispense = await dbContext.Permissions.SingleAsync(permission => permission.Code == "pharmacy.dispense");
        dbContext.RolePermissions.RemoveRange(dbContext.RolePermissions.Where(link => link.PermissionId == dispense.Id));
        dbContext.Permissions.Remove(dispense);

        // ...where an administrator had customised a role (Accountant lost reports.read).
        var reports = await dbContext.Permissions.SingleAsync(permission => permission.Code == "reports.read");
        var accountant = await dbContext.Roles.SingleAsync(role => role.Name == "Accountant");
        dbContext.RolePermissions.RemoveRange(
            dbContext.RolePermissions.Where(link => link.RoleId == accountant.Id && link.PermissionId == reports.Id));
        await dbContext.SaveChangesAsync();

        await RbacSeeder.SeedAsync(dbContext);

        var pharmacist = await dbContext.Roles.SingleAsync(role => role.Name == "Pharmacist");
        var doctor = await dbContext.Roles.SingleAsync(role => role.Name == "Doctor");
        var newDispense = await dbContext.Permissions.SingleAsync(permission => permission.Code == "pharmacy.dispense");

        Assert.True(await dbContext.RolePermissions.AnyAsync(link => link.RoleId == pharmacist.Id && link.PermissionId == newDispense.Id));
        Assert.False(await dbContext.RolePermissions.AnyAsync(link => link.RoleId == doctor.Id && link.PermissionId == newDispense.Id));
        Assert.False(await dbContext.RolePermissions.AnyAsync(link => link.RoleId == accountant.Id && link.PermissionId == reports.Id));
    }

    [Fact]
    public async Task SeedAsync_RestoresRequiredSuperAdminPermissions_ButNothingElse()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);
        await RbacSeeder.SeedAsync(dbContext);

        var superAdmin = await dbContext.Roles.SingleAsync(role => role.Name == "Super Admin");
        var rolesManage = await dbContext.Permissions.SingleAsync(permission => permission.Code == "roles.manage");
        var audit = await dbContext.Permissions.SingleAsync(permission => permission.Code == "audit.read");
        dbContext.RolePermissions.RemoveRange(dbContext.RolePermissions.Where(link =>
            link.RoleId == superAdmin.Id && (link.PermissionId == rolesManage.Id || link.PermissionId == audit.Id)));
        await dbContext.SaveChangesAsync();

        await RbacSeeder.SeedAsync(dbContext);

        Assert.True(await dbContext.RolePermissions.AnyAsync(link => link.RoleId == superAdmin.Id && link.PermissionId == rolesManage.Id));
        Assert.False(await dbContext.RolePermissions.AnyAsync(link => link.RoleId == superAdmin.Id && link.PermissionId == audit.Id));
    }
}

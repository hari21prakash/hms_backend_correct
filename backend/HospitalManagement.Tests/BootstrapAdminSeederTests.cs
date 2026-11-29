using HospitalManagement.Api.Data;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace HospitalManagement.Tests;

public class BootstrapAdminSeederTests
{
    [Fact]
    public async Task SeedAsync_CreatesConfiguredSuperAdmin_UserAndRole()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);
        await RbacSeeder.SeedAsync(dbContext);

        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["BootstrapAdmin:Email"] = "admin@hms.local",
                ["BootstrapAdmin:Password"] = "AdminPassword123!",
                ["BootstrapAdmin:FirstName"] = "System",
                ["BootstrapAdmin:LastName"] = "Administrator"
            })
            .Build();

        await BootstrapAdminSeeder.SeedAsync(configuration, dbContext);

        var savedUser = await dbContext.Users.SingleAsync(user => user.Email == "admin@hms.local");
        var savedRole = await dbContext.Roles.SingleAsync(role => role.Id == savedUser.RoleId);

        Assert.Equal("Super Admin", savedRole.Name);
        Assert.True(savedUser.IsActive);
        Assert.True(BCrypt.Net.BCrypt.Verify("AdminPassword123!", savedUser.PasswordHash));
    }

    [Fact]
    public async Task SeedAsync_IsIdempotent_WhenAdminAlreadyExists()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);
        await RbacSeeder.SeedAsync(dbContext);

        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["BootstrapAdmin:Email"] = "admin@hms.local",
                ["BootstrapAdmin:Password"] = "AdminPassword123!",
                ["BootstrapAdmin:FirstName"] = "System",
                ["BootstrapAdmin:LastName"] = "Administrator"
            })
            .Build();

        await BootstrapAdminSeeder.SeedAsync(configuration, dbContext);
        await BootstrapAdminSeeder.SeedAsync(configuration, dbContext);

        Assert.Equal(1, await dbContext.Users.CountAsync(user => user.Email == "admin@hms.local"));
    }
}

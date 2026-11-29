using HospitalManagement.Api.Authentication;
using HospitalManagement.Api.Data;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HospitalManagement.Tests;

internal static class TestSupport
{
    /// <summary>Options for a fresh in-memory store that already holds the seeded roles. Any number of contexts can share it.</summary>
    public static async Task<DbContextOptions<AppDbContext>> CreateSeededOptionsAsync()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var seeding = new AppDbContext(options);
        await RbacSeeder.SeedAsync(seeding);
        return options;
    }

    public static async Task<AppDbContext> CreateSeededContextAsync() => new(await CreateSeededOptionsAsync());

    public static AuthService CreateAuthService(AppDbContext dbContext) =>
        new(dbContext, Options.Create(new JwtOptions
        {
            Key = "this-is-a-test-secret-key-with-enough-length",
            Issuer = "HospitalManagementTests",
            Audience = "HospitalManagementTests"
        }));
}

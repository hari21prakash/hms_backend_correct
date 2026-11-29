using HospitalManagement.Api.Data;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

public class StaffAccountServiceTests
{
    [Fact]
    public async Task CreateAsync_HospitalAdminCanCreateStaffButNotAdminRoles()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);
        await RbacSeeder.SeedAsync(dbContext);
        var service = new StaffAccountService(dbContext);

        var account = await service.CreateAsync(new CreateStaffAccountRequest
        {
            FirstName = "Sam",
            LastName = "Lee",
            Email = "sam.lee@hospital.test",
            Password = "validPassword123",
            ConfirmPassword = "validPassword123",
            Role = "Doctor"
        }, "Hospital Admin", CancellationToken.None);

        Assert.Equal("Doctor", account.Role);

        var exception = await Assert.ThrowsAsync<ForbiddenException>(() => service.CreateAsync(new CreateStaffAccountRequest
        {
            FirstName = "Taylor",
            LastName = "Jones",
            Email = "taylor.jones@hospital.test",
            Password = "validPassword123",
            ConfirmPassword = "validPassword123",
            Role = "Super Admin"
        }, "Hospital Admin", CancellationToken.None));

        Assert.Equal("You cannot create an account with the selected role.", exception.Message);
    }

    [Fact]
    public async Task GetAssignableRolesAsync_OnlySuperAdminCanAssignAdminRoles()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var dbContext = new AppDbContext(options);
        await RbacSeeder.SeedAsync(dbContext);
        var service = new StaffAccountService(dbContext);

        var hospitalAdminRoles = await service.GetAssignableRolesAsync("Hospital Admin", CancellationToken.None);
        var superAdminRoles = await service.GetAssignableRolesAsync("Super Admin", CancellationToken.None);

        Assert.DoesNotContain(hospitalAdminRoles, role => role.Name is "Hospital Admin" or "Super Admin");
        Assert.Contains(superAdminRoles, role => role.Name == "Hospital Admin");
        Assert.Contains(superAdminRoles, role => role.Name == "Super Admin");
    }
}
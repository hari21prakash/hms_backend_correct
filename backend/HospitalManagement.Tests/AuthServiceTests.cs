using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Models.Enums;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

public class AuthServiceTests
{
    private static RegisterRequest NewRequest(string email = "alice@hospital.test") => new()
    {
        FirstName = "Alice",
        LastName = "Johnson",
        Email = email,
        PhoneNumber = "555-1234",
        Password = "validPassword123",
        ConfirmPassword = "validPassword123"
    };

    [Fact]
    public async Task RegisterAsync_AssignsPatientRole()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var authService = TestSupport.CreateAuthService(dbContext);

        var session = await authService.RegisterAsync(NewRequest(), "127.0.0.1", CancellationToken.None);

        var savedUser = await dbContext.Users.Include(user => user.Role).SingleAsync(user => user.Email == "alice@hospital.test");
        Assert.Equal("Patient", savedUser.Role.Name);
        Assert.Equal("Patient", session.Response.User.Role);
    }

    [Fact]
    public async Task RegisterAsync_CreatesUserAndLinkedPatientWithMatchingDetails()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var authService = TestSupport.CreateAuthService(dbContext);

        var session = await authService.RegisterAsync(NewRequest(), "127.0.0.1", CancellationToken.None);

        var user = await dbContext.Users.SingleAsync();
        var patient = await dbContext.Patients.SingleAsync();

        Assert.Equal(user.Id, patient.UserId);
        Assert.Equal(user.FirstName, patient.FirstName);
        Assert.Equal(user.LastName, patient.LastName);
        Assert.Equal(user.Email, patient.Email);
        Assert.Equal(user.PhoneNumber, patient.Phone);
        Assert.StartsWith("PAT-", patient.PatientNumber);
        Assert.Equal(PatientStatus.Active, patient.Status);
        Assert.Null(patient.DateOfBirth);
        Assert.Equal(Gender.Unknown, patient.Gender);

        // The session tells the client which patient record belongs to the account (derived server-side).
        Assert.Equal(patient.Id, session.Response.User.PatientId);
    }

    [Fact]
    public async Task RegisterAsync_RejectsDuplicateEmailWithoutCreatingExtraRows()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var authService = TestSupport.CreateAuthService(dbContext);
        await authService.RegisterAsync(NewRequest(), "127.0.0.1", CancellationToken.None);

        await Assert.ThrowsAsync<ConflictException>(() =>
            authService.RegisterAsync(NewRequest("ALICE@hospital.test"), "127.0.0.1", CancellationToken.None));

        Assert.Equal(1, await dbContext.Users.CountAsync());
        Assert.Equal(1, await dbContext.Patients.CountAsync());
    }

    [Fact]
    public async Task LoginPatientAsync_WorksAfterRegistrationAndReturnsPatientId()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var authService = TestSupport.CreateAuthService(dbContext);
        await authService.RegisterAsync(NewRequest(), "127.0.0.1", CancellationToken.None);

        var session = await authService.LoginPatientAsync(
            new LoginRequest { Email = "alice@hospital.test", Password = "validPassword123" },
            "127.0.0.1", CancellationToken.None);

        var patient = await dbContext.Patients.SingleAsync();
        Assert.Equal("Patient", session.Response.User.Role);
        Assert.Equal(patient.Id, session.Response.User.PatientId);
    }

    [Fact]
    public async Task LoginPatientAsync_RejectsWrongPassword()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var authService = TestSupport.CreateAuthService(dbContext);
        await authService.RegisterAsync(NewRequest(), "127.0.0.1", CancellationToken.None);

        await Assert.ThrowsAsync<UnauthorizedAppException>(() => authService.LoginPatientAsync(
            new LoginRequest { Email = "alice@hospital.test", Password = "wrongPassword123" },
            "127.0.0.1", CancellationToken.None));
    }

    [Fact]
    public async Task LoginPatientAsync_RejectsInactiveUser()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var authService = TestSupport.CreateAuthService(dbContext);
        await authService.RegisterAsync(NewRequest(), "127.0.0.1", CancellationToken.None);
        var user = await dbContext.Users.SingleAsync();
        user.IsActive = false;
        await dbContext.SaveChangesAsync();

        await Assert.ThrowsAsync<UnauthorizedAppException>(() => authService.LoginPatientAsync(
            new LoginRequest { Email = "alice@hospital.test", Password = "validPassword123" },
            "127.0.0.1", CancellationToken.None));
    }
}

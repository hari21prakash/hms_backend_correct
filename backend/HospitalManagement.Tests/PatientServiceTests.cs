using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace HospitalManagement.Tests;

public class PatientServiceTests
{
    private static CreatePatientRequest NewRequest(string? email = "walkin@example.com") => new()
    {
        FirstName = "Walk",
        LastName = "In",
        DateOfBirth = new DateOnly(1990, 1, 2),
        Gender = Gender.Female,
        Phone = "555-0100",
        Email = email ?? string.Empty,
        Address = "1 Main St",
        City = "Boston",
        State = "MA",
        EmergencyContactName = "Pat In",
        EmergencyContactPhone = "555-0101"
    };

    [Fact]
    public async Task CreateAsync_StoresPatientWithoutCreatingAUserAccount()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);

        var dto = await service.CreateAsync(NewRequest(), CancellationToken.None);

        var patient = await dbContext.Patients.SingleAsync();
        Assert.Equal(dto.Id, patient.Id);
        Assert.Null(patient.UserId);            // medical record only: no portal login by design
        Assert.Equal(0, await dbContext.Users.CountAsync());
        Assert.Equal("walkin@example.com", patient.Email);
        Assert.StartsWith("PAT-", patient.PatientNumber);
    }

    [Fact]
    public async Task CreateAsync_RejectsSameNameDobAndPhone()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);
        await service.CreateAsync(NewRequest(), CancellationToken.None);

        await Assert.ThrowsAsync<ConflictException>(() => service.CreateAsync(NewRequest(email: null), CancellationToken.None));
        Assert.Equal(1, await dbContext.Patients.CountAsync());
    }

    [Fact]
    public async Task CreateAsync_RejectsEmailOfExistingPortalAccount_WithoutCreatingDuplicates()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var auth = TestSupport.CreateAuthService(dbContext);
        await auth.RegisterAsync(new RegisterRequest
        {
            FirstName = "Portal", LastName = "User", Email = "portal@example.com",
            Password = "validPassword123", ConfirmPassword = "validPassword123"
        }, null, CancellationToken.None);

        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);
        var request = NewRequest("Portal@Example.com");
        request.FirstName = "Someone";

        await Assert.ThrowsAsync<ConflictException>(() => service.CreateAsync(request, CancellationToken.None));
        Assert.Equal(1, await dbContext.Users.CountAsync());
        Assert.Equal(1, await dbContext.Patients.CountAsync());
    }

    [Fact]
    public async Task CreateAsync_RejectsFutureDateOfBirth()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);
        var request = NewRequest();
        request.DateOfBirth = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(2));

        await Assert.ThrowsAsync<RequestValidationException>(() => service.CreateAsync(request, CancellationToken.None));
    }

    [Fact]
    public async Task GetByUserIdAsync_ReturnsOnlyTheCallersOwnRecord()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var auth = TestSupport.CreateAuthService(dbContext);
        var alice = await auth.RegisterAsync(new RegisterRequest
        {
            FirstName = "Alice", LastName = "A", Email = "alice@example.com",
            Password = "validPassword123", ConfirmPassword = "validPassword123"
        }, null, CancellationToken.None);
        var bob = await auth.RegisterAsync(new RegisterRequest
        {
            FirstName = "Bob", LastName = "B", Email = "bob@example.com",
            Password = "validPassword123", ConfirmPassword = "validPassword123"
        }, null, CancellationToken.None);

        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);
        var mine = await service.GetByUserIdAsync(alice.Response.User.Id, CancellationToken.None);

        Assert.NotNull(mine);
        Assert.Equal(alice.Response.User.PatientId, mine!.Id);
        Assert.NotEqual(bob.Response.User.PatientId, mine.Id);
        Assert.Null(await service.GetByUserIdAsync(Guid.NewGuid(), CancellationToken.None));
    }

    private static async Task<(Api.Models.Patient Patient, Guid UserId)> RegisterPortalPatientAsync(
        Api.Data.AppDbContext dbContext, string email = "portal@example.com", DateOnly? dob = null, Gender? gender = null)
    {
        var auth = TestSupport.CreateAuthService(dbContext);
        var session = await auth.RegisterAsync(new RegisterRequest
        {
            FirstName = "Portal", LastName = "User", Email = email, PhoneNumber = "555-0123",
            DateOfBirth = dob, Gender = gender,
            Password = "validPassword123", ConfirmPassword = "validPassword123"
        }, null, CancellationToken.None);
        var patient = await dbContext.Patients.SingleAsync(candidate => candidate.UserId == session.Response.User.Id);
        return (patient, session.Response.User.Id);
    }

    [Fact]
    public async Task RegisterAsync_StoresDateOfBirthAndGenderOnThePatientRecord()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();

        var (patient, _) = await RegisterPortalPatientAsync(dbContext, dob: new DateOnly(1995, 5, 6), gender: Gender.Female);

        Assert.Equal(new DateOnly(1995, 5, 6), patient.DateOfBirth);
        Assert.Equal(Gender.Female, patient.Gender);
        Assert.Equal("555-0123", patient.Phone);
    }

    [Fact]
    public async Task GetOrCreateForUserAsync_CreatesTheMissingRecordForAnOrphanedPatientAccount()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var (patient, userId) = await RegisterPortalPatientAsync(dbContext);
        dbContext.Patients.Remove(patient);   // simulate an account created before records were auto-created
        await dbContext.SaveChangesAsync();
        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);

        var mine = await service.GetOrCreateForUserAsync(userId, CancellationToken.None);

        Assert.NotNull(mine);
        Assert.Equal("Portal", mine!.FirstName);
        Assert.Equal("portal@example.com", mine.Email);
        Assert.Equal(1, await dbContext.Patients.CountAsync());
        // Idempotent: a second call returns the same record instead of creating another one.
        var again = await service.GetOrCreateForUserAsync(userId, CancellationToken.None);
        Assert.Equal(mine.Id, again!.Id);
        Assert.Equal(1, await dbContext.Patients.CountAsync());
    }

    [Fact]
    public async Task GetOrCreateForUserAsync_ReturnsNullForNonPatientAccounts()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var (patient, userId) = await RegisterPortalPatientAsync(dbContext);
        var doctorRole = await dbContext.Roles.SingleAsync(role => role.Name == "Doctor");
        var user = await dbContext.Users.SingleAsync(candidate => candidate.Id == userId);
        user.RoleId = doctorRole.Id;
        dbContext.Patients.Remove(patient);
        await dbContext.SaveChangesAsync();
        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);

        Assert.Null(await service.GetOrCreateForUserAsync(userId, CancellationToken.None));
        Assert.Equal(0, await dbContext.Patients.CountAsync());
    }

    [Fact]
    public async Task UpdateMineAsync_SavesProfileDetailsAndSyncsTheLoginAccount()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var (_, userId) = await RegisterPortalPatientAsync(dbContext);
        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);

        var updated = await service.UpdateMineAsync(userId, new UpdatePatientProfileRequest
        {
            FirstName = " Portia ", LastName = "User", DateOfBirth = new DateOnly(1991, 2, 3),
            Gender = Gender.Female, BloodGroup = BloodGroup.OPositive, Phone = "555-0199",
            Address = "9 Elm St", City = "Madurai", State = "TN", PostalCode = "625001",
            EmergencyContactName = "Sam User", EmergencyContactPhone = "555-0198",
            InsuranceProvider = "Acme", InsuranceNumber = "A-1"
        }, CancellationToken.None);

        Assert.Equal("Portia", updated.FirstName);
        Assert.Equal(BloodGroup.OPositive, updated.BloodGroup);
        Assert.Equal("9 Elm St", updated.Address);
        Assert.Equal("Sam User", updated.EmergencyContactName);
        Assert.True(updated.HasPortalAccount);
        var user = await dbContext.Users.SingleAsync(candidate => candidate.Id == userId);
        Assert.Equal("Portia", user.FirstName);
        Assert.Equal("555-0199", user.PhoneNumber);
        Assert.Equal("portal@example.com", updated.Email);   // login identity is never changed by a profile edit
    }

    [Fact]
    public async Task UpdateMineAsync_RejectsFutureDateOfBirth()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var (_, userId) = await RegisterPortalPatientAsync(dbContext);
        var service = new PatientService(dbContext, NullLogger<PatientService>.Instance);

        await Assert.ThrowsAsync<RequestValidationException>(() => service.UpdateMineAsync(userId, new UpdatePatientProfileRequest
        {
            FirstName = "A", LastName = "B", DateOfBirth = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(3))
        }, CancellationToken.None));
    }
}

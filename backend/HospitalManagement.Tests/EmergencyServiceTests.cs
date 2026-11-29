using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using HospitalManagement.Api.Controllers;
using HospitalManagement.Api.Data;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Helpers;
using HospitalManagement.Api.Interfaces;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>
/// Emergency registration tests. They run on the in-memory provider, which has no sequences, unique indexes or
/// foreign keys: number generation therefore uses the non-relational fallback, and true concurrency (two requests
/// racing for one bed or one number) is protected by PostgreSQL constraints that these tests cannot exercise.
/// </summary>
public class EmergencyServiceTests
{
    private sealed class World : IAsyncDisposable
    {
        public required AppDbContext Db { get; init; }
        public required EmergencyService Service { get; init; }
        public required AuditActor Actor { get; init; }
        public required User Staff { get; init; }
        public ValueTask DisposeAsync() => Db.DisposeAsync();
    }

    private static async Task<World> CreateWorldAsync()
    {
        var db = await TestSupport.CreateSeededContextAsync();
        var role = await db.Roles.SingleAsync(item => item.Name == "Receptionist");
        var staff = new User
        {
            Id = Guid.NewGuid(),
            Email = "rita.reception@hospital.test",
            PasswordHash = "x",
            FirstName = "Rita",
            LastName = "Reception",
            RoleId = role.Id,
            IsActive = true,
        };
        db.Users.Add(staff);
        await db.SaveChangesAsync();

        return new World
        {
            Db = db,
            Service = new EmergencyService(db, NullLogger<EmergencyService>.Instance),
            Actor = new AuditActor(staff.Id, staff.Email, "Receptionist", "127.0.0.1"),
            Staff = staff,
        };
    }

    private static async Task<Bed> AddBedAsync(AppDbContext db, string number, WardType type = WardType.Emergency)
    {
        var ward = new Ward { Name = $"Ward {number}", Code = $"W{number}", Type = type, IsActive = true };
        var room = new Room { Ward = ward, RoomNumber = $"R-{number}", DailyRate = 150m, IsActive = true };
        var bed = new Bed { Room = room, BedNumber = number, Status = BedStatus.Available };
        db.Beds.Add(bed);
        await db.SaveChangesAsync();
        return bed;
    }

    private static async Task<Doctor> AddDoctorAsync(AppDbContext db, string email = "dr.dana@hospital.test")
    {
        await new StaffAccountService(db).CreateAsync(new CreateStaffAccountRequest
        {
            FirstName = "Dana",
            LastName = "Doctor",
            Email = email,
            Password = "validPassword123",
            ConfirmPassword = "validPassword123",
            Role = "Doctor",
        }, "Hospital Admin", CancellationToken.None);
        return await db.Doctors.Include(item => item.User).SingleAsync(item => item.User.Email == email);
    }

    private static RegisterEmergencyPatientRequest Unconscious() => new()
    {
        EmergencyType = EmergencyType.UnconsciousPatient,
        IdentificationStatus = IdentificationStatus.Unidentified,
    };

    // ---------------------------------------------------------------- 1. unidentified unconscious patient
    [Fact]
    public async Task Register_UnidentifiedUnconsciousPatient_CreatesEmergencyPatientAdmissionAndAudit()
    {
        await using var world = await CreateWorldAsync();

        var result = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);

        var patient = await world.Db.Patients.SingleAsync();
        Assert.Matches(@"^EM-\d{4}-\d{4,}$", result.PatientNumber);
        Assert.Equal(result.PatientNumber, patient.PatientNumber);
        Assert.Equal("Unknown", patient.FirstName);
        Assert.Equal("Patient", patient.LastName);
        Assert.True(patient.IsEmergencyRegistration);
        Assert.Equal(IdentificationStatus.Unidentified, patient.IdentificationStatus);
        Assert.Equal(EmergencyType.UnconsciousPatient, patient.EmergencyType);
        Assert.Equal(Gender.Unknown, patient.Gender);
        Assert.Equal(world.Staff.Id, patient.RegisteredByUserId);
        Assert.Equal(string.Empty, patient.Phone);        // none of the normal registration fields were required

        var admission = await world.Db.Admissions.SingleAsync();
        Assert.Equal(patient.Id, admission.PatientId);
        Assert.Equal(AdmissionStatus.Admitted, admission.Status);
        Assert.Null(admission.DoctorId);                  // waits for a doctor
        Assert.Equal(result.AdmissionId, admission.Id);

        var audit = await world.Db.AuditLogs.Where(item => item.Action == "EmergencyPatientRegistered").SingleAsync();
        Assert.Equal(world.Staff.Id, audit.UserId);
        Assert.Equal(world.Staff.Email, audit.UserEmail);
        Assert.Contains(result.PatientNumber, audit.Description);
    }

    // ---------------------------------------------------------------- 2. identified but incomplete
    [Fact]
    public async Task Register_IdentifiedButIncomplete_KeepsNameAgeAndGender()
    {
        await using var world = await CreateWorldAsync();

        var result = await world.Service.RegisterAsync(new RegisterEmergencyPatientRequest
        {
            PatientName = "Ravi Kumar",
            ApproximateAge = 45,
            Gender = Gender.Male,
            EmergencyType = EmergencyType.Accident,
            IdentificationStatus = IdentificationStatus.IdentifiedIncomplete,
            EmergencyNotes = "Road accident, head injury",
        }, world.Actor, CancellationToken.None);

        var patient = await world.Db.Patients.SingleAsync();
        Assert.Equal("Ravi", patient.FirstName);
        Assert.Equal("Kumar", patient.LastName);
        Assert.Equal(45, patient.ApproximateAge);
        Assert.Equal(Gender.Male, patient.Gender);
        Assert.Equal(IdentificationStatus.IdentifiedIncomplete, patient.IdentificationStatus);
        Assert.Equal("Road accident, head injury", patient.EmergencyNotes);
        Assert.Equal("Ravi Kumar", result.PatientName);
    }

    [Fact]
    public async Task Register_IdentifiedWithoutAName_IsRejected()
    {
        await using var world = await CreateWorldAsync();

        await Assert.ThrowsAsync<RequestValidationException>(() => world.Service.RegisterAsync(
            new RegisterEmergencyPatientRequest { IdentificationStatus = IdentificationStatus.IdentifiedIncomplete },
            world.Actor, CancellationToken.None));
        Assert.Equal(0, await world.Db.Patients.CountAsync());
    }

    [Fact]
    public async Task Register_RejectsInvalidInput_AndCreatesNothing()
    {
        await using var world = await CreateWorldAsync();

        await Assert.ThrowsAsync<RequestValidationException>(() => world.Service.RegisterAsync(
            new RegisterEmergencyPatientRequest { IdentificationStatus = IdentificationStatus.Identified },
            world.Actor, CancellationToken.None));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Service.RegisterAsync(
            new RegisterEmergencyPatientRequest { ApproximateAge = 200 }, world.Actor, CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() => world.Service.RegisterAsync(
            new RegisterEmergencyPatientRequest { DoctorId = Guid.NewGuid() }, world.Actor, CancellationToken.None));
        await Assert.ThrowsAsync<UnauthorizedAppException>(() => world.Service.RegisterAsync(
            Unconscious(), new AuditActor(null, null, null, null), CancellationToken.None));

        Assert.Equal(0, await world.Db.Patients.CountAsync());
        Assert.Equal(0, await world.Db.Admissions.CountAsync());
    }

    // ---------------------------------------------------------------- 3. unique ids
    [Fact]
    public async Task Register_ManyPatients_GetDistinctEmergencyIds()
    {
        await using var world = await CreateWorldAsync();

        var numbers = new List<string>();
        for (var i = 0; i < 8; i++)
            numbers.Add((await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None)).PatientNumber);

        Assert.Equal(8, numbers.Distinct().Count());
        Assert.All(numbers, number => Assert.Matches(@"^EM-\d{4}-\d{4,}$", number));
        Assert.Equal(8, await world.Db.Admissions.Select(item => item.AdmissionNumber).Distinct().CountAsync());
    }

    // ---------------------------------------------------------------- 4. no bed available
    [Fact]
    public async Task Register_WhenNoBedIsAvailable_StillCreatesThePatient_WithAWarning()
    {
        await using var world = await CreateWorldAsync();

        var result = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);

        Assert.False(result.BedAssigned);
        Assert.Null(result.BedLabel);
        Assert.Contains(result.Warnings, warning => warning.Contains("No beds are currently available"));
        Assert.Equal(1, await world.Db.Patients.CountAsync());
        Assert.Equal(0, await world.Db.BedAssignments.CountAsync());
    }

    // ---------------------------------------------------------------- 5. assign an available bed
    [Fact]
    public async Task Register_WithAnAvailableBed_OccupiesIt_AndNeverAssignsAnOccupiedBed()
    {
        await using var world = await CreateWorldAsync();
        var bed = await AddBedAsync(world.Db, "E-1");
        var doctor = await AddDoctorAsync(world.Db);

        var first = await world.Service.RegisterAsync(new RegisterEmergencyPatientRequest
        {
            EmergencyType = EmergencyType.CardiacEmergency,
            BedId = bed.Id,
            DoctorId = doctor.Id,
        }, world.Actor, CancellationToken.None);

        Assert.True(first.BedAssigned);
        Assert.Equal(BedStatus.Occupied, (await world.Db.Beds.SingleAsync(item => item.Id == bed.Id)).Status);
        Assert.Equal(doctor.Id, (await world.Db.Admissions.SingleAsync(item => item.Id == first.AdmissionId)).DoctorId);
        Assert.Contains(await world.Db.AuditLogs.Select(item => item.Action).ToListAsync(), action => action == "EmergencyBedAssigned");

        // A second emergency tries to take the same (now occupied) bed: the patient is registered, the bed is not reassigned.
        var second = await world.Service.RegisterAsync(new RegisterEmergencyPatientRequest
        {
            EmergencyType = EmergencyType.Accident,
            BedId = bed.Id,
        }, world.Actor, CancellationToken.None);

        Assert.False(second.BedAssigned);
        Assert.Contains(second.Warnings, warning => warning.Contains("no longer available"));
        Assert.Equal(1, await world.Db.BedAssignments.CountAsync());
        Assert.Equal(2, await world.Db.Patients.CountAsync());
    }

    [Fact]
    public async Task AssignCare_AddsDoctorAndBedLater_AndTransfersBetweenBeds()
    {
        await using var world = await CreateWorldAsync();
        var bed1 = await AddBedAsync(world.Db, "E-1");
        var bed2 = await AddBedAsync(world.Db, "E-2");
        var doctor = await AddDoctorAsync(world.Db);
        var registered = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);

        var afterFirst = await world.Service.AssignCareAsync(registered.PatientId,
            new AssignEmergencyCareRequest { DoctorId = doctor.Id, BedId = bed1.Id }, world.Actor, CancellationToken.None);

        Assert.Equal("Dana Doctor", afterFirst.DoctorName);
        Assert.Equal("E-1", afterFirst.BedNumber);

        var afterTransfer = await world.Service.AssignCareAsync(registered.PatientId,
            new AssignEmergencyCareRequest { BedId = bed2.Id }, world.Actor, CancellationToken.None);

        Assert.Equal("E-2", afterTransfer.BedNumber);
        Assert.Equal(BedStatus.Available, (await world.Db.Beds.SingleAsync(item => item.Id == bed1.Id)).Status);
        Assert.Equal(BedStatus.Occupied, (await world.Db.Beds.SingleAsync(item => item.Id == bed2.Id)).Status);
        Assert.Equal(1, await world.Db.BedAssignments.CountAsync(item => item.ReleasedAt == null));
        Assert.Equal(2, await world.Db.BedAssignments.CountAsync());

        await Assert.ThrowsAsync<ConflictException>(() => world.Service.AssignCareAsync(registered.PatientId,
            new AssignEmergencyCareRequest { BedId = bed2.Id }, world.Actor, CancellationToken.None));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Service.AssignCareAsync(registered.PatientId,
            new AssignEmergencyCareRequest(), world.Actor, CancellationToken.None));
    }

    [Fact]
    public async Task AssignCare_RefusesABedThatIsOccupied()
    {
        await using var world = await CreateWorldAsync();
        var bed = await AddBedAsync(world.Db, "E-1");
        await world.Service.RegisterAsync(new RegisterEmergencyPatientRequest { BedId = bed.Id }, world.Actor, CancellationToken.None);
        var other = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);

        await Assert.ThrowsAsync<ConflictException>(() => world.Service.AssignCareAsync(other.PatientId,
            new AssignEmergencyCareRequest { BedId = bed.Id }, world.Actor, CancellationToken.None));
    }

    // ---------------------------------------------------------------- 6 + 7. complete details, history intact
    [Fact]
    public async Task CompleteDetails_UpdatesTheSameRecord_KeepsIdAndHistory_AndAuditsOldAndNewValues()
    {
        await using var world = await CreateWorldAsync();
        var registered = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);
        var originalNumber = registered.PatientNumber;

        world.Db.NursingNotes.Add(new NursingNote
        {
            PatientId = registered.PatientId, AdmissionId = registered.AdmissionId, NurseUserId = world.Staff.Id, Note = "Airway secured",
        });
        world.Db.VitalSigns.Add(new VitalSign
        {
            PatientId = registered.PatientId, AdmissionId = registered.AdmissionId, RecordedByUserId = world.Staff.Id,
            RecordedAt = DateTime.UtcNow, HeartRate = 88,
        });
        await world.Db.SaveChangesAsync();

        var updated = await world.Service.CompleteDetailsAsync(registered.PatientId, new CompleteEmergencyPatientRequest
        {
            FirstName = "Ravi",
            LastName = "Kumar",
            DateOfBirth = new DateOnly(1980, 5, 17),
            Gender = Gender.Male,
            Phone = "555-0142",
            Address = "12 Lake Road",
            City = "Chennai",
            State = "TN",
            EmergencyContactName = "Meena Kumar",
            EmergencyContactPhone = "555-0143",
        }, world.Actor, CancellationToken.None);

        Assert.Equal(registered.PatientId, updated.Id);
        Assert.Equal(originalNumber, updated.PatientNumber);         // the emergency id is preserved
        Assert.Equal(IdentificationStatus.Identified, updated.Identification);
        Assert.True(updated.IsEmergency);

        Assert.Equal(1, await world.Db.Patients.CountAsync());       // no duplicate record
        Assert.Equal(1, await world.Db.Admissions.CountAsync());     // history intact
        Assert.Equal(1, await world.Db.NursingNotes.CountAsync());
        Assert.Equal(1, await world.Db.VitalSigns.CountAsync());

        var audit = await world.Db.AuditLogs.SingleAsync(item => item.Action == "EmergencyIdentityCompleted");
        Assert.Equal(world.Staff.Id, audit.UserId);
        Assert.Contains("'Unknown Patient' -> 'Ravi Kumar'", audit.Description);
        Assert.Contains("Unidentified", audit.Description);
        Assert.Contains("Identified", audit.Description);

        // The dashboard still shows the whole history after the identity was completed.
        var dashboard = await world.Service.GetDashboardAsync(registered.PatientId, new EmergencyViewAccess(true, true, true), CancellationToken.None);
        Assert.Equal("Ravi Kumar", dashboard.PatientName);
        Assert.Equal(originalNumber, dashboard.PatientNumber);
        Assert.Contains(dashboard.Timeline!, item => item.Type == "Nursing note");
        Assert.Contains(dashboard.Timeline!, item => item.Type == "Vital signs");
        Assert.Contains(dashboard.Timeline!, item => item.Type == "Admission");
    }

    [Fact]
    public async Task CompleteDetails_RejectsAPatientThatAlreadyExists_InsteadOfCreatingADuplicate()
    {
        await using var world = await CreateWorldAsync();
        world.Db.Patients.Add(new Patient
        {
            PatientNumber = "PAT-2026-000001",
            FirstName = "Ravi",
            LastName = "Kumar",
            DateOfBirth = new DateOnly(1980, 5, 17),
            Gender = Gender.Male,
            RegisteredAt = DateTime.UtcNow,
        });
        await world.Db.SaveChangesAsync();
        var registered = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);

        var error = await Assert.ThrowsAsync<ConflictException>(() => world.Service.CompleteDetailsAsync(
            registered.PatientId,
            new CompleteEmergencyPatientRequest { FirstName = "ravi", LastName = "KUMAR", DateOfBirth = new DateOnly(1980, 5, 17) },
            world.Actor, CancellationToken.None));

        Assert.Contains("PAT-2026-000001", error.Message);
        var stillUnidentified = await world.Db.Patients.SingleAsync(item => item.Id == registered.PatientId);
        Assert.Equal(IdentificationStatus.Unidentified, stillUnidentified.IdentificationStatus);
        Assert.Equal("Unknown", stillUnidentified.FirstName);
    }

    [Fact]
    public async Task CompleteDetails_ValidatesInput_AndOnlyAppliesToEmergencyPatients()
    {
        await using var world = await CreateWorldAsync();
        var registered = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);

        await Assert.ThrowsAsync<RequestValidationException>(() => world.Service.CompleteDetailsAsync(registered.PatientId,
            new CompleteEmergencyPatientRequest { FirstName = "Unknown", LastName = "Patient" }, world.Actor, CancellationToken.None));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Service.CompleteDetailsAsync(registered.PatientId,
            new CompleteEmergencyPatientRequest { FirstName = "Ravi", LastName = "Kumar", DateOfBirth = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(3)) },
            world.Actor, CancellationToken.None));
        await Assert.ThrowsAsync<RequestValidationException>(() => world.Service.CompleteDetailsAsync(registered.PatientId,
            new CompleteEmergencyPatientRequest { FirstName = "Ravi", LastName = "Kumar", Phone = "not a phone" }, world.Actor, CancellationToken.None));

        var normal = new Patient { PatientNumber = "PAT-2026-000009", FirstName = "Norma", LastName = "Lee", RegisteredAt = DateTime.UtcNow };
        world.Db.Patients.Add(normal);
        await world.Db.SaveChangesAsync();
        await Assert.ThrowsAsync<NotFoundException>(() => world.Service.CompleteDetailsAsync(normal.Id,
            new CompleteEmergencyPatientRequest { FirstName = "Changed", LastName = "Name" }, world.Actor, CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() => world.Service.GetDashboardAsync(normal.Id,
            new EmergencyViewAccess(true, true, true), CancellationToken.None));
    }

    // ---------------------------------------------------------------- dashboard + authorization
    [Fact]
    public async Task Dashboard_OnlyIncludesClinicalSectionsTheCallerMayRead()
    {
        await using var world = await CreateWorldAsync();
        var bed = await AddBedAsync(world.Db, "E-1");
        var registered = await world.Service.RegisterAsync(
            new RegisterEmergencyPatientRequest { BedId = bed.Id, EmergencyType = EmergencyType.BreathingDifficulty }, world.Actor, CancellationToken.None);

        var restricted = await world.Service.GetDashboardAsync(registered.PatientId, new EmergencyViewAccess(false, false, false), CancellationToken.None);
        Assert.Null(restricted.Prescriptions);
        Assert.Null(restricted.LabOrders);
        Assert.Contains("Prescriptions", restricted.RestrictedSections);
        Assert.Contains("Laboratory orders", restricted.RestrictedSections);
        Assert.DoesNotContain(restricted.Timeline!, item => item.Type is "Vital signs" or "Nursing note" or "Prescription" or "Laboratory");

        var full = await world.Service.GetDashboardAsync(registered.PatientId, new EmergencyViewAccess(true, true, true), CancellationToken.None);
        Assert.NotNull(full.Prescriptions);
        Assert.NotNull(full.LabOrders);
        Assert.Empty(full.RestrictedSections);
        Assert.Equal(registered.PatientNumber, full.PatientNumber);
        Assert.Equal("Rita Reception", full.RegisteredBy);
        Assert.Equal(EmergencyType.BreathingDifficulty, full.EmergencyType);
        Assert.Equal("E-1", full.Admission!.BedNumber);
    }

    [Fact]
    public async Task EmergencyPermission_IsOnlyGrantedToFrontlineStaffAndAdministrators()
    {
        await using var db = await TestSupport.CreateSeededContextAsync();
        var permission = await db.Permissions.SingleAsync(item => item.Code == "emergency.manage");
        var granted = await db.RolePermissions
            .Where(link => link.PermissionId == permission.Id)
            .Select(link => link.Role.Name)
            .ToListAsync();

        Assert.Contains("Doctor", granted);
        Assert.Contains("Nurse", granted);
        Assert.Contains("Receptionist", granted);
        Assert.Contains("Super Admin", granted);
        foreach (var denied in new[] { "Patient", "Pharmacist", "Lab Technician", "Accountant" })
            Assert.DoesNotContain(denied, granted);
    }

    [Fact]
    public void EmergencyController_RequiresAuthenticationAndPermission_OnEveryEndpoint()
    {
        Assert.NotEmpty(typeof(EmergencyController).GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true));

        var actions = typeof(EmergencyController).GetMethods()
            .Where(method => method.DeclaringType == typeof(EmergencyController) &&
                             method.GetCustomAttributes(typeof(HttpMethodAttribute), true).Length > 0)
            .ToList();
        Assert.Equal(5, actions.Count);

        foreach (var action in actions.Where(method => method.Name != nameof(EmergencyController.GetDashboard)))
        {
            var policies = action.GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>().Select(item => item.Policy);
            Assert.Contains("Permission:emergency.manage", policies);
        }
    }

    [Fact]
    public async Task Dashboard_RefusesStaffWithoutEmergencyOrPatientReadPermission()
    {
        await using var world = await CreateWorldAsync();
        var registered = await world.Service.RegisterAsync(Unconscious(), world.Actor, CancellationToken.None);

        static EmergencyController ControllerFor(IEmergencyService service, params string[] permissions)
        {
            var claims = permissions.Select(code => new Claim("permission", code))
                .Append(new Claim(JwtRegisteredClaimNames.Sub, Guid.NewGuid().ToString()));
            return new EmergencyController(service)
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(claims, "test")) },
                },
            };
        }

        await Assert.ThrowsAsync<ForbiddenException>(() =>
            ControllerFor(world.Service, "billing.read").GetDashboard(registered.PatientId, CancellationToken.None));

        var allowed = await ControllerFor(world.Service, "patients.read").GetDashboard(registered.PatientId, CancellationToken.None);
        Assert.IsType<OkObjectResult>(allowed);
    }

    // ---------------------------------------------------------------- 9. normal registration unchanged
    [Fact]
    public async Task NormalRegistration_StillWorks_AndIsNotMarkedAsEmergency()
    {
        await using var db = await TestSupport.CreateSeededContextAsync();
        var service = new PatientService(db, NullLogger<PatientService>.Instance);

        var dto = await service.CreateAsync(new CreatePatientRequest
        {
            FirstName = "Walk",
            LastName = "In",
            DateOfBirth = new DateOnly(1990, 1, 2),
            Gender = Gender.Female,
            Phone = "555-0100",
            Address = "1 Main St",
            City = "Boston",
            State = "MA",
            EmergencyContactName = "Pat In",
            EmergencyContactPhone = "555-0101",
        }, CancellationToken.None);

        var patient = await db.Patients.SingleAsync();
        Assert.StartsWith("PAT-", patient.PatientNumber);
        Assert.False(patient.IsEmergencyRegistration);
        Assert.False(dto.IsEmergency);
        Assert.Equal(IdentificationStatus.Identified, patient.IdentificationStatus);
        Assert.Null(patient.RegisteredByUserId);
    }
}

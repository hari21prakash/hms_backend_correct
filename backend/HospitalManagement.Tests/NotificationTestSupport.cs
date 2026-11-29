using HospitalManagement.Api.Constants;
using HospitalManagement.Api.Data;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>
/// Runs a test against real PostgreSQL when the HMS_TEST_POSTGRES environment variable holds an admin connection string
/// (for example "Host=localhost;Port=5432;Username=postgres;Password=postgres"); otherwise the test is skipped.
/// The notification workflows use PostgreSQL sequences, check constraints, unique indexes and transactions, none of which
/// the EF InMemory provider can reproduce, so those tests must not silently "pass" on InMemory.
/// </summary>
public sealed class PostgresFactAttribute : FactAttribute
{
    public const string EnvironmentVariable = "HMS_TEST_POSTGRES";

    public PostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(EnvironmentVariable)))
            Skip = $"Set {EnvironmentVariable} to a PostgreSQL admin connection string to run this test.";
    }
}

internal sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;
    public override DateTimeOffset GetUtcNow() => Now;
}

internal sealed class RecordingBroadcaster : INotificationBroadcaster
{
    public List<NotificationDto> Sent { get; } = [];
    public Func<IReadOnlyList<NotificationDto>, Task>? OnBroadcast { get; set; }
    public bool Throw { get; set; }

    public async Task BroadcastAsync(IReadOnlyList<NotificationDto> notifications, CancellationToken cancellationToken = default)
    {
        if (OnBroadcast is not null) await OnBroadcast(notifications);
        Sent.AddRange(notifications);
        if (Throw) throw new InvalidOperationException("SignalR is down");
    }
}

/// <summary>
/// A seeded hospital: all nine roles (plus a second receptionist, accountant, nurse, doctor and patient so that
/// "actor is excluded" and "wrong department / wrong patient gets nothing" can be proven), departments, a doctor,
/// patients with and without a portal account.
/// </summary>
internal sealed class World : IAsyncDisposable
{
    private readonly string? _databaseName;
    private readonly string? _adminConnectionString;
    private readonly string _connectionString;

    public required AppDbContext Db { get; init; }
    public required RecordingBroadcaster Broadcaster { get; init; }
    public required FixedTimeProvider Clock { get; init; }

    public User SuperAdmin = null!, HospitalAdmin = null!, DoctorUser = null!, Doctor2User = null!, NurseCardioUser = null!, NurseOrthoUser = null!,
        Receptionist = null!, Receptionist2 = null!, Pharmacist = null!, LabTech = null!, Accountant = null!, Accountant2 = null!,
        PatientUser = null!, Patient2User = null!;
    public Department Cardiology = null!, Orthopedics = null!;
    public Doctor Doctor = null!, Doctor2 = null!;
    public Patient Patient = null!, Patient2 = null!, PatientWithoutAccount = null!;

    private World(string connectionString, string? databaseName, string? adminConnectionString)
    {
        _connectionString = connectionString;
        _databaseName = databaseName;
        _adminConnectionString = adminConnectionString;
    }

    public static async Task<World> CreateAsync()
    {
        var admin = Environment.GetEnvironmentVariable(PostgresFactAttribute.EnvironmentVariable);
        var broadcaster = new RecordingBroadcaster();
        var clock = new FixedTimeProvider(DateTimeOffset.UtcNow);

        string connectionString;
        string? databaseName = null;
        DbContextOptions<AppDbContext> options;

        if (!string.IsNullOrWhiteSpace(admin))
        {
            databaseName = "hms_test_" + Guid.NewGuid().ToString("N")[..12];
            await using (var connection = new NpgsqlConnection(admin))
            {
                await connection.OpenAsync();
                await using var command = new NpgsqlCommand($"CREATE DATABASE \"{databaseName}\"", connection);
                await command.ExecuteNonQueryAsync();
            }

            connectionString = new NpgsqlConnectionStringBuilder(admin) { Database = databaseName, Pooling = false }.ConnectionString;
            options = Options(connectionString, broadcaster);
        }
        else
        {
            connectionString = string.Empty;
            options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .AddInterceptors(new NotificationBroadcastInterceptor(broadcaster))
                .Options;
        }

        var db = new AppDbContext(options);
        if (databaseName is not null) await db.Database.EnsureCreatedAsync();

        var world = new World(connectionString, databaseName, admin) { Db = db, Broadcaster = broadcaster, Clock = clock };
        await RbacSeeder.SeedAsync(db);
        await world.SeedPeopleAsync();
        broadcaster.Sent.Clear();
        return world;
    }

    private static DbContextOptions<AppDbContext> Options(string connectionString, INotificationBroadcaster? broadcaster) =>
        new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(connectionString)
            .AddInterceptors(broadcaster is null ? [] : [new NotificationBroadcastInterceptor(broadcaster)])
            .Options;

    /// <summary>A second, independent context/connection to the same database - what another request would see.</summary>
    public AppDbContext NewContext(bool withBroadcast = false)
    {
        if (_databaseName is null) throw new InvalidOperationException("A second context needs PostgreSQL.");
        return new AppDbContext(Options(_connectionString, withBroadcast ? Broadcaster : null));
    }

    public bool IsRelational => _databaseName is not null;

    // ---- service factories (production wiring: publisher + resolver share the caller's context) ----
    public INotificationPublisher Publisher(AppDbContext? db = null) => new NotificationPublisher(db ?? Db, new NotificationRecipientResolver(db ?? Db));
    public NotificationAlertService Alerts(AppDbContext? db = null) =>
        new(db ?? Db, Publisher(db), new NotificationRecipientResolver(db ?? Db), Clock, Microsoft.Extensions.Logging.Abstractions.NullLogger<NotificationAlertService>.Instance);
    public AppointmentService Appointments(AppDbContext? db = null) => new(db ?? Db, Publisher(db));
    public PrescriptionService Prescriptions(AppDbContext? db = null) => new(db ?? Db, Publisher(db));
    public LaboratoryService Laboratory(AppDbContext? db = null) => new(db ?? Db, Publisher(db));
    public BillingService Billing(AppDbContext? db = null) => new(db ?? Db, Publisher(db));
    public DispensingService Dispensing(AppDbContext? db = null) => new(db ?? Db, Alerts(db));
    public PharmacyStockService Stock(AppDbContext? db = null) => new(db ?? Db, Alerts(db));
    public NotificationService Notifications(AppDbContext? db = null) => new(db ?? Db);

    // ---- queries ----
    public async Task<List<Notification>> NotificationsOfAsync(User user, AppDbContext? db = null) =>
        await (db ?? Db).Notifications.AsNoTracking().Where(n => n.UserId == user.Id).OrderBy(n => n.CreatedAt).ToListAsync();

    public async Task<List<NotificationType>> TypesOfAsync(User user, AppDbContext? db = null) =>
        (await NotificationsOfAsync(user, db)).Select(n => n.Type).OrderBy(t => t.ToString()).ToList();

    public async Task<int> TotalNotificationsAsync(AppDbContext? db = null) => await (db ?? Db).Notifications.CountAsync();

    public IEnumerable<(string Role, User User)> EveryRoleUser() =>
    [
        (RoleNames.SuperAdmin, SuperAdmin), (RoleNames.HospitalAdmin, HospitalAdmin), (RoleNames.Doctor, DoctorUser),
        (RoleNames.Nurse, NurseCardioUser), (RoleNames.Receptionist, Receptionist), (RoleNames.Pharmacist, Pharmacist),
        (RoleNames.LabTechnician, LabTech), (RoleNames.Accountant, Accountant), (RoleNames.Patient, PatientUser),
    ];

    // ---- domain data used by the workflow tests ----
    public async Task<(Medicine Medicine, MedicineBatch Batch)> AddMedicineAsync(int quantity, int reorderLevel = 10, int expiresInDays = 400, string name = "Paracetamol")
    {
        var medicine = new Medicine { Name = name, Category = "Analgesic", Strength = "500 mg", Form = MedicineForm.Tablet, ReorderLevel = reorderLevel };
        var batch = new MedicineBatch
        {
            Medicine = medicine,
            BatchNumber = "B-" + Guid.NewGuid().ToString("N")[..6],
            ExpiryDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(expiresInDays),
            ReceivedDate = DateOnly.FromDateTime(DateTime.UtcNow),
            PurchasePrice = 1m, SellingPrice = 2m, QuantityReceived = quantity, QuantityOnHand = quantity,
        };
        Db.Medicines.Add(medicine);
        Db.MedicineBatches.Add(batch);
        await Db.SaveChangesAsync();
        Broadcaster.Sent.Clear();
        return (medicine, batch);
    }

    public async Task<LabTest> AddLabTestAsync()
    {
        var test = new LabTest { Code = "CBC" + Guid.NewGuid().ToString("N")[..4], Name = "Complete blood count", Category = "Hematology", Price = 20m, Unit = "g/dL", NormalRange = "12-16" };
        Db.LabTests.Add(test);
        await Db.SaveChangesAsync();
        return test;
    }

    public CreateAppointmentRequest AppointmentRequest(Doctor? doctor = null, Patient? patient = null, int daysAhead = 3, int hour = 9) => new()
    {
        PatientId = (patient ?? Patient).Id,
        DoctorId = (doctor ?? Doctor).Id,
        AppointmentDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(daysAhead),
        StartTime = new TimeOnly(hour, 0),
        EndTime = new TimeOnly(hour, 30),
        Reason = "Checkup",
    };

    private async Task SeedPeopleAsync()
    {
        var roles = await Db.Roles.ToDictionaryAsync(role => role.Name);
        User NewUser(string role, string email, string first, string last) => new()
        {
            Email = email, PasswordHash = "x", FirstName = first, LastName = last, RoleId = roles[role].Id, IsActive = true,
        };

        SuperAdmin = NewUser(RoleNames.SuperAdmin, "super@hms.test", "Sue", "Admin");
        HospitalAdmin = NewUser(RoleNames.HospitalAdmin, "admin@hms.test", "Hal", "Admin");
        DoctorUser = NewUser(RoleNames.Doctor, "doc@hms.test", "Dana", "Doctor");
        Doctor2User = NewUser(RoleNames.Doctor, "doc2@hms.test", "Dev", "Other");
        NurseCardioUser = NewUser(RoleNames.Nurse, "nurse1@hms.test", "Nia", "Cardio");
        NurseOrthoUser = NewUser(RoleNames.Nurse, "nurse2@hms.test", "Ned", "Ortho");
        Receptionist = NewUser(RoleNames.Receptionist, "rec1@hms.test", "Rae", "Front");
        Receptionist2 = NewUser(RoleNames.Receptionist, "rec2@hms.test", "Rob", "Desk");
        Pharmacist = NewUser(RoleNames.Pharmacist, "pharm@hms.test", "Phil", "Pharma");
        LabTech = NewUser(RoleNames.LabTechnician, "lab@hms.test", "Lena", "Lab");
        Accountant = NewUser(RoleNames.Accountant, "acc1@hms.test", "Abe", "Books");
        Accountant2 = NewUser(RoleNames.Accountant, "acc2@hms.test", "Ann", "Ledger");
        PatientUser = NewUser(RoleNames.Patient, "patient@hms.test", "Pat", "Ient");
        Patient2User = NewUser(RoleNames.Patient, "patient2@hms.test", "Pam", "Other");
        Db.Users.AddRange(SuperAdmin, HospitalAdmin, DoctorUser, Doctor2User, NurseCardioUser, NurseOrthoUser, Receptionist, Receptionist2,
            Pharmacist, LabTech, Accountant, Accountant2, PatientUser, Patient2User);

        Cardiology = new Department { Name = "Cardiology", Code = "CARD" };
        Orthopedics = new Department { Name = "Orthopedics", Code = "ORTH" };
        Db.Departments.AddRange(Cardiology, Orthopedics);

        Doctor = new Doctor { User = DoctorUser, EmployeeId = "D-1", Specialization = "Cardiology", Qualification = "MD" };
        Doctor.DoctorDepartments.Add(new DoctorDepartment { Department = Cardiology, IsPrimary = true });
        Doctor2 = new Doctor { User = Doctor2User, EmployeeId = "D-2", Specialization = "Cardiology", Qualification = "MD" };
        Doctor2.DoctorDepartments.Add(new DoctorDepartment { Department = Cardiology, IsPrimary = true });
        Db.Doctors.AddRange(Doctor, Doctor2);

        Db.Nurses.Add(new Nurse { User = NurseCardioUser, EmployeeId = "N-1", Qualification = "BSN", Department = Cardiology });
        Db.Nurses.Add(new Nurse { User = NurseOrthoUser, EmployeeId = "N-2", Qualification = "BSN", Department = Orthopedics });

        Patient = NewPatient("P-1", "Pat", "Ient", PatientUser);
        Patient2 = NewPatient("P-2", "Pam", "Other", Patient2User);
        PatientWithoutAccount = NewPatient("P-3", "Walk", "In", null);
        Db.Patients.AddRange(Patient, Patient2, PatientWithoutAccount);

        await Db.SaveChangesAsync();
    }

    private static Patient NewPatient(string number, string first, string last, User? user) => new()
    {
        PatientNumber = number, FirstName = first, LastName = last, User = user, Phone = "555", Address = "1 Main", City = "C", State = "S",
        EmergencyContactName = "E", EmergencyContactPhone = "555",
    };

    public async ValueTask DisposeAsync()
    {
        await Db.DisposeAsync();
        if (_databaseName is null) return;

        NpgsqlConnection.ClearAllPools();
        await using var connection = new NpgsqlConnection(_adminConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{_databaseName}\" WITH (FORCE)", connection);
        await command.ExecuteNonQueryAsync();
    }
}

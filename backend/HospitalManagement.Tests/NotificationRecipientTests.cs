using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>
/// Event -> recipient rules for all nine roles. Entities are built in memory and staged through the real
/// publisher; nothing here depends on PostgreSQL, so these also run on InMemory.
/// </summary>
public class NotificationRecipientTests
{
    private static List<NotificationType> Types(params NotificationType[] types) => types.OrderBy(t => t.ToString()).ToList();

    private static Appointment NewAppointment(World w, string number = "APT-1") => new()
    {
        Id = Guid.NewGuid(), AppointmentNumber = number, PatientId = w.Patient.Id, DoctorId = w.Doctor.Id, DepartmentId = w.Cardiology.Id,
        AppointmentDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(2), StartTime = new TimeOnly(9, 30), EndTime = new TimeOnly(10, 0),
        Status = AppointmentStatus.Scheduled,
    };

    [Fact]
    public async Task EveryEvent_ReachesExactlyTheRightPeople_AcrossAllNineRoles()
    {
        await using var w = await World.CreateAsync();
        var publisher = w.Publisher();
        var cancelled = NewAppointment(w, "APT-2");
        cancelled.CancellationReason = "Doctor unavailable";

        // Receptionist books and cancels; lab technician records the result; accountant invoices and takes payment.
        await publisher.StageAppointmentBookedAsync(NewAppointment(w), w.Patient, w.Doctor, w.Receptionist.Id, default);
        await publisher.StageAppointmentCancelledAsync(cancelled, w.Patient, w.Doctor, w.Receptionist.Id, default);
        await publisher.StageAppointmentReminderAsync(NewAppointment(w, "APT-3"), w.Patient, w.Doctor, default);
        var prescription = new Prescription { Id = Guid.NewGuid(), PrescriptionNumber = "RX-1", Items = { new PrescriptionItem(), new PrescriptionItem() } };
        await publisher.StagePrescriptionCreatedAsync(prescription, w.Patient, w.Doctor, default);
        var test = await w.AddLabTestAsync();
        var order = new LabOrder { Id = Guid.NewGuid(), OrderNumber = "LAB-1", Priority = LabPriority.Urgent };
        await publisher.StageLabOrderCreatedAsync(order, w.Patient, test, default);
        await publisher.StageLabResultAvailableAsync(order, w.Patient, w.Doctor, test, w.LabTech.Id, default);
        var invoice = new Invoice { Id = Guid.NewGuid(), InvoiceNumber = "INV-1", TotalAmount = 250m, BalanceAmount = 100m, Status = InvoiceStatus.PartiallyPaid };
        await publisher.StageInvoiceCreatedAsync(invoice, w.Patient, w.Accountant.Id, default);
        await publisher.StagePaymentReceivedAsync(new Payment { Id = Guid.NewGuid(), PaymentNumber = "PAY-1", Amount = 150m }, invoice, w.Patient, w.Accountant.Id, default);
        await w.Db.SaveChangesAsync();

        // Pharmacy: 5 usable units left (reorder level 10), plus one expiring-soon batch and one expired batch.
        var (medicine, soon) = await w.AddMedicineAsync(quantity: 5, reorderLevel: 10, expiresInDays: 20);
        w.Db.MedicineBatches.Add(new MedicineBatch
        {
            MedicineId = medicine.Id, BatchNumber = "OLD", ExpiryDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-5), ReceivedDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-200),
            PurchasePrice = 1, SellingPrice = 2, QuantityReceived = 3, QuantityOnHand = 3,
        });
        await w.Db.SaveChangesAsync();
        await w.Alerts().RunAllAsync(default);

        var pharmacyAlerts = Types(NotificationType.LowMedicineStock, NotificationType.MedicineExpiringSoon, NotificationType.MedicineExpired);

        Assert.Equal(pharmacyAlerts, await w.TypesOfAsync(w.SuperAdmin));
        Assert.Equal(pharmacyAlerts, await w.TypesOfAsync(w.HospitalAdmin));
        Assert.Equal(Types(NotificationType.AppointmentBooked, NotificationType.AppointmentCancelled, NotificationType.AppointmentReminder, NotificationType.LabResultAvailable),
            await w.TypesOfAsync(w.DoctorUser));
        Assert.Equal(Types(NotificationType.AppointmentBooked, NotificationType.AppointmentCancelled), await w.TypesOfAsync(w.NurseCardioUser));
        Assert.Empty(await w.NotificationsOfAsync(w.NurseOrthoUser));                       // other department
        Assert.Empty(await w.NotificationsOfAsync(w.Receptionist));                         // the actor of booking and cancellation
        Assert.Equal(Types(NotificationType.AppointmentCancelled), await w.TypesOfAsync(w.Receptionist2));
        Assert.Equal(Types(NotificationType.PrescriptionCreated, NotificationType.LowMedicineStock, NotificationType.MedicineExpiringSoon, NotificationType.MedicineExpired),
            await w.TypesOfAsync(w.Pharmacist));
        Assert.Equal(Types(NotificationType.LabOrderCreated), await w.TypesOfAsync(w.LabTech));
        Assert.Empty(await w.NotificationsOfAsync(w.Accountant));                           // the actor of invoice and payment
        Assert.Equal(Types(NotificationType.InvoiceCreated, NotificationType.PaymentReceived), await w.TypesOfAsync(w.Accountant2));
        Assert.Equal(
            Types(NotificationType.AppointmentBooked, NotificationType.AppointmentCancelled, NotificationType.AppointmentReminder, NotificationType.PrescriptionCreated,
                NotificationType.LabResultAvailable, NotificationType.InvoiceCreated, NotificationType.PaymentReceived),
            await w.TypesOfAsync(w.PatientUser));

        // Strangers receive nothing: a second doctor of the same department and a different patient.
        Assert.Empty(await w.NotificationsOfAsync(w.Doctor2User));
        Assert.Empty(await w.NotificationsOfAsync(w.Patient2User));
    }

    [Fact]
    public async Task EventMessages_AreAddressedToTheAudience()
    {
        await using var w = await World.CreateAsync();
        await w.Publisher().StageAppointmentBookedAsync(NewAppointment(w), w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Db.SaveChangesAsync();

        var patientMessage = (await w.NotificationsOfAsync(w.PatientUser)).Single();
        var doctorMessage = (await w.NotificationsOfAsync(w.DoctorUser)).Single();

        Assert.Contains("Your appointment APT-1", patientMessage.Message);
        Assert.Contains("Dr. Dana Doctor", patientMessage.Message);
        Assert.Contains("Pat Ient is booked with you", doctorMessage.Message);
        Assert.Equal(nameof(Appointment), patientMessage.RelatedEntityName);
        Assert.NotNull(patientMessage.RelatedEntityId);
        Assert.False(patientMessage.IsRead);
        Assert.Null(patientMessage.ReadAt);
    }

    [Fact]
    public async Task PatientWithoutPortalAccount_IsSkippedWithoutError()
    {
        await using var w = await World.CreateAsync();
        var appointment = NewAppointment(w);
        appointment.PatientId = w.PatientWithoutAccount.Id;

        await w.Publisher().StageAppointmentBookedAsync(appointment, w.PatientWithoutAccount, w.Doctor, w.Receptionist.Id, default);
        await w.Db.SaveChangesAsync();

        Assert.Empty(await w.NotificationsOfAsync(w.PatientUser));
        Assert.Equal(Types(NotificationType.AppointmentBooked), await w.TypesOfAsync(w.DoctorUser));
    }

    [Fact]
    public async Task InactiveUsers_AndRolesWithoutDashboardRead_AreNotNotified()
    {
        await using var w = await World.CreateAsync();

        w.DoctorUser.IsActive = false;                                              // deactivated account
        var pharmacistRole = await w.Db.Roles.Include(r => r.RolePermissions).ThenInclude(rp => rp.Permission).SingleAsync(r => r.Name == "Patient");
        var dashboard = pharmacistRole.RolePermissions.Single(rp => rp.Permission.Code == "dashboard.read");
        w.Db.RolePermissions.Remove(dashboard);                                     // an admin removed the permission from the Patient role
        await w.Db.SaveChangesAsync();

        await w.Publisher().StageAppointmentBookedAsync(NewAppointment(w), w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Db.SaveChangesAsync();

        Assert.Empty(await w.NotificationsOfAsync(w.DoctorUser));
        Assert.Empty(await w.NotificationsOfAsync(w.PatientUser));
        Assert.Equal(Types(NotificationType.AppointmentBooked), await w.TypesOfAsync(w.NurseCardioUser));
    }

    [Fact]
    public async Task TheActor_NeverNotifiesThemselves_EvenWhenTheyAreTheRecipient()
    {
        await using var w = await World.CreateAsync();

        // The doctor books their own appointment.
        await w.Publisher().StageAppointmentBookedAsync(NewAppointment(w), w.Patient, w.Doctor, w.DoctorUser.Id, default);
        await w.Db.SaveChangesAsync();

        Assert.Empty(await w.NotificationsOfAsync(w.DoctorUser));
        Assert.Single(await w.NotificationsOfAsync(w.PatientUser));
    }

    [Fact]
    public async Task MessagesLongerThanTheColumns_AreTruncatedNotRejected()
    {
        await using var w = await World.CreateAsync();
        var appointment = NewAppointment(w);
        appointment.CancellationReason = new string('x', 3000);

        await w.Publisher().StageAppointmentCancelledAsync(appointment, w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Db.SaveChangesAsync();

        var message = (await w.NotificationsOfAsync(w.PatientUser)).Single().Message;
        Assert.Equal(1000, message.Length);
    }
}

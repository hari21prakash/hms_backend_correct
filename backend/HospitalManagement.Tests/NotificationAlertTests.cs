using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>Scheduled / derived alerts: reminders, expiry and low stock. A fixed clock makes them deterministic.</summary>
public class NotificationAlertTests
{
    private static async Task<Appointment> AddAppointmentAsync(World w, DateTime startUtc, AppointmentStatus status = AppointmentStatus.Scheduled, string number = "APT-R1")
    {
        var appointment = new Appointment
        {
            AppointmentNumber = number, PatientId = w.Patient.Id, DoctorId = w.Doctor.Id, DepartmentId = w.Cardiology.Id,
            AppointmentDate = DateOnly.FromDateTime(startUtc), StartTime = TimeOnly.FromDateTime(startUtc), EndTime = TimeOnly.FromDateTime(startUtc).AddMinutes(30),
            Status = status, CreatedByUserId = w.Receptionist.Id,
        };
        w.Db.Appointments.Add(appointment);
        await w.Db.SaveChangesAsync();
        return appointment;
    }

    private static DateTime At(World w, double hoursFromNow)
    {
        var t = w.Clock.Now.UtcDateTime.AddHours(hoursFromNow);
        return new DateTime(t.Year, t.Month, t.Day, t.Hour, t.Minute, 0, DateTimeKind.Utc);
    }

    [Fact]
    public async Task Reminder_IsSentOnce_ToPatientAndDoctor_ForAppointmentsInTheNext24Hours()
    {
        await using var w = await World.CreateAsync();
        w.Clock.Now = new DateTimeOffset(2026, 11, 8, 6, 0, 0, TimeSpan.Zero);
        await AddAppointmentAsync(w, At(w, 5));

        Assert.Equal(2, await w.Alerts().SendAppointmentRemindersAsync(default));
        Assert.Equal(0, await w.Alerts().SendAppointmentRemindersAsync(default));      // a second run changes nothing

        var patient = Assert.Single(await w.NotificationsOfAsync(w.PatientUser));
        Assert.Equal(NotificationType.AppointmentReminder, patient.Type);
        Assert.Single(await w.NotificationsOfAsync(w.DoctorUser));
        Assert.Empty(await w.NotificationsOfAsync(w.NurseCardioUser));
        Assert.Empty(await w.NotificationsOfAsync(w.Receptionist));
    }

    [Fact]
    public async Task Reminder_IgnoresTooFarAway_AlreadyStarted_CancelledAndCompletedAppointments()
    {
        await using var w = await World.CreateAsync();
        w.Clock.Now = new DateTimeOffset(2026, 11, 8, 6, 0, 0, TimeSpan.Zero);
        await AddAppointmentAsync(w, At(w, 30), number: "FAR");
        await AddAppointmentAsync(w, At(w, -2), number: "STARTED");
        await AddAppointmentAsync(w, At(w, 8), AppointmentStatus.Cancelled, "CANCELLED");
        await AddAppointmentAsync(w, At(w, 9), AppointmentStatus.Completed, "DONE");
        await AddAppointmentAsync(w, At(w, 10), AppointmentStatus.NoShow, "NOSHOW");

        Assert.Equal(0, await w.Alerts().SendAppointmentRemindersAsync(default));
        Assert.Equal(0, await w.TotalNotificationsAsync());
    }

    [Fact]
    public async Task Reminder_IsSentLater_WhenTheAppointmentEntersTheWindow()
    {
        await using var w = await World.CreateAsync();
        w.Clock.Now = new DateTimeOffset(2026, 11, 8, 6, 0, 0, TimeSpan.Zero);
        await AddAppointmentAsync(w, At(w, 30));
        Assert.Equal(0, await w.Alerts().SendAppointmentRemindersAsync(default));

        w.Clock.Now = w.Clock.Now.AddHours(10);                                         // now 20h away
        Assert.Equal(2, await w.Alerts().SendAppointmentRemindersAsync(default));
    }

    [Fact]
    public async Task ExpiryAlerts_AreRaisedOncePerBatchAndState_ThenEscalateWhenTheBatchExpires()
    {
        await using var w = await World.CreateAsync();
        w.Clock.Now = DateTimeOffset.UtcNow;
        var (medicine, batch) = await w.AddMedicineAsync(quantity: 50, reorderLevel: 1, expiresInDays: 30);

        Assert.Equal(3, await w.Alerts().SendMedicineExpiryAlertsAsync(default));       // pharmacist, hospital admin, super admin
        Assert.Equal(0, await w.Alerts().SendMedicineExpiryAlertsAsync(default));
        Assert.Equal(new[] { NotificationType.MedicineExpiringSoon }, (await w.NotificationsOfAsync(w.Pharmacist)).Select(n => n.Type).ToArray());

        w.Clock.Now = w.Clock.Now.AddDays(40);                                          // the batch has now expired
        Assert.Equal(3, await w.Alerts().SendMedicineExpiryAlertsAsync(default));
        Assert.Equal(0, await w.Alerts().SendMedicineExpiryAlertsAsync(default));
        var types = (await w.NotificationsOfAsync(w.Pharmacist)).Select(n => n.Type).OrderBy(t => t.ToString()).ToArray();
        Assert.Equal(new[] { NotificationType.MedicineExpired, NotificationType.MedicineExpiringSoon }, types);
        Assert.All(await w.NotificationsOfAsync(w.Pharmacist), n => Assert.Equal(batch.Id, n.RelatedEntityId));
    }

    [Fact]
    public async Task ExpiryAlerts_SkipEmptyBatches_InactiveMedicines_AndFarFutureBatches()
    {
        await using var w = await World.CreateAsync();
        var (_, empty) = await w.AddMedicineAsync(quantity: 5, expiresInDays: 10, name: "Empty");
        empty.QuantityOnHand = 0;
        var (inactive, _) = await w.AddMedicineAsync(quantity: 5, expiresInDays: 10, name: "Inactive");
        inactive.Status = MedicineStatus.Inactive;
        await w.AddMedicineAsync(quantity: 5, expiresInDays: 365, name: "Fresh");
        await w.Db.SaveChangesAsync();

        Assert.Equal(0, await w.Alerts().SendMedicineExpiryAlertsAsync(default));
    }

    [Fact]
    public async Task LowStock_CountsOnlyUsableStock_AndIgnoresInactiveMedicines()
    {
        await using var w = await World.CreateAsync();
        var (low, _) = await w.AddMedicineAsync(quantity: 50, reorderLevel: 10, expiresInDays: -3, name: "OnlyExpiredStock");    // 50 units, but all expired
        var (fine, _) = await w.AddMedicineAsync(quantity: 50, reorderLevel: 10, name: "Fine");
        var (inactive, _) = await w.AddMedicineAsync(quantity: 1, reorderLevel: 10, name: "Retired");
        inactive.Status = MedicineStatus.Inactive;
        await w.Db.SaveChangesAsync();

        Assert.Equal(3, await w.Alerts().EvaluateLowStockAsync(null, default));
        var alert = Assert.Single(await w.NotificationsOfAsync(w.Pharmacist));
        Assert.Equal(low.Id, alert.RelatedEntityId);
        Assert.Contains("out of usable stock", alert.Message);
        Assert.NotEqual(fine.Id, alert.RelatedEntityId);
    }

    [Fact]
    public async Task LowStock_AlertsAgainOnlyAfterTheOutstandingAlertWasRead_AndANewDayStarted()
    {
        await using var w = await World.CreateAsync();
        w.Clock.Now = new DateTimeOffset(2026, 11, 8, 8, 0, 0, TimeSpan.Zero);
        await w.AddMedicineAsync(quantity: 2, reorderLevel: 10);

        Assert.Equal(3, await w.Alerts().EvaluateLowStockAsync(null, default));
        Assert.Equal(0, await w.Alerts().EvaluateLowStockAsync(null, default));         // same day
        w.Clock.Now = w.Clock.Now.AddDays(1);
        Assert.Equal(0, await w.Alerts().EvaluateLowStockAsync(null, default));         // next day, but the first alert is still unread

        var pharmacistAlert = (await w.Db.Notifications.SingleAsync(n => n.UserId == w.Pharmacist.Id));
        pharmacistAlert.IsRead = true;
        await w.Db.SaveChangesAsync();

        Assert.Equal(1, await w.Alerts().EvaluateLowStockAsync(null, default));         // only the pharmacist read theirs
        Assert.Equal(2, await w.Db.Notifications.CountAsync(n => n.UserId == w.Pharmacist.Id));
        Assert.Equal(1, await w.Db.Notifications.CountAsync(n => n.UserId == w.HospitalAdmin.Id));
    }

    [Fact]
    public async Task RunAll_IsIdempotent()
    {
        await using var w = await World.CreateAsync();
        w.Clock.Now = DateTimeOffset.UtcNow;
        await w.AddMedicineAsync(quantity: 2, reorderLevel: 10, expiresInDays: 10);
        await AddAppointmentAsync(w, At(w, 4));

        var first = await w.Alerts().RunAllAsync(default);
        var second = await w.Alerts().RunAllAsync(default);

        Assert.True(first > 0);
        Assert.Equal(0, second);
    }
}

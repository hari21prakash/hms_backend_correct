using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

public class NotificationDuplicateTests
{
    private static Appointment NewAppointment(World w) => new()
    {
        Id = Guid.NewGuid(), AppointmentNumber = "APT-D", PatientId = w.Patient.Id, DoctorId = w.Doctor.Id, DepartmentId = w.Cardiology.Id,
        AppointmentDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(2), StartTime = new TimeOnly(9, 0), EndTime = new TimeOnly(9, 30),
    };

    [Fact]
    public async Task StagingTheSameEventTwice_InOneUnitOfWork_CreatesOneNotificationPerRecipient()
    {
        await using var w = await World.CreateAsync();
        var appointment = NewAppointment(w);

        await w.Publisher().StageAppointmentBookedAsync(appointment, w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Publisher().StageAppointmentBookedAsync(appointment, w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Db.SaveChangesAsync();

        Assert.Equal(3, await w.TotalNotificationsAsync());   // patient, doctor, cardiology nurse - once each
    }

    [Fact]
    public async Task ReplayingACommittedEvent_CreatesNothingNew()
    {
        await using var w = await World.CreateAsync();
        var appointment = NewAppointment(w);

        await w.Publisher().StageAppointmentBookedAsync(appointment, w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Db.SaveChangesAsync();
        var before = await w.TotalNotificationsAsync();

        var replayed = await w.Publisher().StageAsync(NotificationType.AppointmentBooked, nameof(Appointment), appointment.Id,
            $"appointment:{appointment.Id}:booked", [new NotificationAudience([w.PatientUser.Id], "t", "m")], default);
        await w.Db.SaveChangesAsync();

        Assert.Equal(0, replayed);
        Assert.Equal(before, await w.TotalNotificationsAsync());
    }

    [Fact]
    public async Task DifferentEventsOnTheSameEntity_AreNotTreatedAsDuplicates()
    {
        await using var w = await World.CreateAsync();
        var appointment = NewAppointment(w);

        await w.Publisher().StageAppointmentBookedAsync(appointment, w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Publisher().StageAppointmentCancelledAsync(appointment, w.Patient, w.Doctor, w.Receptionist.Id, default);
        await w.Db.SaveChangesAsync();

        var types = await w.TypesOfAsync(w.PatientUser);
        Assert.Equal(2, types.Count);
    }

    [Fact]
    public async Task ADuplicateInsideAnAudienceList_ReceivesOnlyTheFirstMessage()
    {
        await using var w = await World.CreateAsync();

        var staged = await w.Publisher().StageAsync(NotificationType.General, "X", Guid.NewGuid(), "k:1",
        [
            new NotificationAudience([w.PatientUser.Id], "first", "m1"),
            new NotificationAudience([w.PatientUser.Id, w.DoctorUser.Id], "second", "m2"),
        ], default);
        await w.Db.SaveChangesAsync();

        Assert.Equal(2, staged);
        Assert.Equal("first", (await w.NotificationsOfAsync(w.PatientUser)).Single().Title);
        Assert.Equal("second", (await w.NotificationsOfAsync(w.DoctorUser)).Single().Title);
    }

    [PostgresFact]
    public async Task TheUniqueIndex_IsTheLastLineOfDefence()
    {
        await using var w = await World.CreateAsync();
        var key = "manual:duplicate";
        w.Db.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "a", Message = "a", DedupKey = key });
        await w.Db.SaveChangesAsync();

        await using var other = w.NewContext();
        other.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "b", Message = "b", DedupKey = key });
        await Assert.ThrowsAsync<DbUpdateException>(() => other.SaveChangesAsync());

        // Notifications without a key are unconstrained, and the same key for another user is fine.
        other.ChangeTracker.Clear();
        other.Notifications.AddRange(
            new Notification { UserId = w.PatientUser.Id, Title = "c", Message = "c" },
            new Notification { UserId = w.PatientUser.Id, Title = "d", Message = "d" },
            new Notification { UserId = w.DoctorUser.Id, Title = "e", Message = "e", DedupKey = key });
        await other.SaveChangesAsync();
    }

    [PostgresFact]
    public async Task ARaceBetweenTwoWorkers_IsAbsorbed_NotRaisedAsAnError()
    {
        await using var w = await World.CreateAsync();
        var (medicine, _) = await w.AddMedicineAsync(quantity: 2, reorderLevel: 10);

        // Both workers pass the duplicate check before either commits; the loser must not throw.
        await using var a = w.NewContext();
        await using var b = w.NewContext();
        var first = w.Alerts(a).EvaluateLowStockAsync([medicine.Id], default);
        var second = w.Alerts(b).EvaluateLowStockAsync([medicine.Id], default);
        await Task.WhenAll(first, second);

        // Pharmacist, hospital admin and super admin each have exactly one alert.
        Assert.Single(await w.NotificationsOfAsync(w.Pharmacist));
        Assert.Single(await w.NotificationsOfAsync(w.HospitalAdmin));
        Assert.Single(await w.NotificationsOfAsync(w.SuperAdmin));
    }
}

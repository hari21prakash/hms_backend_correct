using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>Real-time delivery happens only for committed notifications, only to their recipients, and can never break a request.</summary>
public class NotificationBroadcastTests
{
    [Fact]
    public async Task CommittedNotifications_AreBroadcast_ToEachRecipientOnly()
    {
        await using var w = await World.CreateAsync();
        await w.Publisher().StageAppointmentBookedAsync(
            new Appointment { Id = Guid.NewGuid(), AppointmentNumber = "APT-S", DepartmentId = w.Cardiology.Id, AppointmentDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1), StartTime = new TimeOnly(9, 0) },
            w.Patient, w.Doctor, w.Receptionist.Id, default);

        Assert.Empty(w.Broadcaster.Sent);                      // staged only: nothing is pushed before the save
        await w.Db.SaveChangesAsync();

        var recipients = w.Broadcaster.Sent.Select(n => n.UserId).OrderBy(id => id).ToList();
        Assert.Equal(new[] { w.PatientUser.Id, w.DoctorUser.Id, w.NurseCardioUser.Id }.OrderBy(id => id).ToList(), recipients);
        Assert.All(w.Broadcaster.Sent, n => Assert.Equal(NotificationType.AppointmentBooked, n.Type));
        Assert.All(w.Broadcaster.Sent, n => Assert.NotEqual(Guid.Empty, n.Id));
        Assert.DoesNotContain(w.Broadcaster.Sent, n => n.UserId == w.Receptionist.Id);
    }

    [Fact]
    public async Task SavesWithoutNotifications_BroadcastNothing()
    {
        await using var w = await World.CreateAsync();
        w.Db.Departments.Add(new Department { Name = "Imaging", Code = "IMG" });
        await w.Db.SaveChangesAsync();
        Assert.Empty(w.Broadcaster.Sent);
    }

    [Fact]
    public async Task AFailingBroadcaster_NeverFailsTheSave()
    {
        await using var w = await World.CreateAsync();
        w.Broadcaster.Throw = true;
        w.Db.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "t", Message = "m" });

        await w.Db.SaveChangesAsync();                          // must not throw

        Assert.Equal(1, await w.Db.Notifications.CountAsync());
    }

    [PostgresFact]
    public async Task TheBroadcast_HappensAfterTheRowIsVisibleToOtherConnections()
    {
        await using var w = await World.CreateAsync();
        var visibleAtBroadcast = new List<bool>();
        w.Broadcaster.OnBroadcast = async batch =>
        {
            await using var observer = w.NewContext();
            foreach (var n in batch) visibleAtBroadcast.Add(await observer.Notifications.AnyAsync(x => x.Id == n.Id));
        };

        w.Db.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "t", Message = "m" });
        await w.Db.SaveChangesAsync();

        Assert.Equal(new[] { true }, visibleAtBroadcast.ToArray());
    }

    [PostgresFact]
    public async Task AFailedSave_BroadcastsNothing()
    {
        await using var w = await World.CreateAsync();
        w.Db.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "a", Message = "a", DedupKey = "dup" });
        await w.Db.SaveChangesAsync();
        w.Broadcaster.Sent.Clear();

        await using var other = w.NewContext(withBroadcast: true);
        other.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "b", Message = "b", DedupKey = "dup" });
        await Assert.ThrowsAsync<DbUpdateException>(() => other.SaveChangesAsync());

        Assert.Empty(w.Broadcaster.Sent);
    }

    [PostgresFact]
    public async Task InsideAnExplicitTransaction_BroadcastWaitsForTheCommit()
    {
        await using var w = await World.CreateAsync();
        await using var db = w.NewContext(withBroadcast: true);
        await using var transaction = await db.Database.BeginTransactionAsync();

        db.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "t", Message = "m" });
        await db.SaveChangesAsync();
        Assert.Empty(w.Broadcaster.Sent);                       // saved, but not committed yet

        await transaction.CommitAsync();
        Assert.Single(w.Broadcaster.Sent);
    }

    [PostgresFact]
    public async Task InsideAnExplicitTransaction_ARollbackBroadcastsNothing_AndPersistsNothing()
    {
        await using var w = await World.CreateAsync();
        await using var db = w.NewContext(withBroadcast: true);
        await using var transaction = await db.Database.BeginTransactionAsync();

        db.Notifications.Add(new Notification { UserId = w.PatientUser.Id, Title = "t", Message = "m" });
        await db.SaveChangesAsync();
        await transaction.RollbackAsync();

        Assert.Empty(w.Broadcaster.Sent);
        Assert.Equal(0, await w.TotalNotificationsAsync(w.NewContext()));
    }
}

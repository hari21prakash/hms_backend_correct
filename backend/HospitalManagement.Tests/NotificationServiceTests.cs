using HospitalManagement.Api.Controllers;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>Reading, paging, filtering, unread counts, read state and per-user isolation.</summary>
public class NotificationServiceTests
{
    private static async Task SeedAsync(World w, User user, int count, NotificationType type = NotificationType.General, bool read = false, int startMinute = 0)
    {
        for (var i = 0; i < count; i++)
        {
            w.Db.Notifications.Add(new Notification
            {
                UserId = user.Id, Type = type, Title = $"n{startMinute + i}", Message = "m", IsRead = read, ReadAt = read ? DateTime.UtcNow : null,
            });
            // AppDbContext stamps CreatedAt on insert, so save one by one to get a strictly increasing creation order.
            await w.Db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task Pagination_ReturnsNewestFirst_WithStableTotals()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 25);
        var service = w.Notifications();

        var first = await service.GetNotificationsAsync(w.PatientUser.Id, 1, 10, false, default);
        var second = await service.GetNotificationsAsync(w.PatientUser.Id, 2, 10, false, default);
        var third = await service.GetNotificationsAsync(w.PatientUser.Id, 3, 10, false, default);
        var beyond = await service.GetNotificationsAsync(w.PatientUser.Id, 4, 10, false, default);

        Assert.Equal(10, first.Notifications.Count);
        Assert.Equal(10, second.Notifications.Count);
        Assert.Equal(5, third.Notifications.Count);
        Assert.Empty(beyond.Notifications);
        Assert.All(new[] { first, second, third, beyond }, page => Assert.Equal(25, page.TotalCount));
        var all = first.Notifications.Concat(second.Notifications).Concat(third.Notifications).ToList();
        Assert.Equal(25, all.Select(n => n.Id).Distinct().Count());                       // no overlaps, no gaps
        Assert.Equal("n24", all.First().Title);
        Assert.Equal("n0", all.Last().Title);
    }

    [Fact]
    public async Task Filters_UnreadOnly_AndType_AndTheirCombination()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 3, NotificationType.AppointmentBooked);
        await SeedAsync(w, w.PatientUser, 2, NotificationType.AppointmentBooked, read: true, startMinute: 10);
        await SeedAsync(w, w.PatientUser, 4, NotificationType.PaymentReceived, startMinute: 20);
        var service = w.Notifications();

        Assert.Equal(9, (await service.GetNotificationsAsync(w.PatientUser.Id, 1, 50, false, default)).TotalCount);
        Assert.Equal(7, (await service.GetNotificationsAsync(w.PatientUser.Id, 1, 50, true, default)).TotalCount);
        Assert.Equal(5, (await service.GetNotificationsAsync(w.PatientUser.Id, 1, 50, false, NotificationType.AppointmentBooked, default)).TotalCount);
        Assert.Equal(3, (await service.GetNotificationsAsync(w.PatientUser.Id, 1, 50, true, NotificationType.AppointmentBooked, default)).TotalCount);
        Assert.Equal(0, (await service.GetNotificationsAsync(w.PatientUser.Id, 1, 50, false, NotificationType.LabResultAvailable, default)).TotalCount);
    }

    [Fact]
    public async Task UnreadCount_TracksReads_AndIsIndependentOfTheActiveFilter()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 5);
        var service = w.Notifications();
        Assert.Equal(5, await service.GetUnreadCountAsync(w.PatientUser.Id, default));

        var first = (await service.GetNotificationsAsync(w.PatientUser.Id, 1, 1, false, default)).Notifications.Single();
        var marked = await service.MarkNotificationAsReadAsync(first.Id, w.PatientUser.Id, default);

        Assert.True(marked.IsRead);
        Assert.NotNull(marked.ReadAt);
        Assert.Equal(4, await service.GetUnreadCountAsync(w.PatientUser.Id, default));
        var page = await service.GetNotificationsAsync(w.PatientUser.Id, 1, 10, false, NotificationType.PaymentReceived, default);
        Assert.Equal(4, page.UnreadCount);                                                // total unread, not "unread of this type"
    }

    [Fact]
    public async Task MarkingAsRead_IsIdempotent_AndKeepsTheOriginalReadTime()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 1);
        var service = w.Notifications();
        var id = (await service.GetNotificationsAsync(w.PatientUser.Id, 1, 1, false, default)).Notifications.Single().Id;

        var once = await service.MarkNotificationAsReadAsync(id, w.PatientUser.Id, default);
        var twice = await service.MarkNotificationAsReadAsync(id, w.PatientUser.Id, default);

        Assert.Equal(once.ReadAt, twice.ReadAt);
        Assert.Equal(0, await service.GetUnreadCountAsync(w.PatientUser.Id, default));
    }

    [Fact]
    public async Task MarkAllAsRead_AffectsOnlyTheCaller_AndReportsHowManyChanged()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 6);
        await SeedAsync(w, w.PatientUser, 2, read: true, startMinute: 50);
        await SeedAsync(w, w.DoctorUser, 3);
        var service = w.Notifications();

        var result = await service.MarkAllAsReadAsync(w.PatientUser.Id, default);

        Assert.Equal(6, result.MarkedCount);
        Assert.Equal(0, result.UnreadCount);
        Assert.Equal(0, await service.GetUnreadCountAsync(w.PatientUser.Id, default));
        Assert.Equal(3, await service.GetUnreadCountAsync(w.DoctorUser.Id, default));
        Assert.Equal(0, (await service.MarkAllAsReadAsync(w.PatientUser.Id, default)).MarkedCount);
    }

    [Fact]
    public async Task OneUser_CanNeverSeeOrChangeAnotherUsersNotifications()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 3);
        await SeedAsync(w, w.DoctorUser, 2, startMinute: 30);
        var service = w.Notifications();
        var doctorsId = (await service.GetNotificationsAsync(w.DoctorUser.Id, 1, 1, false, default)).Notifications.Single().Id;

        var patientsView = await service.GetNotificationsAsync(w.PatientUser.Id, 1, 50, false, default);
        Assert.Equal(3, patientsView.TotalCount);
        Assert.DoesNotContain(patientsView.Notifications, n => n.UserId == w.DoctorUser.Id);
        Assert.DoesNotContain(patientsView.Notifications, n => n.Id == doctorsId);

        await Assert.ThrowsAsync<NotFoundException>(() => service.MarkNotificationAsReadAsync(doctorsId, w.PatientUser.Id, default));   // 404, not 403: existence is not revealed
        Assert.Equal(2, await service.GetUnreadCountAsync(w.DoctorUser.Id, default));
    }

    // ---- controller level: the user id must come from the token, never from the request ----

    private static NotificationsController ControllerFor(World w, User user)
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim("permission", "dashboard.read"),
        ], "test"));
        return new NotificationsController(w.Notifications())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = principal } },
        };
    }

    [Fact]
    public async Task Controller_ServesTheCallersOwnNotificationsOnly()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 2);
        await SeedAsync(w, w.DoctorUser, 5, startMinute: 30);

        var ok = Assert.IsType<OkObjectResult>(await ControllerFor(w, w.PatientUser).GetPage(false, null, 1, 10, default));
        var body = Assert.IsType<ApiResponse<NotificationPageDto>>(ok.Value);
        Assert.Equal(2, body.Data!.TotalCount);

        var count = Assert.IsType<OkObjectResult>(await ControllerFor(w, w.DoctorUser).GetUnreadCount(default));
        Assert.Equal(5, Assert.IsType<ApiResponse<int>>(count.Value).Data);
    }

    [Fact]
    public async Task Controller_RejectsInvalidPaging()
    {
        await using var w = await World.CreateAsync();
        var controller = ControllerFor(w, w.PatientUser);

        Assert.IsType<BadRequestObjectResult>(await controller.GetPage(false, null, 0, 10, default));
        Assert.IsType<BadRequestObjectResult>(await controller.GetPage(false, null, 1, 0, default));
        Assert.IsType<BadRequestObjectResult>(await controller.GetPage(false, null, 1, 101, default));
    }

    [Fact]
    public async Task Controller_MarkAll_ChangesOnlyTheCaller()
    {
        await using var w = await World.CreateAsync();
        await SeedAsync(w, w.PatientUser, 2);
        await SeedAsync(w, w.DoctorUser, 2, startMinute: 30);

        var ok = Assert.IsType<OkObjectResult>(await ControllerFor(w, w.PatientUser).MarkAllAsRead(default));
        Assert.Equal(2, Assert.IsType<ApiResponse<NotificationReadAllResultDto>>(ok.Value).Data!.MarkedCount);
        Assert.Equal(2, await w.Notifications().GetUnreadCountAsync(w.DoctorUser.Id, default));
    }

    [Fact]
    public async Task Controller_WithoutAUserClaim_IsUnauthorized()
    {
        await using var w = await World.CreateAsync();
        var controller = new NotificationsController(w.Notifications())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => controller.GetUnreadCount(default));
    }
}

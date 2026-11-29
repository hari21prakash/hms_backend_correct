using System.Reflection;
using HospitalManagement.Api.Controllers;
using HospitalManagement.Api.Data;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace HospitalManagement.Tests;

public sealed class RecordingEmailQueue : IEmailQueue
{
    public List<EmailMessage> Messages { get; } = new();
    public bool Accept { get; set; } = true;

    public bool TryEnqueue(EmailMessage message)
    {
        if (!Accept) return false;
        Messages.Add(message);
        return true;
    }
}

/// <summary>Forgot password for every account: the request, the reset, and everything that must NOT happen.</summary>
public class PasswordResetTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private const string BaseUrl = "https://hms.example.test";
    private const string OldPassword = "OldPassword-123!";
    private const string NewPassword = "Brand-new-Password-456!";

    private sealed class Rig : IAsyncDisposable
    {
        public required AppDbContext Db { get; init; }
        public required PasswordResetService Service { get; init; }
        public required AuthService Auth { get; init; }
        public required RecordingEmailQueue Queue { get; init; }
        public required ManualTimeProvider Clock { get; init; }
        public ValueTask DisposeAsync() => Db.DisposeAsync();
    }

    private static async Task<Rig> NewRigAsync(PasswordResetOptions? options = null)
    {
        var db = await TestSupport.CreateSeededContextAsync();
        var clock = new ManualTimeProvider(DateTimeOffset.UtcNow);
        var queue = new RecordingEmailQueue();
        return new Rig
        {
            Db = db, Queue = queue, Clock = clock, Auth = TestSupport.CreateAuthService(db),
            Service = new PasswordResetService(db, queue, Options.Create(options ?? new PasswordResetOptions { ResetPageBaseUrl = BaseUrl }), clock),
        };
    }

    private static async Task<User> AddUserAsync(AppDbContext db, string email, string role, bool active = true)
    {
        var roleRow = await db.Roles.SingleAsync(candidate => candidate.Name == role);
        var user = new User
        {
            Id = Guid.NewGuid(), Email = email, PasswordHash = BCrypt.Net.BCrypt.HashPassword(OldPassword), FirstName = "Test", LastName = role,
            RoleId = roleRow.Id, IsActive = active,
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    /// <summary>The token a person would get by opening the link in the e-mail (the part after #t=).</summary>
    private static string TokenFrom(EmailMessage message)
    {
        var line = message.TextBody.Split(Environment.NewLine).Single(candidate => candidate.Contains("/reset-password#t="));
        return line[(line.IndexOf("#t=", StringComparison.Ordinal) + 3)..];
    }

    private static ResetPasswordRequest Reset(string token, string password = NewPassword, string? confirm = null) =>
        new() { Token = token, NewPassword = password, ConfirmPassword = confirm ?? password };

    private static Task<int> AuditCountAsync(AppDbContext db, string action) => db.AuditLogs.CountAsync(entry => entry.Action == action);

    // ------------------------------------------------------------------------------------------------ requesting a link
    [Fact]
    public async Task UnknownAndInactiveAddresses_SendNothing_ChangeNothing_AndDoNotFail()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "inactive@hospital.test", "Doctor", active: false);

        await rig.Service.RequestResetAsync("nobody@hospital.test", "10.0.0.1", Ct);
        await rig.Service.RequestResetAsync("inactive@hospital.test", "10.0.0.1", Ct);

        Assert.Empty(rig.Queue.Messages);
        Assert.All(await rig.Db.Users.AsNoTracking().ToListAsync(), user => Assert.Null(user.PasswordResetTokenHash));
        Assert.Equal(0, await AuditCountAsync(rig.Db, "PasswordResetRequested"));
    }

    [Theory]
    [InlineData("Patient", "/login")]
    [InlineData("Doctor", "/staff/login")]
    [InlineData("Receptionist", "/staff/login")]
    public async Task ActiveAccounts_GetOneEmailWithAOneTimeLink_AndOnlyTheHashIsStored(string role, string loginPath)
    {
        await using var rig = await NewRigAsync();
        var user = await AddUserAsync(rig.Db, "alice@hospital.test", role);

        await rig.Service.RequestResetAsync("  Alice@Hospital.TEST ", "10.0.0.1", Ct);        // case and spaces do not matter

        var message = Assert.Single(rig.Queue.Messages);
        Assert.Equal("alice@hospital.test", message.To);
        Assert.Contains("Reset your", message.Subject);
        Assert.Contains($"{BaseUrl}/reset-password#t=", message.TextBody);                      // built from configuration, token in the fragment
        Assert.DoesNotContain("reset-password?", message.TextBody);                             // never in the query string (which servers log)
        Assert.Contains($"{BaseUrl}{loginPath}", message.TextBody);                             // and it names the right sign-in page for this account

        var token = TokenFrom(message);
        Assert.True(token.Length >= 43);                                                        // 32 random bytes, base64url
        var stored = await rig.Db.Users.AsNoTracking().SingleAsync(candidate => candidate.Id == user.Id);
        Assert.Equal(64, stored.PasswordResetTokenHash!.Length);
        Assert.DoesNotContain(token, stored.PasswordResetTokenHash);                            // the token itself is not stored
        Assert.NotEqual(token, stored.PasswordResetTokenHash);
        Assert.InRange((stored.PasswordResetExpiresAt!.Value - rig.Clock.GetUtcNow().UtcDateTime).TotalMinutes, 29.9, 30.1);
        Assert.Equal(1, await AuditCountAsync(rig.Db, "PasswordResetRequested"));
        Assert.DoesNotContain(token, (await rig.Db.AuditLogs.AsNoTracking().Select(entry => entry.Description).ToListAsync()).Single());
    }

    [Fact]
    public async Task ARepeatRequestInsideTheCooldown_SendsNothing_AndKeepsTheFirstLinkWorking()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");
        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);
        rig.Clock.Advance(TimeSpan.FromSeconds(20));

        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);                   // someone mashing the button, or flooding the inbox

        var message = Assert.Single(rig.Queue.Messages);
        Assert.Equal(1, await AuditCountAsync(rig.Db, "PasswordResetRequested"));
        await rig.Service.ResetAsync(Reset(TokenFrom(message)), null, Ct);                       // the first link still works
    }

    [Fact]
    public async Task ARequestAfterTheCooldown_ReplacesTheLink_SoOnlyTheNewestOneWorks()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");
        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);
        rig.Clock.Advance(TimeSpan.FromSeconds(61));
        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);

        Assert.Equal(2, rig.Queue.Messages.Count);
        var oldToken = TokenFrom(rig.Queue.Messages[0]);
        var newToken = TokenFrom(rig.Queue.Messages[1]);
        Assert.NotEqual(oldToken, newToken);
        await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(oldToken), null, Ct));
        await rig.Service.ResetAsync(Reset(newToken), null, Ct);
    }

    [Fact]
    public async Task WithoutAConfiguredWebAddress_NoEmailIsSentAndNoTokenIsStored()
    {
        await using var rig = await NewRigAsync(new PasswordResetOptions { ResetPageBaseUrl = null });
        var user = await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");

        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);

        Assert.Empty(rig.Queue.Messages);
        Assert.Null((await rig.Db.Users.AsNoTracking().SingleAsync(candidate => candidate.Id == user.Id)).PasswordResetTokenHash);
    }

    [Fact]
    public async Task AFullEmailQueue_DoesNotMakeTheRequestFail()
    {
        await using var rig = await NewRigAsync();
        rig.Queue.Accept = false;
        await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");
        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);                   // same neutral outcome for the caller
    }

    // ------------------------------------------------------------------------------------------------ resetting
    [Fact]
    public async Task Reset_SetsThePassword_SignsEveryDeviceOut_AndTheLinkCannotBeUsedAgain()
    {
        await using var rig = await NewRigAsync();
        var user = await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");
        var existingSession = await rig.Auth.LoginPatientAsync(new LoginRequest { Email = "alice@hospital.test", Password = OldPassword }, "10.0.0.9", Ct);
        await rig.Service.RequestResetAsync("alice@hospital.test", "10.0.0.1", Ct);
        var token = TokenFrom(Assert.Single(rig.Queue.Messages));

        var result = await rig.Service.ResetAsync(Reset(token), "10.0.0.1", Ct);

        Assert.Equal("patient", result.Portal);
        var saved = await rig.Db.Users.AsNoTracking().SingleAsync(candidate => candidate.Id == user.Id);
        Assert.True(BCrypt.Net.BCrypt.Verify(NewPassword, saved.PasswordHash));
        Assert.Null(saved.PasswordResetTokenHash);                                               // spent
        Assert.Null(saved.PasswordResetExpiresAt);
        Assert.All(await rig.Db.RefreshTokens.AsNoTracking().Where(refresh => refresh.UserId == user.Id).ToListAsync(), refresh => Assert.NotNull(refresh.RevokedAt));
        await Assert.ThrowsAsync<UnauthorizedAppException>(() => rig.Auth.RefreshAsync(existingSession.RefreshToken, null, Ct));   // the old session cannot continue
        Assert.Equal(1, await AuditCountAsync(rig.Db, "PasswordReset"));

        await Assert.ThrowsAsync<UnauthorizedAppException>(() => rig.Auth.LoginPatientAsync(new LoginRequest { Email = "alice@hospital.test", Password = OldPassword }, null, Ct));
        var signedIn = await rig.Auth.LoginPatientAsync(new LoginRequest { Email = "alice@hospital.test", Password = NewPassword }, null, Ct);
        Assert.Equal("alice@hospital.test", signedIn.Response.User.Email);

        var reuse = await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(token, "Another-Password-789!"), null, Ct));
        Assert.Contains("invalid or has expired", reuse.Message);
        Assert.True(BCrypt.Net.BCrypt.Verify(NewPassword, (await rig.Db.Users.AsNoTracking().SingleAsync(candidate => candidate.Id == user.Id)).PasswordHash));
    }

    [Fact]
    public async Task StaffAccounts_ResetThroughTheSameFlow_AndAreSentToTheStaffLogin()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "dr.who@hospital.test", "Doctor");
        await rig.Service.RequestResetAsync("dr.who@hospital.test", null, Ct);

        var result = await rig.Service.ResetAsync(Reset(TokenFrom(Assert.Single(rig.Queue.Messages))), null, Ct);

        Assert.Equal("staff", result.Portal);
        var session = await rig.Auth.LoginStaffAsync(new StaffLoginRequest { Role = "Doctor", Email = "dr.who@hospital.test", Password = NewPassword }, null, Ct);
        Assert.Equal("Doctor", session.Response.User.Role);
    }

    [Fact]
    public async Task EachLinkResetsOnlyItsOwnAccount()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "a@hospital.test", "Doctor");
        var b = await AddUserAsync(rig.Db, "b@hospital.test", "Doctor");
        await rig.Service.RequestResetAsync("a@hospital.test", null, Ct);
        await rig.Service.RequestResetAsync("b@hospital.test", null, Ct);

        await rig.Service.ResetAsync(Reset(TokenFrom(rig.Queue.Messages.Single(message => message.To == "a@hospital.test"))), null, Ct);

        var untouched = await rig.Db.Users.AsNoTracking().SingleAsync(candidate => candidate.Id == b.Id);
        Assert.True(BCrypt.Net.BCrypt.Verify(OldPassword, untouched.PasswordHash));              // B's password did not change
        Assert.NotNull(untouched.PasswordResetTokenHash);                                          // and B's own link is still pending
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("not-a-real-token")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")]
    public async Task BadTokens_AreRefusedWithTheSameMessage(string token)
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");
        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);

        var error = await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(token), null, Ct));
        Assert.Contains("invalid or has expired", error.Message);
    }

    [Fact]
    public async Task AnOverlongToken_IsRefused()
    {
        await using var rig = await NewRigAsync();
        await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(new string('x', 500)), null, Ct));
    }

    [Fact]
    public async Task AnExpiredLink_IsRefused_AndAnAccountDisabledMeanwhileCannotBeReset()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "late@hospital.test", "Patient");
        var disabled = await AddUserAsync(rig.Db, "disabled@hospital.test", "Patient");
        await rig.Service.RequestResetAsync("late@hospital.test", null, Ct);
        await rig.Service.RequestResetAsync("disabled@hospital.test", null, Ct);
        var lateToken = TokenFrom(rig.Queue.Messages.Single(message => message.To == "late@hospital.test"));
        var disabledToken = TokenFrom(rig.Queue.Messages.Single(message => message.To == "disabled@hospital.test"));

        disabled.IsActive = false;                                                                // an administrator deactivates the account
        await rig.Db.SaveChangesAsync();
        rig.Clock.Advance(TimeSpan.FromMinutes(29));
        await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(disabledToken), null, Ct));

        rig.Clock.Advance(TimeSpan.FromMinutes(2));                                                // 31 minutes after the request
        await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(lateToken), null, Ct));
    }

    [Fact]
    public async Task ALinkIsStillValidJustBeforeItExpires()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");
        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);
        rig.Clock.Advance(TimeSpan.FromMinutes(29));
        await rig.Service.ResetAsync(Reset(TokenFrom(Assert.Single(rig.Queue.Messages))), null, Ct);
    }

    [Fact]
    public async Task PasswordRulesApply_AndAWeakPasswordDoesNotSpendTheLink()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "alice@hospital.test", "Patient");
        await rig.Service.RequestResetAsync("alice@hospital.test", null, Ct);
        var token = TokenFrom(Assert.Single(rig.Queue.Messages));

        await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(token, "short"), null, Ct));                       // under 12
        await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(token, new string('a', 73)), null, Ct));            // over 72 bytes
        await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(token, NewPassword, "different-confirmation"), null, Ct));
        var same = await Assert.ThrowsAsync<RequestValidationException>(() => rig.Service.ResetAsync(Reset(token, OldPassword), null, Ct));         // unchanged
        Assert.Contains("different from your current", same.Message);

        await rig.Service.ResetAsync(Reset(token), null, Ct);                                      // the same link still works with a good password
    }

    // ------------------------------------------------------------------------------------------------ the HTTP surface
    [Fact]
    public async Task TheEndpointGivesTheSameAnswer_WhetherOrNotTheAccountExists()
    {
        await using var rig = await NewRigAsync();
        await AddUserAsync(rig.Db, "real@hospital.test", "Doctor");
        var controller = new PasswordResetController(rig.Service) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

        var known = Assert.IsType<OkObjectResult>(await controller.ForgotPassword(new ForgotPasswordRequest { Email = "real@hospital.test" }, Ct));
        var unknown = Assert.IsType<OkObjectResult>(await controller.ForgotPassword(new ForgotPasswordRequest { Email = "ghost@hospital.test" }, Ct));

        Assert.Equal(StatusCodes.Status200OK, known.StatusCode);
        Assert.Equal(known.StatusCode, unknown.StatusCode);
        var knownBody = Assert.IsType<ApiResponse>(known.Value);
        var unknownBody = Assert.IsType<ApiResponse>(unknown.Value);
        Assert.Equal(knownBody.Message, unknownBody.Message);
        Assert.Equal(PasswordResetController.NeutralMessage, knownBody.Message);
        Assert.Single(rig.Queue.Messages);                                                         // yet only the real account got an e-mail
    }

    [Theory]
    [InlineData(nameof(PasswordResetController.ForgotPassword), PasswordResetRateLimits.Request)]
    [InlineData(nameof(PasswordResetController.ResetPassword), PasswordResetRateLimits.Confirm)]
    public void TheEndpointsAreAnonymous_ButRateLimited(string action, string policy)
    {
        var method = typeof(PasswordResetController).GetMethod(action)!;
        Assert.NotNull(method.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal(policy, method.GetCustomAttribute<EnableRateLimitingAttribute>()!.PolicyName);
    }

    [Fact]
    public async Task TheDatabaseModelHasAUniqueIndexOnlyOverRowsThatHaveAToken()
    {
        await using var db = await TestSupport.CreateSeededContextAsync();
        var index = db.Model.FindEntityType(typeof(User))!.GetIndexes().Single(candidate => candidate.Properties.Single().Name == nameof(User.PasswordResetTokenHash));
        Assert.True(index.IsUnique);
        Assert.Contains("IS NOT NULL", index.GetFilter());
        Assert.Equal(64, db.Model.FindEntityType(typeof(User))!.FindProperty(nameof(User.PasswordResetTokenHash))!.GetMaxLength());
    }

    // ------------------------------------------------------------------------------------------------ options, queue, sender
    [Fact]
    public void Options_ValidateTheWebAddress_AndClampTheTimes()
    {
        Assert.Equal("https://hms.example.com", new PasswordResetOptions { ResetPageBaseUrl = "https://hms.example.com/" }.BaseUrl);
        Assert.Equal("https://hms.example.com/app", new PasswordResetOptions { ResetPageBaseUrl = " https://hms.example.com/app/?x=1#y " }.BaseUrl);
        Assert.Equal("http://localhost:5173", new PasswordResetOptions { ResetPageBaseUrl = "http://localhost:5173" }.BaseUrl);
        Assert.Null(new PasswordResetOptions { ResetPageBaseUrl = "javascript:alert(1)" }.BaseUrl);
        Assert.Null(new PasswordResetOptions { ResetPageBaseUrl = "ftp://example.com" }.BaseUrl);
        Assert.Null(new PasswordResetOptions { ResetPageBaseUrl = "hms.example.com" }.BaseUrl);
        Assert.Null(new PasswordResetOptions { ResetPageBaseUrl = "  " }.BaseUrl);

        Assert.Equal(TimeSpan.FromMinutes(30), new PasswordResetOptions().TokenLifetime);
        Assert.Equal(TimeSpan.FromMinutes(30), new PasswordResetOptions { TokenMinutes = 1 }.TokenLifetime);        // a typo cannot make links last seconds...
        Assert.Equal(TimeSpan.FromMinutes(30), new PasswordResetOptions { TokenMinutes = 100_000 }.TokenLifetime);  // ...or weeks
        Assert.Equal(TimeSpan.FromMinutes(60), new PasswordResetOptions { TokenMinutes = 60 }.TokenLifetime);
        Assert.Equal(TimeSpan.FromSeconds(60), new PasswordResetOptions { CooldownSeconds = -5 }.RequestCooldown);
    }

    [Fact]
    public async Task TheEmailQueue_IsBounded_AndKeepsOrder()
    {
        var queue = new ChannelEmailQueue();
        for (var i = 0; i < ChannelEmailQueue.Capacity; i++) Assert.True(queue.TryEnqueue(new EmailMessage($"u{i}@x.test", "s", "b")));
        Assert.False(queue.TryEnqueue(new EmailMessage("overflow@x.test", "s", "b")));              // refuses instead of growing without limit
        Assert.True(queue.Reader.TryRead(out var first));
        Assert.Equal("u0@x.test", first!.To);
        Assert.True(queue.TryEnqueue(new EmailMessage("again@x.test", "s", "b")));                   // room again
        await Task.CompletedTask;
    }

    [Fact]
    public void TheResetLink_IsOnlyLoggedInDevelopment()
    {
        var message = new EmailMessage("alice@hospital.test", "Reset", $"open {BaseUrl}/reset-password#t=SECRET-TOKEN");

        var development = new ListLogger<LoggingEmailSender>();
        new LoggingEmailSender(new FakeEnvironment(Environments.Development), development).SendAsync(message, Ct).GetAwaiter().GetResult();
        Assert.Contains(development.Lines, line => line.Contains("SECRET-TOKEN"));                   // so the flow can be tried without a mail server

        var production = new ListLogger<LoggingEmailSender>();
        new LoggingEmailSender(new FakeEnvironment(Environments.Production), production).SendAsync(message, Ct).GetAwaiter().GetResult();
        Assert.DoesNotContain(production.Lines, line => line.Contains("SECRET-TOKEN"));              // a working reset link never reaches production logs
        Assert.DoesNotContain(production.Lines, line => line.Contains("alice@hospital.test"));       // not even the full address
        Assert.Contains(production.Lines, line => line.Contains("NOT sent"));
    }

    [Theory]
    [InlineData("alice@hospital.test", "a***@hospital.test")]
    [InlineData("a@hospital.test", "***")]
    [InlineData("nonsense", "***")]
    public void AddressesAreMaskedInLogs(string address, string expected) => Assert.Equal(expected, LoggingEmailSender.Mask(address));

    private sealed class FakeEnvironment(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "Tests";
        public string ContentRootPath { get; set; } = string.Empty;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class ListLogger<T> : ILogger<T>
    {
        public List<string> Lines { get; } = new();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Add(formatter(state, exception));
    }
}

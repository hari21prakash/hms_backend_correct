# Forgot password (patients and every staff role)

Every sign-in page has a **Forgot your password?** link: `/login` (patients) and `/staff/login` (doctors, nurses, reception, pharmacy, lab, accounts, admins, ambulance drivers and provider administrators). Both lead to one recovery page, because the account is identified by its e-mail address, not by the page it was started from.

## The flow

1. **Request.** `/forgot-password` asks for the e-mail address and calls `POST /api/auth/forgot-password`. The answer is **always the same** ("If an account exists for that e-mail address, we have sent a link..."), whether or not the address has an account, so the form cannot be used to find out who has one.
2. **E-mail.** An active account is sent a link `https://<your web app>/reset-password#t=<token>`. The e-mail also names the right sign-in page for that account (patient or staff).
3. **Choose a password.** The link opens `/reset-password`, which reads the token, removes it from the address bar, and asks for a new password (12 to 72 bytes, entered twice, as at sign-up). It calls `POST /api/auth/reset-password`.
4. **Sign in.** The person is sent to the right login page with a "password updated" message. **Nobody is signed in automatically.**

## Security properties

| Property | How |
|---|---|
| No account discovery | One neutral answer; unknown, inactive and rate-limited-by-cooldown requests do nothing and answer identically. E-mail is sent by a background queue, so the response time does not reveal whether a message was sent. |
| Unguessable token | 256 random bits (`RandomNumberGenerator`). |
| Token never stored | Only its SHA-256 hash is saved (`Users.PasswordResetTokenHash`), like refresh tokens. A database leak does not hand out working links. |
| Short-lived, single use | Expires after `PasswordReset:TokenMinutes` (30). Cleared the moment it is used. |
| Only the newest link works | A new request replaces the token. |
| Not in logs or Referer headers | The token is in the URL **fragment** (`#t=`), which browsers never send to a server; the page also removes it from the address bar. |
| Link cannot be poisoned | The link is built from `PasswordReset:ResetPageBaseUrl` (or the first `Cors:AllowedOrigins` entry), **never** from the request's `Host` or `Origin` headers. |
| Old sessions die | Resetting revokes every refresh token of the account, so every device must sign in again. Already-issued access tokens expire on their own (`Jwt:AccessTokenMinutes`, 15). |
| Brute force and flooding | Per-IP rate limits (5 requests and 10 resets per 15 minutes, `RateLimiting:PasswordResetRequestsPerFifteenMinutes` / `...ConfirmationsPerFifteenMinutes`) plus one e-mail per account per minute (`PasswordReset:CooldownSeconds`). |
| Audit trail | `PasswordResetRequested` and `PasswordReset` entries in the audit log (user, e-mail, role, IP). The token is never written to the audit log or to production logs. |
| Same rules as sign-up | 12 to 72 UTF-8 bytes; the new password may not equal the current one. A weak password does not use up the link. |

Known, accepted limits: access tokens already issued stay valid for up to 15 minutes after a reset; two simultaneous resets with the same link both succeed (the last password wins; this needs the mailbox, so it is not an attack path); a disabled account cannot reset (an administrator must re-enable it first).

## Settings you must provide

**E-mail delivery is not optional in production.** Until SMTP is configured, no reset e-mail leaves the server. In **Development** the full message, including the link, is written to the API console so the flow can be tried without a mail server. In **any other environment** nothing with the link is ever logged: only a masked warning.

```jsonc
// appsettings / environment variables (Email__Host, Email__Port, ...)
"Email": {
  "Host": "smtp.example.com",     // empty = e-mail not configured
  "Port": 587,
  "UseSsl": true,
  "Username": "...",
  "Password": "...",               // keep secrets in environment variables or a secret store, not in git
  "FromAddress": "no-reply@your-hospital.example",
  "FromName": "Hospital Management System"
},
"PasswordReset": {
  "TokenMinutes": 30,
  "CooldownSeconds": 60,
  "ResetPageBaseUrl": "https://hms.your-hospital.example"   // the PUBLIC address of the web app
}
```

If `ResetPageBaseUrl` is empty the first `Cors:AllowedOrigins` entry is used. Set it explicitly in production.

## Database

Migration `20261128090000_AddPasswordReset` adds two **nullable** columns (`PasswordResetTokenHash`, `PasswordResetExpiresAt`) and a unique index (only over rows that have a token) to `Users`. Nothing is dropped or rewritten and existing users are unaffected. A review script is in `docs/migrations/20261128090000_AddPasswordReset.sql`; compare it with `dotnet ef migrations script` before applying anything. It must be applied **after** the three ambulance migrations.

## Try it locally

```powershell
cd backend\HospitalManagement.Api
dotnet ef database update          # applies the new migration to YOUR local database
dotnet run                         # Development: reset links are written to this console
cd frontend
npm run dev
```

1. Open http://localhost:5173/login, click **Forgot your password?**, enter a registered e-mail.
2. In the API console find the line starting `E-mail is not configured, so this message was NOT sent` and open the `http://localhost:5173/reset-password#t=...` link from it.
3. Choose a new password; you land on the right login page. Repeat from `/staff/login` with a staff account.
4. Things to check: an unknown e-mail shows the same confirmation but prints nothing; opening the same link twice fails the second time; a second request within a minute sends nothing; after a reset the old session on another browser is signed out.

## Files

Backend: `Controllers/PasswordResetController.cs`, `Services/PasswordResetService.cs`, `Services/PasswordResetOptions.cs`, `Services/EmailInfrastructure.cs` (sender, queue, background dispatcher), `Interfaces/IPasswordResetService.cs`, DTOs in `DTOs/AuthDtos.cs`, `Models/Identity.cs` + `Data/Configurations/IdentityConfigurations.cs` (columns, index), the migration, `Program.cs` (registration, rate limits), `appsettings.json`.
Frontend: `pages/ForgotPasswordPage.tsx`, `pages/ResetPasswordPage.tsx`, the links and notice in `pages/LoginPage.tsx` and `pages/StaffLoginPage.tsx`, routes, `services/authService.ts`, `utils/passwordReset.ts`.

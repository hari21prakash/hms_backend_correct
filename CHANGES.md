# Fixes applied

## Root cause of "Prescriptions page not opening / Something went wrong"
`PrescriptionsPage` (and `LaboratoryPage`) formatted `prescribedAt` / `orderedAt` with
`new Date(`${value}T12:00:00`)`. Those backend fields are full `DateTime` values
(e.g. `2026-11-08T10:15:00Z`), so the string became `...ZT12:00:00` -> `Invalid Date` ->
`Intl.DateTimeFormat.format()` threw `RangeError: Invalid time value` while rendering,
which tripped the app-wide error boundary.

## Changes (frontend only)
- `utils/formatters.ts`: new crash-proof `formatSafeDate` / `formatSafeTime` / `parseDateValue`
  (handle date-only, date-time, null and invalid values; show an em dash instead of throwing).
- Prescriptions, Laboratory, Appointments, Consultations, Admissions, Nursing, Billing,
  Notifications, Audit and Reports pages now use the shared safe formatters.
- `AppErrorBoundary`: can now reset on navigation (`resetKey`) and render inline. `MainLayout`
  wraps the page outlet in it, so a single page failure no longer blanks the whole app or
  persists after you navigate away; the sidebar stays usable.
- `RouteGuards` / `MainLayout`: null-safe `permissions?.includes(...)`.
- `constants/env.ts`: removed stray `console.log`.
- Dashboard, Reports and Billing used USD while Pharmacy used INR; all now use the shared
  `formatMoney` (INR default).

## Not changed
Backend code was reviewed (routes, permissions, RBAC seeding, prescription service, sequences,
migrations) and no defects were found, so it is untouched.

---

# Separate staff and patient login portals

| Portal | URL | Who | Sign-in fields |
|---|---|---|---|
| Patient | `/login` | Patients | Email, password (+ "Create an account") |
| Staff | `/staff/login` | Super Admin, Hospital Admin, Doctor, Nurse, Receptionist, Pharmacist, Lab Technician, Accountant | **Role**, work email, password |

## Backend (enforced on the server, not just in the UI)
- `POST /api/auth/staff-login` (email, password, role): rejects Patient accounts, and rejects the
  sign-in if the selected role does not match the role assigned to the account.
- `POST /api/auth/patient-login` (email, password): accepts only accounts with the Patient role.
- The old shared `POST /api/auth/login` was removed so neither portal can be bypassed.
- The role/portal check runs only AFTER the password is verified, so the specific error messages
  cannot be used to find out which e-mail addresses exist. Wrong e-mail/password always returns the
  same generic message.
- Files: `AuthController.cs`, `AuthService.cs`, `IAuthService.cs`, `AuthDtos.cs`.

## Frontend
- New `StaffLoginPage` (role dropdown with a description of each role, show/hide password) and a
  redesigned patient `LoginPage`, sharing `components/AuthShell.tsx`. Each links to the other.
- No self-registration on the staff page (staff accounts are created by an administrator under
  User accounts). Patient registration stays on the patient side.
- Sign-out and expired sessions return people to the correct portal (`utils/portal.ts`).
- Staff roles list lives in `constants/roles.ts`; names must match the backend `RbacSeeder` roles.

## Existing default admin
The bootstrap admin from `appsettings.Development.json` (admin@hms.local) is the Super Admin, so sign in
at `/staff/login` with role **Super Admin**.

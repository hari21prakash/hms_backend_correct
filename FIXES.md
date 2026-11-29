# Fixes applied

## Main bug: patient created by sign-up – details not shown
Root causes (all fixed):
1. **Sign-up only collected name/e-mail/phone.** DOB, gender, address, emergency contact stayed empty and there was
   *no screen or endpoint* to view or complete them. Now: sign-up accepts optional date of birth + gender, and a new
   **My profile** page (`/my-profile`, patient role only) shows and edits every detail.
2. **API returned only a partial record.** `PatientListItemDto` had no address, blood group, postal code, emergency
   contact or insurance. It now returns the full record (+ `hasPortalAccount`) through ONE shared projection.
3. **Patients page was open to the Patient role** (no permission guard) and called `/patients`, which needs
   `patients.read` → a 403 error. Route is now guarded with `patients.read`.
4. **Accounts without a patient record** (created before auto-creation) got a 404 on `/patients/me`.
   `GET /patients/me` now creates the missing record on first access (`GetOrCreateForUserAsync`, race-safe).
5. **Session lost on new tab / reload** – the app only tried the refresh cookie when a token was in sessionStorage.
   It now always tries the HttpOnly refresh cookie.

## Other fixes
* New `PUT /api/patients/me` (patient edits own profile; id taken from the JWT, never from the client).
* New `PUT /api/patients/{id}` (staff, `patients.manage` – the permission existed but nothing used it).
* Patient search is now case-insensitive and also matches full name and e-mail.
* DOB shown one day early in some time zones (`new Date('yyyy-MM-dd')` is UTC) – fixed.
* Future date-of-birth rejected at sign-up.
* Dashboard for patients shows contact/DOB and a "complete your profile" prompt.
* `.env.example` contained a real-looking DB password – replaced by a placeholder.
* 5 new unit tests in `PatientServiceTests.cs`.

## No database migration needed
Only code/DTO changes; the schema is unchanged.

## Verification
* Frontend: `npx tsc --noEmit` passes.
* Backend: compiled successfully against the project's own EF Core / Npgsql / JWT assemblies.
* NOT run: the xUnit tests and the live app (no NuGet/PostgreSQL in my sandbox). Please run
  `dotnet test` and sign up a new patient to confirm on your machine.

## Still recommended (not changed)
* Rotate the DB password that was in `.env.example` (`hari2109`) if it is used anywhere real.
* Patient role only has `dashboard.read`; patients still cannot see their own appointments/prescriptions/invoices –
  that needs "my …" endpoints per module.

---

# Ambulance module audit and fixes

## Bugs fixed
1. **`AmbulanceDispatchService.LinkPatientAsync` - wrong error for an unknown patient.** The "already linked to a different
   patient" conflict was checked *before* the patient was looked up, so a non-existent patient id on an already-linked
   request returned 409 instead of 404. The patient is now validated first. The service was wrong; the test was right.
2. **`NotificationSecurityTests` - role count.** The ambulance module added 2 roles (Ambulance Driver, Ambulance Provider
   Admin) that deliberately do not hold `dashboard.read`. The test now asserts 11 roles, that the 9 business roles can use
   notifications, and that the 2 ambulance roles cannot read notifications, cancel appointments or record lab results.
   (Changing `9` to `11` alone would still have failed, because the test required every role to read notifications.)
3. **Duplicate test helper** `RecordingBroadcaster` (compile error CS0101): ambulance helper renamed to
   `RecordingAmbulanceBroadcaster`.
4. **GPS on insecure origins.** Browsers report GPS on plain `http://<ip>` as "permission denied". The driver page and the
   public location picker now say GPS needs https/localhost instead of pointing at browser settings.

See `docs/VERIFICATION.md` for commands, PostgreSQL test execution and backup/migration steps.

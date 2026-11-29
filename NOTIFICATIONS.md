# Notification system

Event-driven, persisted, per-user, real-time (SignalR) with a polling fallback.

## How it works

| Concern | Implementation |
|---|---|
| **Creation** | Business services call `INotificationPublisher.Stage*()` which only **adds** `Notification` rows to the caller's `DbContext`. The service's own `SaveChangesAsync` then writes business data and notifications in **one transaction**: a failed or rejected operation leaves no notification. Validation errors throw *before* anything is staged. |
| **Recipients** | `NotificationRecipientResolver` maps business relationships (patient's portal account, booked doctor, department nurses, role members) to user ids. Only **active** users whose role holds `dashboard.read` are eligible. The actor never notifies themselves. |
| **Duplicates** | Every notification has a `DedupKey` (e.g. `appointment:{id}:booked`). The publisher skips recipients that already have the key (committed or staged); a **unique partial index** `(UserId, DedupKey)` is the last line of defence. Scheduler jobs absorb a lost race and retry. |
| **Derived alerts** | `NotificationAlertService` (low stock after dispense / write-off, medicine expiry, appointment reminders) runs after the stock transaction and on a schedule (`NotificationSchedulerService`, every `Notifications:ScanIntervalMinutes`, default 15). Idempotent. |
| **Real-time** | `NotificationBroadcastInterceptor` pushes **after commit** (also waits for an explicit transaction to commit, discards on rollback) to `Clients.User(userId)` via `SignalRNotificationBroadcaster`. User id = JWT `sub`. Push failures never fail a request. |
| **Security** | JWT required on every endpoint and on the hub (`[HasPermission("dashboard.read")]`); the token may be sent as `access_token` query string **only** for `/hubs/notifications`. Every query is scoped to the caller's id from the token; other users' ids return 404. The hub has no client-callable methods. |
| **Frontend** | `NotificationsProvider` (one SignalR connection per signed-in user, polling 30 s while disconnected / 120 s as safety net, paused when the tab is hidden) → `NotificationBell` (badge, latest 8, mark all read) and `NotificationsPage` (all/unread, type filter, pagination, loading/empty/error, live refresh). Navigation only when the user holds the target page's read permission. |

## Event → recipient matrix (all nine roles)

Legend: ● receives, ○ never. "(not actor)" = excluded when they performed the action.

| Event (type) | Trigger | Super Admin | Hospital Admin | Doctor | Nurse | Receptionist | Pharmacist | Lab Tech | Accountant | Patient |
|---|---|---|---|---|---|---|---|---|---|---|
| Appointment booked (`AppointmentBooked`) | `POST /appointments` | ○ | ○ | ● booked doctor | ● same department | ○ | ○ | ○ | ○ | ● own |
| Appointment cancelled (`AppointmentCancelled`) | `POST /appointments/{id}/cancel` *(new)* | ○ | ○ | ● booked doctor (not actor) | ● same department | ● (not actor) | ○ | ○ | ○ | ● own |
| Appointment reminder (`AppointmentReminder`) | scheduler, start within 24 h, Scheduled/Confirmed | ○ | ○ | ● booked doctor | ○ | ○ | ○ | ○ | ○ | ● own |
| Prescription created (`PrescriptionCreated`) | `POST /prescriptions` | ○ | ○ | ○ | ○ | ○ | ● all | ○ | ○ | ● own |
| Lab order created (`LabOrderCreated`) | `POST /laboratory` | ○ | ○ | ○ | ○ | ○ | ○ | ● all | ○ | ○ |
| Lab result available (`LabResultAvailable`) | `POST /laboratory/{id}/result` *(new)* | ○ | ○ | ● ordering doctor | ○ | ○ | ○ | ○ | ○ | ● own |
| Invoice created (`InvoiceCreated`) | `POST /billing/invoices` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● all (not actor) | ● own |
| Payment received (`PaymentReceived`) | `POST /billing/payments` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● all (not actor) | ● own |
| Low stock (`LowMedicineStock`) | after dispense / write-off; scheduler | ● | ● | ○ | ○ | ○ | ● | ○ | ○ | ○ |
| Expiring soon / expired (`MedicineExpiringSoon`, `MedicineExpired`) | scheduler (90-day horizon; stock on hand) | ● | ● | ○ | ○ | ○ | ● | ○ | ○ | ○ |

Notes
* "own" = the patient whose `Patient.UserId` is the signed-in portal account. Patients without a portal account are skipped without error.
* Under the **seeded RBAC**, `appointments.manage` = Super Admin, Hospital Admin, Doctor, Receptionist; `laboratory.manage` = Super Admin, Hospital Admin, Lab Technician (so doctors cannot place lab orders, and lab orders are placed by admins or technicians).
* Low-stock rule: at most one *unread* alert per medicine and person; a new one is raised the next day only after the previous was read and stock is still at/below the reorder level. Expired batches are excluded from usable stock.
* Roles are matched by name, so renaming a seeded role changes who is notified.

## APIs

Existing (unchanged contract; new optional parameter only): 
* `GET /api/notifications?unreadOnly&type&page&pageSize` — **`type` is new and optional**
* `POST /api/notifications/{id}/read`, `GET /api/notifications/unread-count`

New:
* `POST /api/notifications/read-all` → `{ markedCount, unreadCount }` (`dashboard.read`)
* `POST /api/appointments/{id}/cancel` `{ reason? }` (`appointments.manage`) — needed because no cancellation operation existed
* `POST /api/laboratory/{id}/result` `{ resultValue, unit?, isAbnormal, remarks? }` (`laboratory.manage`) — needed because no result operation existed
* SignalR hub `/hubs/notifications`, server → client event `notificationReceived` (JSON, enums as strings)

## Database

Migration `20261101090000_NotificationDedupKey` is purely additive: nullable `Notifications.DedupKey varchar(200)` + partial unique index `(UserId, DedupKey) WHERE DedupKey IS NOT NULL`. Existing rows are untouched. Apply with `dotnet ef database update`.

## Configuration

```json
"Notifications": { "SchedulerEnabled": true, "ScanIntervalMinutes": 15 }
```
Behind a reverse proxy / on several instances: enable WebSocket support; with more than one API instance add a SignalR backplane (e.g. Redis) – otherwise pushes only reach clients connected to the instance that handled the request (polling still delivers everything).

## Tests

* `backend/HospitalManagement.Tests/Notification*Tests.cs` — recipients for all nine roles, duplicates, persistence, atomicity/rollback, unread/read/pagination/isolation, broadcast-after-commit, security wiring, migration upgrade. Tests marked `[PostgresFact]` need `HMS_TEST_POSTGRES="Host=localhost;Port=5432;Username=postgres;Password=…"` (they create and drop their own databases) and are *skipped* otherwise.
* `frontend`: `npm test` (Vitest) — bell, context (real-time + polling fallback), page, navigation permissions for all roles.
* `tests/e2e/notifications.e2e.mjs` — real API + PostgreSQL + SignalR clients (see header comment).

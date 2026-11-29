# Ambulance management, emergency booking and live GPS tracking

An integrated module of the Hospital Management System: public emergency booking, hospital and external-provider
fleets, a dispatch desk, a driver mobile website, and live browser-GPS tracking. It reuses the existing JWT login, RBAC,
`ApiResponse` envelope, SignalR infrastructure and the Emergency Patient Registration module.

## Screens and routes

| Route | Who | Purpose |
|-------|-----|---------|
| `/ambulance/request` | **Public** (no login) | Book an ambulance: GPS or map-tap location, address, emergency type, injured count, optional name/phone. |
| `/ambulance/track/:requestNumber#t=<token>` | **Public** with the secret link | Live status, vehicle, ETA estimate, map, last GPS update time. |
| `/ambulance-dispatch` | `ambulances.requests.read` | Incoming requests, nearest available ambulances, assign, cancel/reject, link patient, live map. |
| `/ambulances` | `ambulances.read` | Fleet list, filters, register/edit, availability, drivers, GPS map. |
| `/ambulance-providers` | `ambulances.manage` | External providers: register, approve/reject/suspend, vehicles, drivers. |
| `/driver/ambulance` | `ambulances.driver.status` | Mobile page: accept/decline, start trip, arrived, picked up, complete, GPS status. |

## Who signs in where

| Person | Sign-in page | Role to choose | Lands on |
|--------|--------------|----------------|----------|
| Public caller | none (public) | n/a | `/ambulance/request`, `/ambulance/track/...` |
| Ambulance driver | `/staff/login` | **Ambulance Driver** | `/driver/ambulance` |
| Provider administrator | `/staff/login` | **Ambulance Provider Admin** | `/ambulances` |
| Dispatcher / admin | `/staff/login` | Receptionist, Hospital Admin, Super Admin | dashboard, `/ambulance-dispatch` |
| Patient | `/login` (patient portal) | n/a | patient dashboard. Staff accounts are refused here. |

A signed-out visitor who opens `/driver/ambulance`, `/ambulances`, `/ambulance-dispatch` or `/ambulance-providers` is sent to the **staff** login, not the patient login. Drivers and provider administrators have no dashboard permission, so `/` forwards them to their own screen.

## End-to-end flow

1. **Set up (admin).** Ambulances -> *Register ambulance*. Open *Driver* on it and create a driver login (role *Ambulance Driver*), then assign it.
   An ambulance without a driver is never dispatched.
2. **External provider (optional).** Ambulance providers -> *Register provider* (add the provider administrator login in the same step).
   The provider starts **Pending**. A hospital administrator **approves** it. Only then can its vehicles be assigned. The provider administrator
   signs in, registers vehicles and creates its drivers, and can only ever see its own organisation.
3. **Public booking.** Anyone opens `/ambulance/request`, taps *Get my current location* (or taps the map), submits. They receive a request number
   and a **secret tracking link**. Keep the link: the number alone cannot open tracking.
4. **Dispatch.** The request appears live on `/ambulance-dispatch`. Staff pick an available ambulance (nearest first) and *Assign*.
5. **Driver.** The driver's page shows the assignment: *Accept*, *Start trip* (GPS starts), *I have arrived*, *Patient picked up*, *Complete trip* (GPS stops).
6. **Live tracking.** Positions flow driver -> API -> SignalR -> public tracking page and dispatch map.
7. **Patient.** After pick-up, dispatch uses *Link patient*: either *Register new emergency patient* (the existing Emergency Registration dialog, then
   the new patient is linked) or search and link an existing patient (avoids duplicates). Then *Mark completed*.

## GPS-assisted driver workflow

The driver confirms only what GPS cannot know. Arrival is detected by the **server** from the GPS fixes it has stored; the browser never reports "I have arrived" by itself.

| Situation | Driver action | Recorded by |
|-----------|---------------|-------------|
| New assignment | **Accept assignment** (also starts the trip and GPS tracking) | driver |
| Travelling to the patient | nothing | |
| Arrived at the patient | nothing (the screen then offers the next button) | **GPS**: `Arrived`, method `Auto` |
| Patient on board | **Confirm patient picked up** | driver |
| Travelling to the hospital | nothing | |
| Arrived at the hospital | nothing | **GPS**: request `AtHospital`, method `Auto` |
| Patient handed over | **Confirm patient handover** (completes the trip, frees the ambulance) | driver |

No new statuses exist. "Arrived at the hospital" is the request status `AtHospital` while the assignment stays `PickedUp`; GPS alone never completes a trip.

**How arrival is decided** (`Services/Geofence.cs`, run on every stored GPS fix): the newest fix and an unbroken run of earlier fixes must all be (1) at most `MaxAccuracyMeters` inaccurate, (2) inside the radius and (3) free of impossible jumps, and the run must last at least `DwellSeconds`. A poor fix, leaving the zone, or a teleporting fix restarts the dwell. Time is the server's receipt time. Each stage only looks at fixes from that stage (the hospital check ignores fixes from the way to the patient). A per-driver lock and the status check make a repeated or overlapping GPS post unable to record an arrival twice.

**Manual fallback.** The driver screen shows "I am at the patient" / "I am at the hospital" only when GPS is not working (denied, unavailable, offline, stale, not delivering), the accuracy is too low, the server cannot detect that arrival (hospital not configured), or the driver is within 300 m of the destination. Manual arrivals are recorded as method `Manual`. Endpoints: `POST /api/ambulance-drivers/arrived` (pickup) and `POST /api/ambulance-drivers/hospital-arrived` (hospital). The older `start-trip` endpoint still works for assignments accepted before this change.

### Two routes to the same step: driver, dispatch and GPS

Every step can be reached by more than one route. All routes call the **same** backend rules (`Services/AmbulanceTripSteps.cs`), under one lock per request (`AmbulanceGates`), so a step is recorded **once**: the first valid confirmation wins and a late second one changes nothing.

| Step | GPS | Driver (fallback) | Dispatch desk |
|------|-----|-------------------|---------------|
| Arrived at the patient | detected (`Auto`) | **I am at the patient** (`Manual`) | n/a |
| Patient on board | never (GPS cannot see it) | **Confirm patient picked up** | **Confirm patient picked up** (needs the ambulance to have arrived) |
| Arrived at the hospital | detected (`Auto`) | **I am at the hospital** (`Manual`) | n/a |
| Patient handed over (completes the trip, frees the ambulance) | never | **Confirm patient handover** | **Confirm patient handover** |

* **Who and when** are stored on the assignment: `PickupConfirmedSource` (`Driver` or `Dispatcher`), user id and name, and the same for the handover. The time is `PickedUpAt` / `CompletedAt`. The request's status history also keeps the user (foreign-keyed) and a note such as "Pick-up confirmed by dispatch (Hana Admin)".
* **Races are harmless**: GPS first then a late manual tap, dispatch first then the driver's tap, or both at the same instant, record one transition. A genuine repeat by the same actor is still refused (HTTP 409).
* **Never invalid**: pick-up needs status `Arrived`; handover needs `PickedUp`; a completed trip accepts nothing further, and the ambulance is released only by the handover.
* The dispatch desk endpoints are `POST /api/ambulance-dispatch/requests/{id}/confirm-pickup` and `/confirm-handover`. They require `ambulances.requests.manage` (Receptionist and the admin roles) and hospital staff (never provider-linked users); the server enforces both, the buttons are only hidden for convenience.
* The dashboard shows a **Waiting for confirmation** list, a **Trip progress** list on the open request (each step marked GPS, Manual (driver), Driver or Dispatch with the person's name and the time), and updates live through the existing SignalR events.

### Settings (`AmbulanceAutomation`, appsettings or `AmbulanceAutomation__Name` environment variables)

| Setting | Default | Meaning |
|---------|---------|---------|
| `Enabled` | `true` | `false` = the driver confirms every step by hand |
| `PickupRadiusMeters` | `100` | geofence around the patient pickup point |
| `HospitalRadiusMeters` | `150` | geofence around the hospital |
| `MaxAccuracyMeters` | `50` | fixes less accurate than this never count |
| `DwellSeconds` | `15` | time the ambulance must stay inside with good fixes |
| `MaxPlausibleSpeedKmh` | `200` | a jump implying a higher speed is treated as a GPS glitch |
| `HospitalName`, `HospitalLatitude`, `HospitalLongitude` | empty | the destination. The HMS serves one hospital and a request stores no destination, so it is configured here. **Without coordinates hospital arrival is manual.** Changes apply to the next GPS fix. |

Invalid values (zero, negative, NaN) fall back to the defaults, so a typo cannot disable the checks. With the 7 second upload interval, expect arrival to be recorded roughly 15 to 21 seconds after the ambulance enters the zone.

### Database

Two additive migrations, applied in this order. `20261122090000_AddAmbulanceAutoArrival` adds nine **nullable** columns to `AmbulanceAssignments` (`ArrivalMethod`, `ArrivedLatitude/Longitude/AccuracyMeters`, `HospitalArrivedAt`, `HospitalArrivalMethod`, `HospitalArrivedLatitude/Longitude/AccuracyMeters`). Nothing is dropped or rewritten. `20261123090000_AddAmbulanceTripConfirmation` adds six more (`PickupConfirmedSource/ByUserId/ByName`, `HandoverConfirmedSource/ByUserId/ByName`). Nothing is dropped or rewritten, and existing rows keep NULL. Scripts for review are in `docs/migrations/` (one per migration); compare them with `dotnet ef migrations script` before applying anything.

### Browser limits

This is a web app, so GPS only runs while the page is open and the screen is on. Browsers may pause location when the tab is hidden or the phone sleeps; the page asks for a wake lock, warns when it is in the background, and re-arms GPS when it is visible again. Closing the browser stops tracking and arrival detection. Reliable background tracking needs a native Android app (a foreground location service) and is a separate phase.

## Status model

Request: `Requested -> Accepted -> Assigned -> Dispatched -> Arrived -> PatientPickedUp -> AtHospital -> Completed`, plus `Cancelled` (until pick-up) and
`Rejected` (before assignment). A driver declining sends the request back to `Accepted`. Invalid jumps return `409`.

Ambulance: `Available`, `Reserved` (assigned), `Dispatched` (trip started), `OnTrip` (patient on board), `OutOfService`.
Staff can set only `Available`/`OutOfService`; the other three are driven by the workflow. Every change is recorded in `AmbulanceStatusHistories`
with the acting user and the server timestamp.

## API

All responses use the existing `ApiResponse` envelope. `Authorization: Bearer <access token>` is required unless marked public.

### Public (rate limited per client IP)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/ambulance-requests` | Body: `latitude, longitude, address, emergencyType, injuredCount, requesterName?, contactPhone?, description?`. Returns `requestNumber`, one-time `trackingToken`, `trackingPath` (`/ambulance/track/<n>#t=<token>`). `Cache-Control: no-store`. |
| GET | `/api/ambulance-requests/track/{requestNumber}` | Header `X-Tracking-Token: <token>`. Wrong token and unknown number return the **same** `404`. |

### Fleet - `ambulances.read` / `ambulances.manage`

| Method | Path | Permission |
|--------|------|-----------|
| GET | `/api/ambulances?status=&type=&ownerType=&providerId=&search=` | `ambulances.read` |
| GET | `/api/ambulances/{id}` | `ambulances.read` |
| GET | `/api/ambulances/available?requestId=` | `ambulances.read` (dispatchable only, nearest first) |
| POST / PUT | `/api/ambulances` , `/api/ambulances/{id}` | `ambulances.manage` |
| PATCH | `/api/ambulances/{id}/availability` | `ambulances.manage` (`Available` or `OutOfService`) |
| PATCH | `/api/ambulances/{id}/driver` | `ambulances.manage` |
| GET / POST | `/api/ambulances/drivers` | `ambulances.manage` (hospital drivers) |

### Providers

| Method | Path | Permission |
|--------|------|-----------|
| GET | `/api/ambulance-providers` | `ambulances.providers.manage` (all) or `ambulances.manage` (own provider only) |
| POST | `/api/ambulance-providers` | `ambulances.providers.manage` |
| PUT | `/api/ambulance-providers/{id}` | `providers.manage`, or the provider's own administrator |
| PATCH | `/api/ambulance-providers/{id}/approval` | `ambulances.providers.manage`. Body `{ decision: Approve|Reject|Suspend|Reinstate, reason? }` (reason required for reject/suspend) |
| GET / POST | `/api/ambulance-providers/{id}/drivers` | as above |

### Dispatch (hospital staff only)

| Method | Path | Permission |
|--------|------|-----------|
| GET | `/api/ambulance-dispatch/requests?open=true` , `/requests/{id}` | `ambulances.requests.read` |
| POST | `/requests/{id}/assign` `{ ambulanceId }` | `ambulances.dispatch` |
| POST | `/requests/{id}/accept`, `/reject`, `/cancel`, `/complete` | `ambulances.requests.manage` (reject/cancel need `{ reason }`) |
| POST | `/requests/{id}/link-patient` `{ patientId }` | `ambulances.requests.manage` |
| GET | `/api/ambulance-dispatch/active`, `/fleet` | `ambulances.dispatch` |

GPS coordinates and driver details are included **only** for callers holding `ambulances.tracking.read` / fleet access.

### Driver (acts only on the signed-in driver's own assignment; no id is accepted)

| Method | Path | Permission |
|--------|------|-----------|
| GET | `/api/ambulance-drivers/my-assignment` | `ambulances.driver.status` |
| POST | `/accept`, `/decline`, `/start-trip`, `/arrived`, `/patient-picked-up`, `/complete` | `ambulances.driver.status` |
| POST | `/api/ambulance-drivers/location` | `ambulances.driver.location` |

`POST /location` body: `latitude, longitude, accuracyMeters?, speedKmh?, heading?, clientTimestamp?`. Accepted only while the trip is under way.
The server stores its **own** receive time. Responses: `{ accepted: true }`, or `{ accepted: false, reason: "throttled" | "stale" }`.

## Real-time (SignalR)

| Hub | Who | Groups |
|-----|-----|--------|
| `/hubs/ambulance-tracking` | public | `Subscribe(requestNumber, token)` joins **one** request's group. No method lists or follows other ambulances. Failures are generic; 8 attempts per connection. Events: `trackingUpdated`, `locationUpdated`, `ambulanceArrived`. |
| `/hubs/ambulance-dispatch` | JWT + `ambulances.dispatch` or `ambulances.requests.read` | `ambulance-dispatch` (requests, assignments, availability); plus `ambulance-dispatch-tracking` (live GPS) only with `ambulances.tracking.read`. Provider administrators are refused. |

The existing `/hubs/notifications` is untouched.

## Roles and permissions

New permissions: `ambulances.read`, `.manage`, `.dispatch`, `.requests.read`, `.requests.manage`, `.tracking.read`, `.providers.manage`,
`.driver.location`, `.driver.status`. New roles: **Ambulance Driver** (driver permissions only) and **Ambulance Provider Admin**
(`read`, `manage`, `tracking.read`; confined to their provider). **Receptionist** (emergency desk) receives
`read`, `requests.read`, `requests.manage`, `dispatch`, `tracking.read`. Hospital Admin / Super Admin receive all. Doctors, nurses, pharmacists,
lab technicians, accountants and patients receive none. Defaults are granted once, so changes on the Roles page are never overwritten.

## Database and migration

Migration `AddAmbulanceManagementAndTracking` (additive: 7 tables + 1 sequence; no existing table is changed or dropped).

Tables: `AmbulanceProviders`, `AmbulanceProviderUsers`, `Ambulances`, `AmbulanceRequests`, `AmbulanceAssignments`, `AmbulanceLocationHistories`,
`AmbulanceStatusHistories`. Highlights: unique vehicle numbers and request numbers; unique partial indexes
`UX_AmbulanceAssignments_RequestId_Active` and `..._AmbulanceId_Active` (**no double dispatch**); one ambulance per driver; coordinate range
`CHECK`s; hospital-vs-external ownership `CHECK`; provider reviewer `CHECK`; every foreign key is `Restrict` so history and GPS are never deleted.

```powershell
cd backend\HospitalManagement.Api

dotnet ef migrations list                                   # AddAmbulanceManagementAndTracking should be pending
dotnet ef migrations has-pending-model-changes              # must report no changes
dotnet ef migrations script EmergencyPatientRegistration AddAmbulanceManagementAndTracking -o ambulance-up.sql   # review it
dotnet ef database update                                   # apply (use the DIRECT Neon connection string, not the pooled one)
```

Roll back (drops ONLY the new ambulance tables and sequence - back up first with `pg_dump`):

```powershell
dotnet ef migrations script AddAmbulanceManagementAndTracking EmergencyPatientRegistration -o ambulance-down.sql   # review it
dotnet ef database update EmergencyPatientRegistration
```

Migrations are **never** applied automatically at startup. Restart the API after the update so the new roles/permissions are seeded.

## Configuration

| Setting | Default | Meaning |
|---------|---------|---------|
| `ForwardedHeaders:Enabled` | `true` | Reads the real client IP and scheme from `X-Forwarded-*` (needed for per-IP rate limits behind Render/nginx). Set `false` if the API is exposed directly to the internet without a proxy. |
| `RateLimiting:AmbulanceBookingPerTenMinutes` | `6` | Public bookings per IP per 10 minutes. |
| `RateLimiting:AmbulanceTrackingPerMinute` | `120` | Public tracking requests per IP per minute. |
| `Cors:AllowedOrigins` | existing | Must include the site that serves `/ambulance/request` (needed for SignalR with credentials). |

Environment variables use `__`, for example `RateLimiting__AmbulanceBookingPerTenMinutes=10`.

Frontend: nothing new. `VITE_API_URL` is used as before (hubs are derived from it). `frontend/public/_redirects` (`/*  /index.html  200`) is required on
Netlify so that public deep links such as `/ambulance/track/...` open the app.

**Browser GPS needs HTTPS** (browsers refuse geolocation on plain `http://` except `localhost`).

## Security notes

* Tracking token: 256 random bits (OS CSPRNG), base64url; only its SHA-256 hash is stored; compared in constant time; sent in a header and kept in
  the URL **fragment** (never reaches servers, proxies or logs). A wrong token and an unknown request number give the same `404`.
* Public responses contain no driver name/phone, no requester or patient data, and no other ambulance.
* Driver endpoints take no ids; the acting user always comes from the JWT; a driver can only touch their own active assignment.
* Provider ownership and the "hospital staff only" dispatch rule are enforced in the services, not only in the UI.
* GPS is validated (range, NaN/Infinity, accuracy, speed, heading), stamped with the server clock, throttled, and old buffered fixes are discarded.
* Every ambulance action writes an audit row (`AuditLogs`) with the user, role and IP.

## Known limits

* Browser background GPS is not guaranteed: the driver page warns, requests a screen wake-lock where supported, and shows **stale / offline /
  not delivering** instead of "live".
* There is no road-routing engine: "route" on the public page is the GPS trail, and the ETA is a straight-line **estimate**.
* Rate limiting is in memory per API instance (fine for one instance; use a shared limiter if you scale out). There is no CAPTCHA.
* SignalR runs in-process (one instance). Clients fall back to polling (15-20 s) when the live connection is blocked.
* Linking does not merge duplicate patient records; it links one existing patient to the request.

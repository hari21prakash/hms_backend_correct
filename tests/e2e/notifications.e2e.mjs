// End-to-end check of the notification system against a RUNNING API (real HTTP, real JWT, real SignalR over WebSockets).
//
//   API_URL=http://localhost:5080 ADMIN_EMAIL=admin@hms.test ADMIN_PASSWORD='<16+ chars>' \
//   DOCTOR_EMAIL=doctor@hospital.local DOCTOR_PASSWORD='<password of the doctor account>' \
//   node notifications.e2e.mjs
//
// Preconditions: a fresh/test database with SeedDemoData=true (demo doctor + lab tests), a BootstrapAdmin, and
// Notifications__ScanIntervalMinutes=1 (for the reminder check). It creates its own users and records; do NOT run it
// against production data.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const signalR = require(process.env.SIGNALR_PATH ?? '@microsoft/signalr');

const API = process.env.API_URL ?? 'http://localhost:5080';
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
const DOCTOR = { email: process.env.DOCTOR_EMAIL ?? 'doctor@hospital.local', password: process.env.DOCTOR_PASSWORD };
const PASSWORD = 'Str0ng-Passw0rd!2026';
const RUN = Date.now().toString(36);

let passed = 0; const failures = [];
const check = (name, condition, detail = '') => { if (condition) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name} ${detail}`); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(100); } return false; }

async function http(method, path, token, body) {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch { /* no body */ }
  return { status: res.status, body: json, data: json?.data };
}
const login = async (path, payload) => { const r = await http('POST', path, null, payload); if (r.status !== 200) throw new Error(`login failed ${path} ${r.status} ${JSON.stringify(r.body)}`); return r.data; };

class Live {
  constructor(name, token) { this.name = name; this.events = []; this.token = token;
    this.conn = new signalR.HubConnectionBuilder().withUrl(`${API}/hubs/notifications`, { accessTokenFactory: () => token }).configureLogging(signalR.LogLevel.None).build();
    this.conn.on('notificationReceived', (n) => this.events.push(n)); }
  start() { return this.conn.start(); }
  types() { return this.events.map((e) => e.type).sort(); }
  has(type) { return this.events.some((e) => e.type === type); }
}
const tomorrow = (n = 1) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

console.log('== setup');
const admin = await login('/api/auth/staff-login', { ...ADMIN, role: 'Super Admin' });
const A = admin.accessToken;
const mkStaff = async (role, tag) => { const email = `${tag}.${RUN}@e2e.test`; const r = await http('POST', '/api/users', A, { firstName: tag, lastName: 'E2E', email, password: PASSWORD, confirmPassword: PASSWORD, role }); if (r.status >= 300) throw new Error(`create ${role}: ${r.status} ${JSON.stringify(r.body)}`); return { email, ...(await login('/api/auth/staff-login', { email, password: PASSWORD, role })) }; };
const recA = await mkStaff('Receptionist', 'recA'), recB = await mkStaff('Receptionist', 'recB');
const pharm = await mkStaff('Pharmacist', 'pharm'), lab = await mkStaff('Lab Technician', 'lab');
const accA = await mkStaff('Accountant', 'accA'), accB = await mkStaff('Accountant', 'accB');
const hosp = await mkStaff('Hospital Admin', 'hadmin');
const docLogin = await login('/api/auth/staff-login', { ...DOCTOR, role: 'Doctor' });

const reg = async (tag) => { const email = `${tag}.${RUN}@e2e.test`; const r = await http('POST', '/api/auth/register', null, { firstName: tag, lastName: 'Patient', email, phoneNumber: '5550100', password: PASSWORD, confirmPassword: PASSWORD }); if (r.status >= 300) throw new Error(`register ${r.status} ${JSON.stringify(r.body)}`); return { email, ...(await login('/api/auth/patient-login', { email, password: PASSWORD })) }; };
const pat = await reg('pat'), stranger = await reg('stranger');
const patMe = (await http('GET', '/api/patients/me', pat.accessToken)).data;
const lookup = (await http('GET', '/api/appointments/lookup', recA.accessToken)).data;
const doctorId = lookup.doctors[0].id;
const labTestId = (await http('GET', '/api/laboratory/lookup', docLogin.accessToken)).data.tests[0].id;
console.log(`  patient ${patMe.patientNumber}, doctor ${lookup.doctors[0].fullName}`);

console.log('== authentication of the hub and the REST endpoints');
check('GET /notifications without a token -> 401', (await http('GET', '/api/notifications')).status === 401);
check('POST /notifications/read-all without a token -> 401', (await http('POST', '/api/notifications/read-all')).status === 401);
const pre = await fetch(`${API}/hubs/notifications/negotiate?negotiateVersion=1`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,x-signalr-user-agent,content-type' } });
check('CORS preflight for the hub negotiate request allows the frontend origin with credentials', pre.status === 204 && pre.headers.get('access-control-allow-origin') === 'http://localhost:5173' && pre.headers.get('access-control-allow-credentials') === 'true');
const evil = await fetch(`${API}/hubs/notifications/negotiate?negotiateVersion=1`, { method: 'OPTIONS', headers: { Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST' } });
check('CORS preflight from another origin is not allowed', !evil.headers.get('access-control-allow-origin'));
let hubRejected = false; try { const c = new signalR.HubConnectionBuilder().withUrl(`${API}/hubs/notifications`).configureLogging(signalR.LogLevel.None).build(); await c.start(); await c.stop(); } catch { hubRejected = true; }
check('SignalR hub rejects an unauthenticated connection', hubRejected);
let hubBadToken = false; try { const c = new signalR.HubConnectionBuilder().withUrl(`${API}/hubs/notifications`, { accessTokenFactory: () => 'not.a.jwt' }).configureLogging(signalR.LogLevel.None).build(); await c.start(); await c.stop(); } catch { hubBadToken = true; }
check('SignalR hub rejects a forged token', hubBadToken);

const live = { patient: new Live('patient', pat.accessToken), doctor: new Live('doctor', docLogin.accessToken), pharm: new Live('pharm', pharm.accessToken), lab: new Live('lab', lab.accessToken),
  accB: new Live('accB', accB.accessToken), accA: new Live('accA', accA.accessToken), recA: new Live('recA', recA.accessToken), recB: new Live('recB', recB.accessToken), hosp: new Live('hosp', hosp.accessToken), stranger: new Live('stranger', stranger.accessToken) };
await Promise.all(Object.values(live).map((l) => l.start()));
check('authenticated users connect to the hub (10 connections)', Object.values(live).every((l) => l.conn.state === 'Connected'));

console.log('== appointments');
const book = await http('POST', '/api/appointments', recA.accessToken, { patientId: patMe.id, doctorId, appointmentDate: tomorrow(3), startTime: '09:00:00', endTime: '09:30:00', type: 'Consultation', reason: 'E2E' });
check('receptionist books an appointment (201)', book.status === 201, JSON.stringify(book.body));
const apptId = book.data?.id;
check('patient receives AppointmentBooked live', await until(() => live.patient.has('AppointmentBooked')));
check('doctor receives AppointmentBooked live', await until(() => live.doctor.has('AppointmentBooked')));
await sleep(500);
check('actor (receptionist A), strangers and other roles receive nothing', ['recA', 'recB', 'pharm', 'lab', 'accA', 'accB', 'hosp', 'stranger'].every((k) => live[k].events.length === 0), JSON.stringify(Object.fromEntries(Object.entries(live).map(([k, v]) => [k, v.types()]))));
const evt = live.patient.events.find((e) => e.type === 'AppointmentBooked');
check('pushed payload is the persisted notification (id, entity link, unread)', !!evt && evt.relatedEntityName === 'Appointment' && evt.relatedEntityId === apptId && evt.isRead === false && !!evt.id);

console.log('== REST: list, unread count, pagination, isolation');
let pl = (await http('GET', '/api/notifications?page=1&pageSize=10', pat.accessToken)).data;
check('REST list agrees with the push (persisted)', pl.totalCount === 1 && pl.unreadCount === 1 && pl.notifications[0].id === evt.id);
check('unread-count endpoint', (await http('GET', '/api/notifications/unread-count', pat.accessToken)).data === 1);
check('invalid paging -> 400', (await http('GET', '/api/notifications?page=0', pat.accessToken)).status === 400 && (await http('GET', '/api/notifications?pageSize=500', pat.accessToken)).status === 400);
check('invalid type filter -> 400', (await http('GET', '/api/notifications?type=Nope', pat.accessToken)).status === 400);
const doctorsNote = (await http('GET', '/api/notifications', docLogin.accessToken)).data.notifications[0];
check("another user's notification id -> 404 on mark-read (existence not revealed)", (await http('POST', `/api/notifications/${doctorsNote.id}/read`, pat.accessToken)).status === 404);
check("the doctor's notification is still unread", (await http('GET', '/api/notifications?unreadOnly=true', docLogin.accessToken)).data.notifications.some((n) => n.id === doctorsNote.id));
check('stranger sees an empty inbox', (await http('GET', '/api/notifications', stranger.accessToken)).data.totalCount === 0);
const marked = await http('POST', `/api/notifications/${evt.id}/read`, pat.accessToken);
check('own notification can be marked read', marked.status === 200 && marked.data.isRead === true && !!marked.data.readAt);
check('unread count drops to 0', (await http('GET', '/api/notifications/unread-count', pat.accessToken)).data === 0);

console.log('== cancellation');
check('patient cannot cancel (403)', (await http('POST', `/api/appointments/${apptId}/cancel`, pat.accessToken, { reason: 'x' })).status === 403);
check('lab technician cannot cancel (403)', (await http('POST', `/api/appointments/${apptId}/cancel`, lab.accessToken, { reason: 'x' })).status === 403);
const cancel = await http('POST', `/api/appointments/${apptId}/cancel`, recA.accessToken, { reason: 'E2E cancel' });
check('receptionist cancels (200)', cancel.status === 200 && cancel.data.status === 'Cancelled', JSON.stringify(cancel.body));
check('patient + doctor + OTHER receptionist receive AppointmentCancelled live', await until(() => live.patient.has('AppointmentCancelled') && live.doctor.has('AppointmentCancelled') && live.recB.has('AppointmentCancelled')));
check('the cancelling receptionist is not notified', !live.recA.has('AppointmentCancelled'));
const before = (await http('GET', '/api/notifications', pat.accessToken)).data.totalCount;
check('cancelling twice -> 409 and no duplicate notification', (await http('POST', `/api/appointments/${apptId}/cancel`, recA.accessToken, {})).status === 409 && (await http('GET', '/api/notifications', pat.accessToken)).data.totalCount === before);

console.log('== pharmacy, prescriptions');
const med = (await http('POST', '/api/pharmacy/medicines', pharm.accessToken, { name: `Med-${RUN}`, category: 'Analgesic', strength: '500 mg', form: 'Tablet', reorderLevel: 10 })).data;
const batch = (await http('POST', '/api/pharmacy/batches', pharm.accessToken, { medicineId: med.id, batchNumber: `B-${RUN}`, expiryDate: tomorrow(400), purchasePrice: 1, sellingPrice: 2, quantity: 12 })).data;
check('stock received', !!batch?.id);
const rx = await http('POST', '/api/prescriptions', docLogin.accessToken, { patientId: patMe.id, doctorId, items: [{ medicineId: med.id, dosage: '1 tab', frequency: 'Daily', route: 'Oral', durationDays: 3, quantity: 3 }] });
check('doctor creates a prescription (201)', rx.status === 201, JSON.stringify(rx.body));
check('patient and pharmacist receive PrescriptionCreated live', await until(() => live.patient.has('PrescriptionCreated') && live.pharm.has('PrescriptionCreated')));
check('accountant / lab tech / stranger do not', !live.accA.has('PrescriptionCreated') && !live.lab.has('PrescriptionCreated') && !live.stranger.has('PrescriptionCreated'));
const adj = await http('POST', `/api/pharmacy/batches/${batch.id}/adjustments`, pharm.accessToken, { type: 'WriteOff', quantity: 6, reason: 'E2E damaged' });
check('write-off below the reorder level succeeds', adj.status === 200, JSON.stringify(adj.body));
check('pharmacist + hospital admin receive LowMedicineStock live', await until(() => live.pharm.has('LowMedicineStock') && live.hosp.has('LowMedicineStock')));
check('patient does not receive pharmacy alerts', !live.patient.has('LowMedicineStock'));

console.log('== laboratory');
const order = await http('POST', '/api/laboratory', hosp.accessToken, { patientId: patMe.id, doctorId, labTestId, priority: 'Urgent' });
check('hospital admin places a lab order (201) - doctors hold no laboratory.manage in the seeded RBAC', order.status === 201, JSON.stringify(order.body));
check('lab technician receives LabOrderCreated live; patient does not (yet)', await until(() => live.lab.has('LabOrderCreated')) && !live.patient.has('LabOrderCreated') && !live.patient.has('LabResultAvailable'));
check('receptionist cannot record a result (403)', (await http('POST', `/api/laboratory/${order.data.id}/result`, recA.accessToken, { resultValue: '1' })).status === 403);
check('empty result value -> 400', (await http('POST', `/api/laboratory/${order.data.id}/result`, lab.accessToken, { resultValue: '' })).status === 400);
const res = await http('POST', `/api/laboratory/${order.data.id}/result`, lab.accessToken, { resultValue: '13.5', unit: 'g/dL', isAbnormal: false });
check('lab technician records the result (200)', res.status === 200 && res.data.status === 'Completed', JSON.stringify(res.body));
check('patient and ordering doctor receive LabResultAvailable live', await until(() => live.patient.has('LabResultAvailable') && live.doctor.has('LabResultAvailable')));
check('second result -> 409', (await http('POST', `/api/laboratory/${order.data.id}/result`, lab.accessToken, { resultValue: '2' })).status === 409);

console.log('== billing');
const inv = await http('POST', '/api/billing/invoices', accA.accessToken, { patientId: patMe.id, items: [{ itemType: 'Consultation', description: 'Consultation', quantity: 1, unitPrice: 100 }] });
check('accountant creates an invoice (201)', inv.status === 201, JSON.stringify(inv.body));
check('patient and the OTHER accountant receive InvoiceCreated live', await until(() => live.patient.has('InvoiceCreated') && live.accB.has('InvoiceCreated')));
check('the issuing accountant is not notified', !live.accA.has('InvoiceCreated'));
const patientCountBefore = (await http('GET', '/api/notifications', pat.accessToken)).data.totalCount;
const bad = await http('POST', '/api/billing/invoices', accA.accessToken, { patientId: patMe.id, discountAmount: 9999, items: [{ itemType: 'Consultation', description: 'x', quantity: 1, unitPrice: 10 }] });
check('an invalid invoice is rejected (4xx/5xx)', bad.status >= 400, String(bad.status));
await sleep(500);
check('...and creates no notification and no push (transaction consistency)', (await http('GET', '/api/notifications', pat.accessToken)).data.totalCount === patientCountBefore && live.accB.events.filter((e) => e.type === 'InvoiceCreated').length === 1);
const pay = await http('POST', '/api/billing/payments', accA.accessToken, { invoiceId: inv.data.id, amount: 100, method: 'Cash' });
check('payment recorded (201)', pay.status === 201, JSON.stringify(pay.body));
check('patient and other accountant receive PaymentReceived live', await until(() => live.patient.has('PaymentReceived') && live.accB.has('PaymentReceived')));

console.log('== inbox for the patient: filters, pagination, read-all');
const all = (await http('GET', '/api/notifications?page=1&pageSize=3', pat.accessToken)).data;
check('pagination: 3 per page, total matches', all.notifications.length === 3 && all.totalCount === 6);
const p2 = (await http('GET', '/api/notifications?page=2&pageSize=3', pat.accessToken)).data;
check('pagination: pages do not overlap', !p2.notifications.some((n) => all.notifications.some((m) => m.id === n.id)));
const byType = (await http('GET', '/api/notifications?type=PaymentReceived', pat.accessToken)).data;
check('type filter', byType.totalCount === 1 && byType.notifications[0].type === 'PaymentReceived');
check('unread filter excludes the one read earlier', (await http('GET', '/api/notifications?unreadOnly=true&pageSize=50', pat.accessToken)).data.notifications.every((n) => !n.isRead));
const ra = await http('POST', '/api/notifications/read-all', pat.accessToken);
check('read-all marks them and reports the count', ra.status === 200 && ra.data.markedCount === 5 && ra.data.unreadCount === 0, JSON.stringify(ra.body));
check('the doctor still has unread notifications after the patient used read-all', (await http('GET', '/api/notifications/unread-count', docLogin.accessToken)).data > 0);
const sIds = new Set((await http('GET', '/api/notifications?pageSize=50', stranger.accessToken)).data.notifications.map((n) => n.id));
check('stranger never received any of it (REST and live)', sIds.size === 0 && live.stranger.events.length === 0);

console.log('== polling fallback (no SignalR): receptionist B has no live reliance');
const recBRest = (await http('GET', '/api/notifications', recB.accessToken)).data;
check('REST alone returns what was pushed live', recBRest.notifications.some((n) => n.type === 'AppointmentCancelled') && recBRest.totalCount === live.recB.events.length);

console.log('== scheduler: appointment reminder (waits up to ~100 s)');
const soon = new Date(Date.now() + 3 * 3600000);
const hh = (d) => d.toISOString().slice(11, 19);
const rem = await http('POST', '/api/appointments', recA.accessToken, { patientId: patMe.id, doctorId, appointmentDate: soon.toISOString().slice(0, 10), startTime: hh(soon), endTime: hh(new Date(soon.getTime() + 1800000)), type: 'Consultation', reason: 'reminder' });
check('an appointment 3 hours from now can be booked', rem.status === 201, JSON.stringify(rem.body));
check('patient and doctor receive AppointmentReminder live from the scheduler', await until(() => live.patient.has('AppointmentReminder') && live.doctor.has('AppointmentReminder'), 110000));
await sleep(65000);
check('the reminder is not repeated by later scans', live.patient.events.filter((e) => e.type === 'AppointmentReminder').length === 1);

await Promise.all(Object.values(live).map((l) => l.conn.stop()));
console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? ': ' + failures.join(' | ') : ''}`);
process.exit(failures.length ? 1 : 0);

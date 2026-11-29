# Hospital Management System — complete working flow

Everything below can now be done from the application screens. Nothing needs SQL or seed data.

## A. One-time setup (Super Admin / Hospital Admin)

| Step | Screen | What to do | Why it matters |
|------|--------|-----------|----------------|
| 1 | Login | Sign in as the bootstrap Super Admin | |
| 2 | **Departments** | Add departments (General Medicine, Cardiology, ...) | Needed by doctors, appointments, admissions |
| 3 | **User accounts** | Create staff: Doctor, Nurse, Receptionist, Pharmacist, Lab Technician, Accountant | Doctor / Nurse accounts now **automatically get a profile**, so they appear in dropdowns |
| 4 | **Staff** | Open Doctors / Nurses tab, press Edit: set specialization, qualification, fee, department (nurses: shift, ward) | Replaces the placeholder values |
| 5 | **Wards & Beds** | Add ward -> Add room (daily rate) -> Add beds | Admissions need an Available bed |
| 6 | **Lab test catalog** | Add tests (code, name, category, price, normal range) | Doctors can only order tests that exist |
| 7 | **Pharmacy** | Add suppliers -> medicines -> stock batches | Prescriptions and dispensing need stock |
| 8 | Roles & permissions *(optional)* | Adjust what each role may do | e.g. let Receptionists admit patients (`inpatient.manage`) |

## B. Day-to-day flow

1. **Patients** — Receptionist registers a patient (or the patient self-registers).
2. **Appointments** — Receptionist books doctor + time slot. Status buttons: *Confirm -> Check in*, or *No-show* / *Cancel*.
3. **Consultations** — Doctor records the consultation for the appointment. The appointment becomes *Completed* automatically.
4. **Laboratory** — Doctor presses *New lab order* (permission `laboratory.order`). Lab Technician records the result.
5. **Prescriptions** — Doctor prescribes medicines. Pharmacist dispenses from stock (stock is deducted by batch).
6. **Admissions** — Admin admits the patient: patient, doctor, department, available bed. The bed becomes *Occupied*.
7. **Nursing** — Nurse records vital signs and notes for admitted patients.
8. **Discharge** — On *Admissions* press **Discharge**: type, summary, follow-up. The bed becomes *Available* again and the room charge (days x daily rate) is shown.
9. **Billing** — Accountant creates the invoice (consultation fee, lab tests, medicines, room charges) and records payments.
10. **Reports / Audit / Notifications** — Management views.

## B2. Emergency flow (patient cannot be identified or cannot give details)

1. **Patients -> red "Emergency Registration" button** (Doctor, Nurse, Receptionist, admins: permission `emergency.manage`).
2. Enter only what is known: emergency type and identification status are required; name, age, gender, notes are optional.
   Optionally pick a doctor and a free bed (emergency-ward beds are listed first). Both can be assigned later.
3. The system creates a normal patient record with an ID like `EM-2026-0001`, plus an emergency admission, and opens the
   **Emergency patient dashboard** (`/emergency/<patient id>`). If there is no bed or no doctor, a warning is shown - registration never fails for that reason.
4. On the dashboard: **Assign doctor / bed** (a new bed transfers the patient and frees the old one) and links to Prescriptions, Laboratory, Nursing.
5. When the patient or family can speak: **Complete Patient Details**. The same record is updated (name, date of birth, gender, phone,
   address, emergency contact), status becomes *Identified*, the `EM-` ID and all history are kept, and an existing duplicate patient is refused.
6. Discharge, billing and everything else work exactly as for any other patient.

Every emergency action (registered, admission created, doctor/bed assigned or released, identity completed with old -> new values)
is written to the **Audit log** with the staff member, role, IP address and time.

## B3. Ambulance flow (accident scene -> hospital)

1. **Public** opens `/ambulance/request`, shares GPS (or taps the map) and submits. They keep the **tracking link**.
2. **Dispatch** (`/ambulance-dispatch`) sees the request live and assigns the nearest available hospital or *approved* external ambulance.
3. **Driver** (`/driver/ambulance`, mobile) accepts, starts the trip (GPS tracking begins), marks arrived, patient picked up, complete (GPS stops).
4. **Public tracking** page shows status, vehicle and live position; **dispatch map** shows every active ambulance.
5. At the hospital, dispatch **links the patient**: register through the normal *Emergency Registration*, or link an existing patient. Then mark completed.

Full details: [docs/AMBULANCE.md](docs/AMBULANCE.md).

## C. What was missing and is now fixed

| Gap found | Effect before | Fix |
|-----------|---------------|-----|
| Doctor/Nurse account created no profile row | Doctor dropdowns and Doctors table empty | Profile auto-created; startup repair for existing accounts |
| No way to create wards, rooms, beds | "Available bed" always empty | **Wards & Beds** page + API |
| No department management | Department dropdown depended on seed data | **Departments** page + API |
| No lab test catalog management | Lab order dropdown empty | **Lab test catalog** page + API |
| No doctor/nurse profile editing | Fee, specialization stuck on placeholders; no way to deactivate | **Staff** page + API |
| No discharge | Beds stayed occupied forever; admissions never closed | **Discharge** action + API |
| Doctors could not order lab tests (needed `laboratory.manage`) | 403 error for doctors | New `laboratory.order` permission for Doctor and Lab Technician |
| Appointment status could not move past *Scheduled* | Confirm / check-in / no-show impossible | Status buttons + API |

## D. Who can do what (defaults)

| Role | Main screens |
|------|--------------|
| Super Admin / Hospital Admin | Everything (Super Admin also manages roles) |
| Doctor | Appointments, Consultations, Prescriptions, order Lab tests |
| Nurse | Nursing (vitals, notes) |
| Receptionist | Patients, Appointments, view Admissions / Billing |
| Pharmacist | Pharmacy, dispensing |
| Lab Technician | Laboratory results, Lab test catalog |
| Accountant | Billing, Reports |

Changes on the Roles & permissions page are never overwritten by restarts.

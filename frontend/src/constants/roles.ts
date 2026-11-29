/** Staff roles that sign in through the staff portal. Names must match the role names seeded by the backend (RbacSeeder). */
export const STAFF_ROLES = [
  { name: 'Super Admin', description: 'Full system access, including roles and permissions' },
  { name: 'Hospital Admin', description: 'Hospital operations, user accounts, billing and reports' },
  { name: 'Doctor', description: 'Appointments, consultations and prescriptions' },
  { name: 'Nurse', description: 'Vital signs and nursing notes' },
  { name: 'Receptionist', description: 'Patient registration, appointments and admissions' },
  { name: 'Pharmacist', description: 'Pharmacy stock and dispensing' },
  { name: 'Lab Technician', description: 'Laboratory orders and results' },
  { name: 'Accountant', description: 'Billing, payments and reports' },
  { name: 'Ambulance Driver', description: 'Ambulance trip status and live GPS on your phone' },
  { name: 'Ambulance Provider Admin', description: 'Vehicles and drivers of your ambulance provider' },
] as const;

export const PATIENT_ROLE = 'Patient';

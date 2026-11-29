import type { PatientGender } from './patients';

export type EmergencyType = 'Accident' | 'UnconsciousPatient' | 'CardiacEmergency' | 'BreathingDifficulty' | 'Other';
export type IdentificationStatus = 'Unidentified' | 'IdentifiedIncomplete' | 'Identified';

export const EMERGENCY_TYPES: { value: EmergencyType; label: string }[] = [
  { value: 'Accident', label: 'Accident' },
  { value: 'UnconsciousPatient', label: 'Unconscious patient' },
  { value: 'CardiacEmergency', label: 'Cardiac emergency' },
  { value: 'BreathingDifficulty', label: 'Breathing difficulty' },
  { value: 'Other', label: 'Other' },
];

export const IDENTIFICATION_OPTIONS: { value: Exclude<IdentificationStatus, 'Identified'>; label: string }[] = [
  { value: 'Unidentified', label: 'Unidentified' },
  { value: 'IdentifiedIncomplete', label: 'Identified but details incomplete' },
];

export function emergencyTypeLabel(value: EmergencyType | null | undefined) {
  return EMERGENCY_TYPES.find((item) => item.value === value)?.label ?? '—';
}

export function identificationLabel(value: IdentificationStatus) {
  if (value === 'IdentifiedIncomplete') return 'Identified (details incomplete)';
  return value;
}

export interface RegisterEmergencyRequest {
  patientName?: string;
  approximateAge?: number | null;
  gender?: PatientGender;
  emergencyType: EmergencyType;
  identificationStatus: Exclude<IdentificationStatus, 'Identified'>;
  emergencyNotes?: string;
  doctorId?: string | null;
  bedId?: string | null;
}

export interface EmergencyRegistrationResult {
  patientId: string;
  patientNumber: string;
  patientName: string;
  admissionId: string;
  admissionNumber: string;
  bedAssigned: boolean;
  bedLabel: string | null;
  warnings: string[];
}

export interface EmergencyDoctorOption {
  id: string;
  name: string;
  specialization: string;
}

export interface EmergencyBedOption {
  id: string;
  label: string;
  wardName: string;
  wardType: string;
}

export interface EmergencyLookup {
  doctors: EmergencyDoctorOption[];
  beds: EmergencyBedOption[];
}

export interface AssignEmergencyCareRequest {
  doctorId?: string | null;
  bedId?: string | null;
}

export interface CompleteEmergencyPatientRequest {
  firstName: string;
  lastName: string;
  dateOfBirth?: string | null;
  gender: PatientGender;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
}

export interface EmergencyAdmission {
  id: string;
  admissionNumber: string;
  status: string;
  admittedAt: string;
  reason: string;
  doctorId: string | null;
  doctorName: string | null;
  wardName: string | null;
  roomNumber: string | null;
  bedNumber: string | null;
}

export interface EmergencyPrescription {
  id: string;
  prescriptionNumber: string;
  prescribedAt: string;
  status: string;
  doctorName: string;
  medicines: string[];
}

export interface EmergencyLabOrder {
  id: string;
  orderNumber: string;
  orderedAt: string;
  testName: string;
  priority: string;
  status: string;
}

export interface EmergencyTimelineItem {
  at: string;
  type: string;
  title: string;
  detail: string | null;
}

export interface EmergencyDashboard {
  patientId: string;
  patientNumber: string;
  patientName: string;
  approximateAge: number | null;
  dateOfBirth: string | null;
  gender: PatientGender;
  identificationStatus: IdentificationStatus;
  emergencyType: EmergencyType | null;
  emergencyNotes: string | null;
  registeredAt: string;
  registeredBy: string | null;
  phone: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  admission: EmergencyAdmission | null;
  /** Null when the signed-in user may not see prescriptions (listed in restrictedSections). */
  prescriptions: EmergencyPrescription[] | null;
  labOrders: EmergencyLabOrder[] | null;
  timeline: EmergencyTimelineItem[] | null;
  restrictedSections: string[];
}

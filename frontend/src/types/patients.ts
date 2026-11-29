export type PatientGender = 'Male' | 'Female' | 'Other' | 'Unknown';
export type BloodGroup = 'Unknown' | 'APositive' | 'ANegative' | 'BPositive' | 'BNegative' | 'ABPositive' | 'ABNegative' | 'OPositive' | 'ONegative';
export type PatientStatus = 'Active' | 'Inactive' | 'Deceased';

export interface Patient {
  id: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
  /** Null until provided (self-registered patients have not entered it yet). */
  dateOfBirth: string | null;
  gender: PatientGender;
  phone: string;
  email: string | null;
  city: string;
  state: string;
  status: PatientStatus;
  registeredAt: string;
  bloodGroup: BloodGroup;
  address: string;
  postalCode: string | null;
  emergencyContactName: string;
  emergencyContactPhone: string;
  insuranceProvider: string | null;
  insuranceNumber: string | null;
  hasPortalAccount: boolean;
  /** True for patients registered through Emergency Registration (their EM- id is kept for life). */
  isEmergency?: boolean;
  identification?: 'Unidentified' | 'IdentifiedIncomplete' | 'Identified';
}

export interface PatientPage {
  items: Patient[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface CreatePatientRequest {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: PatientGender;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
}

/** Profile edit used by a patient (own record) and by staff. Only the name is mandatory. */
export interface UpdatePatientProfileRequest {
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  gender: PatientGender;
  bloodGroup: BloodGroup;
  phone: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  insuranceProvider: string;
  insuranceNumber: string;
}

export const BLOOD_GROUP_LABELS: Record<BloodGroup, string> = {
  Unknown: 'Unknown',
  APositive: 'A+',
  ANegative: 'A-',
  BPositive: 'B+',
  BNegative: 'B-',
  ABPositive: 'AB+',
  ABNegative: 'AB-',
  OPositive: 'O+',
  ONegative: 'O-',
};

export type StaffStatus = 'Active' | 'Inactive' | 'OnLeave';
export type NurseShift = 'Morning' | 'Evening' | 'Night';
export type DischargeType = 'Recovered' | 'Referred' | 'AgainstMedicalAdvice' | 'Deceased';

export const STAFF_STATUSES: StaffStatus[] = ['Active', 'OnLeave', 'Inactive'];
export const NURSE_SHIFTS: NurseShift[] = ['Morning', 'Evening', 'Night'];
export const DISCHARGE_TYPES: { value: DischargeType; label: string }[] = [
  { value: 'Recovered', label: 'Recovered' },
  { value: 'Referred', label: 'Referred to another facility' },
  { value: 'AgainstMedicalAdvice', label: 'Against medical advice' },
  { value: 'Deceased', label: 'Deceased' },
];

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  doctorCount: number;
}

export interface SaveDepartmentRequest {
  name: string;
  code: string;
  description?: string;
  isActive: boolean;
}

export interface DoctorStaff {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  employeeId: string;
  specialization: string;
  qualification: string;
  yearsOfExperience: number;
  consultationFee: number;
  status: StaffStatus;
  departmentId: string | null;
  departmentName: string | null;
}

export interface UpdateDoctorRequest {
  specialization: string;
  qualification: string;
  yearsOfExperience: number;
  consultationFee: number;
  status: StaffStatus;
  departmentId: string | null;
}

export interface NurseStaff {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  employeeId: string;
  qualification: string;
  shift: NurseShift;
  status: StaffStatus;
  departmentId: string | null;
  departmentName: string | null;
  wardId: string | null;
  wardName: string | null;
}

export interface UpdateNurseRequest {
  qualification: string;
  shift: NurseShift;
  status: StaffStatus;
  departmentId: string | null;
  wardId: string | null;
}

export interface LabTest {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  price: number;
  normalRange: string | null;
  unit: string | null;
  isActive: boolean;
}

export interface SaveLabTestRequest {
  code: string;
  name: string;
  category: string;
  description?: string;
  price: number;
  normalRange?: string;
  unit?: string;
  isActive: boolean;
}

export interface DischargeRequest {
  type: DischargeType;
  summary: string;
  conditionAtDischarge?: string;
  followUpInstructions?: string;
}

export interface DischargeResult {
  admissionId: string;
  admissionNumber: string;
  patientName: string;
  patientId: string;
  admittedAt: string;
  dischargedAt: string;
  daysStayed: number;
  roomCharges: number;
}

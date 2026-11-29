export type AppointmentType = 'Consultation' | 'FollowUp' | 'Emergency' | 'Procedure';
export type AppointmentStatus = 'Scheduled' | 'Confirmed' | 'CheckedIn' | 'InConsultation' | 'Completed' | 'Cancelled' | 'NoShow';

export interface Appointment {
  id: string;
  appointmentNumber: string;
  patientName: string;
  doctorName: string;
  departmentName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  type: AppointmentType;
  status: AppointmentStatus;
  reason: string | null;
  createdAt: string;
}

export interface AppointmentPage {
  items: Appointment[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface DoctorOption {
  id: string;
  fullName: string;
  specialization: string;
  employeeId: string;
  departmentName: string;
}

export interface PatientOption {
  id: string;
  fullName: string;
  patientNumber: string;
}

export interface AppointmentLookup {
  doctors: DoctorOption[];
  patients: PatientOption[];
}

export interface CreateAppointmentRequest {
  patientId: string;
  doctorId: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  type: AppointmentType;
  reason: string;
  notes: string;
}

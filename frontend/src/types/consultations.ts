export interface Consultation {
  id: string;
  appointmentId: string;
  appointmentNumber: string;
  patientName: string;
  doctorName: string;
  departmentName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  chiefComplaint: string | null;
  symptoms: string | null;
  examination: string | null;
  diagnosis: string | null;
  treatmentPlan: string | null;
  doctorNotes: string | null;
  followUpDate: string | null;
  startedAt: string;
  completedAt: string | null;
  reason: string | null;
  notes: string | null;
}

export interface ConsultationPage {
  items: Consultation[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface ConsultationLookupItem {
  id: string;
  appointmentNumber: string;
  patientName: string;
  doctorName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  reason: string | null;
}

export interface ConsultationLookup {
  appointments: ConsultationLookupItem[];
}

export interface CreateConsultationRequest {
  appointmentId: string;
  chiefComplaint: string;
  symptoms: string;
  examination: string;
  diagnosis: string;
  treatmentPlan: string;
  doctorNotes: string;
  followUpDate: string;
}

export type UpdateConsultationRequest = CreateConsultationRequest;

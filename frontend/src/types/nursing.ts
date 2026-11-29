export interface VitalSignItem {
  id: string;
  patientName: string;
  admissionNumber: string | null;
  recordedBy: string;
  recordedAt: string;
  temperatureCelsius: number | null;
  systolicBp: number | null;
  diastolicBp: number | null;
  heartRate: number | null;
  respiratoryRate: number | null;
  oxygenSaturation: number | null;
  weightKg: number | null;
  heightCm: number | null;
}

export interface NursingNoteItem {
  id: string;
  patientName: string;
  admissionNumber: string | null;
  nurseName: string;
  createdAt: string;
  note: string;
}

export interface NursingPage {
  vitalSigns: VitalSignItem[];
  notes: NursingNoteItem[];
  totalVitalSigns: number;
  totalNotes: number;
  page: number;
  pageSize: number;
}

export interface NursingLookup {
  patients: {
    id: string;
    fullName: string;
    patientNumber: string;
  }[];
  admissions: {
    id: string;
    admissionNumber: string;
    patientName: string;
  }[];
}

export interface CreateVitalSignRequest {
  patientId: string;
  admissionId: string | null;
  temperatureCelsius: number | null;
  systolicBp: number | null;
  diastolicBp: number | null;
  heartRate: number | null;
  respiratoryRate: number | null;
  oxygenSaturation: number | null;
  weightKg: number | null;
  heightCm: number | null;
}

export interface CreateNursingNoteRequest {
  patientId: string;
  admissionId: string | null;
  note: string;
}

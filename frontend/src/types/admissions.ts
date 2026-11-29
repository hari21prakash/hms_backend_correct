export interface AdmissionItem {
  id: string;
  admissionNumber: string;
  patientName: string;
  doctorName: string;
  departmentName: string;
  wardName: string;
  roomNumber: string;
  bedNumber: string;
  status: string;
  admittedAt: string;
  reason: string;
}

export interface AdmissionPage {
  items: AdmissionItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface AdmissionLookup {
  patients: {
    id: string;
    fullName: string;
    patientNumber: string;
  }[];
  doctors: {
    id: string;
    fullName: string;
    specialization: string;
    employeeId: string;
    departmentName: string;
  }[];
  departments: {
    id: string;
    name: string;
    code: string;
  }[];
  wards: {
    id: string;
    name: string;
    code: string;
    type: string;
    description: string | null;
  }[];
  beds: {
    id: string;
    wardName: string;
    roomNumber: string;
    bedNumber: string;
    dailyRate: number;
    status: string;
  }[];
}

export interface CreateAdmissionRequest {
  patientId: string;
  doctorId: string;
  departmentId: string;
  bedId: string;
  admittedAt: string;
  reason: string;
}

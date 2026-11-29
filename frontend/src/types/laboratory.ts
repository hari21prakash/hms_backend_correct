export interface LabTestOption {
  id: string;
  code: string;
  name: string;
  category: string;
  price: number;
  normalRange: string | null;
  unit: string | null;
}

export interface RecordLabResultRequest {
  resultValue: string;
  unit: string;
  isAbnormal: boolean;
  remarks: string;
}

export interface LabOrderItem {
  id: string;
  orderNumber: string;
  patientName: string;
  doctorName: string;
  testName: string;
  priority: string;
  status: string;
  orderedAt: string;
}

export interface LaboratoryPage {
  items: LabOrderItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface LaboratoryLookup {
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
  tests: LabTestOption[];
}

export interface CreateLabOrderRequest {
  patientId: string;
  doctorId: string;
  consultationId: string;
  labTestId: string;
  priority: string;
  clinicalNotes: string;
}

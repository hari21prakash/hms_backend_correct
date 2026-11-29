export interface PrescriptionItem {
  id: string;
  medicineId: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  route: string;
  durationDays: number;
  quantity: number;
  quantityDispensed: number;
  instructions: string | null;
}

export interface Prescription {
  id: string;
  prescriptionNumber: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  consultationId: string | null;
  prescribedAt: string;
  status: string;
  instructions: string | null;
  items: PrescriptionItem[];
}

export interface PrescriptionPage {
  items: {
    id: string;
    prescriptionNumber: string;
    patientName: string;
    doctorName: string;
    prescribedAt: string;
    status: string;
    itemCount: number;
  }[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface PrescriptionLookup {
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
  medicines: {
    id: string;
    name: string;
    strength: string;
    form: string;
    category: string;
    quantityOnHand: number;
  }[];
}

export interface CreatePrescriptionItemRequest {
  medicineId: string;
  dosage: string;
  frequency: string;
  route: string;
  durationDays: number;
  quantity: number;
  instructions: string;
}

export interface CreatePrescriptionRequest {
  patientId: string;
  doctorId: string;
  consultationId: string | null;
  instructions: string;
  items: CreatePrescriptionItemRequest[];
}

export interface MedicineStockItem {
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  strength: string;
  expiryDate: string;
  quantityOnHand: number;
  sellingPrice: number;
}

export interface PharmacyStockPage {
  items: MedicineStockItem[];
  totalCount: number;
}

export type MedicineForm = 'Tablet' | 'Capsule' | 'Syrup' | 'Injection' | 'Ointment' | 'Drops' | 'Inhaler' | 'Other';
export type MedicineStatus = 'Active' | 'Inactive' | 'Discontinued';
export type PharmacyTransactionType = 'Purchase' | 'Dispense' | 'Adjustment' | 'WriteOff';
export type StockAdjustmentDirection = 'Increase' | 'Decrease';

export const MEDICINE_FORMS: MedicineForm[] = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Inhaler', 'Other'];
export const MEDICINE_STATUSES: MedicineStatus[] = ['Active', 'Inactive', 'Discontinued'];

export interface Paged<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

// ---- Medicines
export interface MedicineListItem {
  id: string;
  name: string;
  genericName: string | null;
  category: string;
  manufacturer: string | null;
  strength: string;
  form: string;
  reorderLevel: number;
  status: string;
  usableStock: number;
  expiredStock: number;
  isLowStock: boolean;
}

export interface MedicineDetail extends MedicineListItem {
  createdAt: string;
  updatedAt: string | null;
  batches: Batch[];
}

export interface MedicineRequest {
  name: string;
  genericName: string;
  category: string;
  manufacturer: string;
  strength: string;
  form: MedicineForm;
  reorderLevel: number;
}

// ---- Suppliers
export interface Supplier {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  isActive: boolean;
  batchCount: number;
  createdAt: string;
}

export interface SupplierRequest {
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
}

// ---- Batches / stock
export interface Batch {
  id: string;
  medicineId: string;
  medicineName: string;
  strength: string;
  form: string;
  supplierId: string | null;
  supplierName: string | null;
  batchNumber: string;
  expiryDate: string;
  receivedDate: string;
  purchasePrice: number;
  sellingPrice: number;
  quantityReceived: number;
  quantityOnHand: number;
  isExpired: boolean;
  /** Available | ExpiringSoon | Expired | Depleted */
  status: string;
}

export interface ReceiveStockRequest {
  medicineId: string;
  supplierId: string | null;
  batchNumber: string;
  expiryDate: string;
  receivedDate: string;
  purchasePrice: number;
  sellingPrice: number;
  quantity: number;
  notes: string;
}

export interface UpdateBatchRequest {
  supplierId: string | null;
  batchNumber: string;
  expiryDate: string;
  purchasePrice: number;
  sellingPrice: number;
}

export interface AdjustStockRequest {
  type: 'Adjustment' | 'WriteOff';
  direction?: StockAdjustmentDirection;
  quantity: number;
  reason: string;
}

export interface PharmacyTransaction {
  id: string;
  type: PharmacyTransactionType;
  quantityChange: number;
  transactionDate: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  performedBy: string;
  notes: string | null;
  prescriptionNumber: string | null;
}

// ---- Lookup
export interface PharmacyLookup {
  medicines: { id: string; name: string; strength: string; form: string }[];
  suppliers: { id: string; name: string }[];
  categories: string[];
}

// ---- Dispensing
export interface DispenseBatchOption {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantityOnHand: number;
  sellingPrice: number;
}

export interface DispenseItem {
  itemId: string;
  medicineId: string;
  medicineName: string;
  strength: string;
  form: string;
  medicineStatus: string;
  dosage: string;
  frequency: string;
  quantity: number;
  quantityDispensed: number;
  remaining: number;
  usableStock: number;
  batches: DispenseBatchOption[];
}

export interface DispenseWorksheet {
  prescriptionId: string;
  prescriptionNumber: string;
  status: string;
  patientId: string;
  patientName: string;
  doctorName: string;
  prescribedAt: string;
  instructions: string | null;
  items: DispenseItem[];
}

export interface DispenseRequest {
  prescriptionId: string;
  notes: string;
  items: { prescriptionItemId: string; allocations: { batchId: string; quantity: number }[] }[];
}

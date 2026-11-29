export type InvoiceItemType = 'Consultation' | 'LabTest' | 'Medicine' | 'RoomCharge' | 'Procedure' | 'Other';
export type InvoiceStatus = 'Draft' | 'Pending' | 'PartiallyPaid' | 'Paid' | 'Cancelled';
export type PaymentMethod = 'Cash' | 'Card' | 'Upi' | 'BankTransfer';
export type PaymentStatus = 'Pending' | 'Completed' | 'Failed' | 'Refunded';

export interface BillingItemRequest {
  itemType: InvoiceItemType;
  description: string;
  quantity: number;
  unitPrice: number;
  labOrderId?: string | null;
  prescriptionId?: string | null;
}

export interface CreateInvoiceRequest {
  patientId: string;
  appointmentId?: string | null;
  admissionId?: string | null;
  discountAmount?: number;
  taxAmount?: number;
  notes?: string | null;
  items: BillingItemRequest[];
}

export interface CreatePaymentRequest {
  invoiceId: string;
  amount: number;
  method: PaymentMethod;
  transactionReference?: string | null;
  notes?: string | null;
}

export interface InvoiceItem {
  id: string;
  invoiceId: string;
  itemType: InvoiceItemType;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  labOrderId?: string | null;
  prescriptionId?: string | null;
}

export interface Payment {
  id: string;
  invoiceId: string;
  paymentNumber: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  transactionReference?: string | null;
  paymentDate: string;
  notes?: string | null;
}

export interface InvoiceListItem {
  id: string;
  invoiceNumber: string;
  patientName: string;
  invoiceDate: string;
  status: InvoiceStatus;
  subtotalAmount: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
}

export interface InvoiceDetail extends InvoiceListItem {
  notes?: string | null;
  items: InvoiceItem[];
  payments: Payment[];
}

export interface BillingLookup {
  patients: Array<{ id: string; fullName: string; patientNumber: string }>;
  admissions: Array<{ id: string; admissionNumber: string; patientName: string }>;
}

export interface BillingPage {
  invoices: InvoiceListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

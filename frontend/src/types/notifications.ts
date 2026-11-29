export type NotificationType =
  | 'General'
  | 'AppointmentBooked'
  | 'AppointmentCancelled'
  | 'AppointmentReminder'
  | 'LabResultAvailable'
  | 'PrescriptionCreated'
  | 'PaymentReceived'
  | 'LowMedicineStock'
  | 'MedicineExpired'
  | 'MedicineExpiringSoon'
  | 'LabOrderCreated'
  | 'InvoiceCreated';

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
  relatedEntityName?: string | null;
  relatedEntityId?: string | null;
}

export interface NotificationPage {
  notifications: NotificationItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  unreadCount: number;
}

export interface NotificationReadAllResult {
  markedCount: number;
  unreadCount: number;
}

export interface AuditLogItem {
  id: string;
  timestamp: string;
  action: string;
  entityName: string;
  entityId?: string | null;
  description: string;
  userEmail?: string | null;
  userRole?: string | null;
  ipAddress?: string | null;
}

export interface AuditLogPage {
  logs: AuditLogItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

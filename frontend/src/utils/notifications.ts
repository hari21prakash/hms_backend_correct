import { ROUTES } from '../constants/routes';
import type { NotificationItem, NotificationType } from '../types/notifications';

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  General: 'General',
  AppointmentBooked: 'Appointment booked',
  AppointmentCancelled: 'Appointment cancelled',
  AppointmentReminder: 'Appointment reminder',
  LabOrderCreated: 'Lab order',
  LabResultAvailable: 'Lab result',
  PrescriptionCreated: 'Prescription',
  InvoiceCreated: 'Invoice',
  PaymentReceived: 'Payment',
  LowMedicineStock: 'Low stock',
  MedicineExpiringSoon: 'Expiring medicine',
  MedicineExpired: 'Expired medicine',
};

export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_TYPE_LABELS) as NotificationType[];

/** Where a notification's related record lives, and the permission needed to open that page. */
const TARGETS: Record<string, { route: string; permission: string }> = {
  Appointment: { route: ROUTES.appointments, permission: 'appointments.read' },
  Prescription: { route: ROUTES.prescriptions, permission: 'prescriptions.read' },
  LabOrder: { route: ROUTES.laboratory, permission: 'laboratory.read' },
  Invoice: { route: ROUTES.billing, permission: 'billing.read' },
  Payment: { route: ROUTES.billing, permission: 'billing.read' },
  Medicine: { route: ROUTES.pharmacy, permission: 'pharmacy.read' },
  MedicineBatch: { route: ROUTES.pharmacy, permission: 'pharmacy.read' },
};

/**
 * The page to open for a notification, or null when it has no related record or the user may not open that page
 * (for example a patient, who has no "appointments.read"). The server still enforces permissions - this only
 * avoids sending people to a screen that would bounce them.
 */
export function notificationTarget(item: Pick<NotificationItem, 'relatedEntityName'>, permissions: readonly string[] | undefined): string | null {
  const target = item.relatedEntityName ? TARGETS[item.relatedEntityName] : undefined;
  if (!target) return null;
  return permissions?.includes(target.permission) ? target.route : null;
}

/** "5 minutes ago" / "yesterday"; falls back to an em dash for missing or invalid input and never throws. */
export function formatRelativeTime(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return '\u2014';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '\u2014';

  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
}

/** Default hospital currency. Replaced by the value from the settings API once hospital settings exist. */
export const DEFAULT_CURRENCY = 'INR';

export function formatMoney(value: number | null | undefined, currency: string = DEFAULT_CURRENCY): string {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
    style: 'currency',
    currency,
  }).format(value ?? 0);
}

/** Formats a date-only value ("2026-10-04") without timezone shifting. */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Parses either a date-only ("2026-10-04") or full ISO date-time string. Returns null when it cannot be parsed. */
export function parseDateValue(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(DATE_ONLY.test(value) ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Crash-proof date formatter: accepts date-only and date-time values, never throws, shows "—" for empty/invalid input. */
export function formatSafeDate(value: string | null | undefined, withTime = false): string {
  const date = parseDateValue(value);
  if (!date) return '\u2014';
  return new Intl.DateTimeFormat(undefined, withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(date);
}

/** Crash-proof formatter for time-only values ("14:30" or "14:30:00"). */
export function formatSafeTime(value: string | null | undefined): string {
  if (!value) return '\u2014';
  const [hours, minutes] = value.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return '\u2014';
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}

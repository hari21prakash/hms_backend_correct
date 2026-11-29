import { ApiError } from '../../services/apiClient';

export const PAGE_SIZE = 10;

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export type ChipColor = 'default' | 'success' | 'warning' | 'error' | 'info';

export function batchStatusColor(status: string): ChipColor {
  switch (status) {
    case 'Available': return 'success';
    case 'ExpiringSoon': return 'warning';
    case 'Expired': return 'error';
    default: return 'default';
  }
}

export function medicineStatusColor(status: string): ChipColor {
  switch (status) {
    case 'Active': return 'success';
    case 'Discontinued': return 'error';
    default: return 'default';
  }
}

/** Labels for the ledger/batch status values returned by the API. */
export function batchStatusLabel(status: string): string {
  return status === 'ExpiringSoon' ? 'Expiring soon' : status;
}

export const todayIso = (): string => new Date().toISOString().slice(0, 10);

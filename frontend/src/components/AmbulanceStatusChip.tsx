import { Chip } from '@mui/material';
import { ApiError } from '../services/apiClient';
import {
  REQUEST_STATUS_LABELS, type AmbulanceRequestStatus, type AmbulanceStatus, type AssignmentStatus, type ProviderStatus,
} from '../types/ambulance';

type Color = 'default' | 'success' | 'warning' | 'error' | 'info' | 'primary';

const AMBULANCE_COLORS: Record<AmbulanceStatus, Color> = {
  Available: 'success', Reserved: 'info', Dispatched: 'primary', OnTrip: 'warning', OutOfService: 'default',
};
const PROVIDER_COLORS: Record<ProviderStatus, Color> = { Pending: 'warning', Approved: 'success', Rejected: 'error', Suspended: 'default' };
const REQUEST_COLORS: Record<AmbulanceRequestStatus, Color> = {
  Requested: 'error', Accepted: 'warning', Assigned: 'info', Dispatched: 'primary', Arrived: 'primary', PatientPickedUp: 'primary',
  AtHospital: 'success', Completed: 'success', Cancelled: 'default', Rejected: 'default',
};

export function AmbulanceStatusChip({ status }: { status: AmbulanceStatus }) {
  return <Chip size="small" color={AMBULANCE_COLORS[status]} label={status === 'OnTrip' ? 'On trip' : status === 'OutOfService' ? 'Out of service' : status} />;
}
export function ProviderStatusChip({ status }: { status: ProviderStatus }) {
  return <Chip size="small" color={PROVIDER_COLORS[status]} variant={status === 'Approved' ? 'filled' : 'outlined'} label={status} />;
}
export function RequestStatusChip({ status }: { status: AmbulanceRequestStatus }) {
  return <Chip size="small" color={REQUEST_COLORS[status]} label={REQUEST_STATUS_LABELS[status]} />;
}
export function AssignmentStatusChip({ status }: { status: AssignmentStatus }) {
  const label = status === 'EnRoute' ? 'En route' : status === 'PickedUp' ? 'Patient on board' : status;
  return <Chip size="small" variant="outlined" label={label} />;
}

export function ambulanceErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return 'You do not have permission to do that.';
    return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

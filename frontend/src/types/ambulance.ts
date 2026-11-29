export type AmbulanceType = 'BasicLifeSupport' | 'AdvancedLifeSupport' | 'IcuAmbulance' | 'NeonatalAmbulance';
export type AmbulanceOwnerType = 'Hospital' | 'External';
export type AmbulanceStatus = 'Available' | 'Reserved' | 'Dispatched' | 'OnTrip' | 'OutOfService';
export type ProviderStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended';
export type ProviderDecision = 'Approve' | 'Reject' | 'Suspend' | 'Reinstate';
export type AmbulanceRequestStatus =
  | 'Requested' | 'Accepted' | 'Assigned' | 'Dispatched' | 'Arrived' | 'PatientPickedUp' | 'AtHospital' | 'Completed'
  | 'Cancelled' | 'Rejected';
export type AmbulanceEmergencyType = 'Accident' | 'MedicalEmergency' | 'CardiacEmergency' | 'BreathingDifficulty' | 'Burns' | 'Other';
export type AssignmentStatus = 'Pending' | 'Accepted' | 'Declined' | 'EnRoute' | 'Arrived' | 'PickedUp' | 'Completed' | 'Cancelled';

export const AMBULANCE_TYPES: { value: AmbulanceType; label: string; short: string }[] = [
  { value: 'BasicLifeSupport', label: 'Basic Life Support (BLS)', short: 'BLS' },
  { value: 'AdvancedLifeSupport', label: 'Advanced Life Support (ALS)', short: 'ALS' },
  { value: 'IcuAmbulance', label: 'ICU Ambulance', short: 'ICU' },
  { value: 'NeonatalAmbulance', label: 'Neonatal Ambulance', short: 'Neonatal' },
];

export const EMERGENCY_TYPE_OPTIONS: { value: AmbulanceEmergencyType; label: string }[] = [
  { value: 'Accident', label: 'Road / other accident' },
  { value: 'MedicalEmergency', label: 'Medical emergency' },
  { value: 'CardiacEmergency', label: 'Heart / cardiac emergency' },
  { value: 'BreathingDifficulty', label: 'Breathing difficulty' },
  { value: 'Burns', label: 'Burns' },
  { value: 'Other', label: 'Other' },
];

/** Every status in the order a normal request travels through. */
export const REQUEST_FLOW: AmbulanceRequestStatus[] = [
  'Requested', 'Accepted', 'Assigned', 'Dispatched', 'Arrived', 'PatientPickedUp', 'AtHospital', 'Completed',
];

export const REQUEST_STATUS_LABELS: Record<AmbulanceRequestStatus, string> = {
  Requested: 'Request received',
  Accepted: 'Accepted by the hospital',
  Assigned: 'Ambulance assigned',
  Dispatched: 'Ambulance on the way',
  Arrived: 'Ambulance arrived',
  PatientPickedUp: 'Patient picked up',
  AtHospital: 'At the hospital',
  Completed: 'Completed',
  Cancelled: 'Cancelled',
  Rejected: 'Rejected',
};

export function ambulanceTypeLabel(value: AmbulanceType | null | undefined) {
  return AMBULANCE_TYPES.find((item) => item.value === value)?.label ?? '-';
}

export function emergencyTypeText(value: AmbulanceEmergencyType) {
  return EMERGENCY_TYPE_OPTIONS.find((item) => item.value === value)?.label ?? value;
}

export const isOpenRequest = (status: AmbulanceRequestStatus) => !['Completed', 'Cancelled', 'Rejected'].includes(status);

// ---------------------------------------------------------------- public
export interface CreateBookingRequest {
  latitude: number;
  longitude: number;
  address: string;
  emergencyType: AmbulanceEmergencyType;
  injuredCount: number;
  requesterName?: string;
  contactPhone?: string;
  description?: string;
}

export interface PublicBookingResult {
  requestNumber: string;
  trackingToken: string;
  /** Relative; the secret token is in the URL fragment (#t=...), so it never reaches a server log. */
  trackingPath: string;
  status: AmbulanceRequestStatus;
  createdAt: string;
}

export interface PublicLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  updatedAt: string;
}

export interface PublicTracking {
  requestNumber: string;
  status: AmbulanceRequestStatus;
  statusLabel: string;
  createdAt: string;
  serverTime: string;
  destination: { latitude: number; longitude: number; address: string | null };
  assignmentStatusLabel: string | null;
  vehicleNumber: string | null;
  ambulanceType: AmbulanceType | null;
  isTrackingActive: boolean;
  location: PublicLocation | null;
  distanceKm: number | null;
  etaMinutes: number | null;
  trail: { latitude: number; longitude: number }[];
  timeline: { status: AmbulanceRequestStatus; at: string }[];
}

export interface PublicLocationUpdate {
  location: PublicLocation;
  distanceKm: number | null;
  etaMinutes: number | null;
  serverTime: string;
}

// ---------------------------------------------------------------- staff
export interface AmbulanceLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  updatedAt: string;
}

export interface Ambulance {
  id: string;
  vehicleNumber: string;
  type: AmbulanceType;
  ownerType: AmbulanceOwnerType;
  providerId: string | null;
  providerName: string | null;
  providerStatus: ProviderStatus | null;
  make: string | null;
  model: string | null;
  year: number | null;
  capacity: number;
  notes: string | null;
  status: AmbulanceStatus;
  isActive: boolean;
  driverUserId: string | null;
  driverName: string | null;
  driverPhone: string | null;
  location: AmbulanceLocation | null;
  dispatchEligible: boolean;
  ineligibleReason: string | null;
  distanceKm: number | null;
  activeRequestId: string | null;
  activeRequestNumber: string | null;
  activeAssignmentStatus: AssignmentStatus | null;
}

export interface SaveAmbulanceRequest {
  vehicleNumber: string;
  type: AmbulanceType;
  make?: string;
  model?: string;
  year?: number | null;
  capacity: number;
  notes?: string;
  isActive: boolean;
  providerId?: string | null;
}

export interface AmbulanceQuery {
  status?: AmbulanceStatus;
  type?: AmbulanceType;
  ownerType?: AmbulanceOwnerType;
  providerId?: string;
  search?: string;
}

export interface DriverOption {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  providerId: string | null;
  providerName: string | null;
  ambulanceId: string | null;
  vehicleNumber: string | null;
}

export interface CreateDriverRequest {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
}

export interface Provider {
  id: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  licenseNumber: string;
  notes: string | null;
  status: ProviderStatus;
  statusReason: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
  ambulanceCount: number;
  availableAmbulanceCount: number;
  driverCount: number;
}

export interface SaveProviderRequest {
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  licenseNumber: string;
  notes?: string;
  adminFirstName?: string;
  adminLastName?: string;
  adminEmail?: string;
  adminPassword?: string;
}

export interface DispatchAssignment {
  id: string;
  requestId: string;
  requestNumber: string;
  ambulanceId: string;
  vehicleNumber: string;
  ambulanceType: AmbulanceType;
  ownerType: AmbulanceOwnerType;
  providerName: string | null;
  status: AssignmentStatus;
  isActive: boolean;
  driverName: string | null;
  driverPhone: string | null;
  assignedAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  arrivedAt: string | null;
  pickedUpAt: string | null;
  completedAt: string | null;
  declineReason: string | null;
  location: AmbulanceLocation | null;
  distanceKm: number | null;
  /** 'Auto' when GPS recorded the arrival at the scene, 'Manual' when the driver did. */
  arrivalMethod?: string | null;
  hospitalArrivalMethod?: string | null;
  pickupConfirmedSource?: string | null;
  /** The confirmation this trip is waiting for from a person: pick-up (at the scene) or handover (at the hospital). */
  pendingConfirmation?: 'Pickup' | 'Handover' | null;
}

/** Who did what, and when, on one trip. Stays available after the trip is completed. */
export interface TripConfirmations {
  arrivalMethod: string | null;
  arrivedAt: string | null;
  pickupSource: string | null;
  pickupBy: string | null;
  pickedUpAt: string | null;
  hospitalArrivalMethod: string | null;
  hospitalArrivedAt: string | null;
  handoverSource: string | null;
  handoverBy: string | null;
  handedOverAt: string | null;
}

export interface StatusHistoryItem {
  fromStatus: string | null;
  toStatus: string;
  changedAt: string;
  changedBy: string | null;
  note: string | null;
}

export interface DispatchRequest {
  id: string;
  requestNumber: string;
  status: AmbulanceRequestStatus;
  statusReason: string | null;
  latitude: number;
  longitude: number;
  address: string;
  emergencyType: AmbulanceEmergencyType;
  injuredCount: number;
  requesterName: string | null;
  contactPhone: string | null;
  description: string | null;
  createdAt: string;
  patientId: string | null;
  patientNumber: string | null;
  patientName: string | null;
  activeAssignment: DispatchAssignment | null;
  history: StatusHistoryItem[] | null;
  trip?: TripConfirmations | null;
}

export interface AmbulanceLocationEvent {
  ambulanceId: string;
  requestId: string;
  assignmentId: string;
  vehicleNumber: string;
  location: AmbulanceLocation;
}

export interface AmbulanceAvailabilityEvent {
  ambulanceId: string;
  vehicleNumber: string;
  status: AmbulanceStatus;
  isActive: boolean;
}

// ---------------------------------------------------------------- driver
export interface DriverAssignment {
  assignmentId: string;
  status: AssignmentStatus;
  requestNumber: string;
  requestStatus: AmbulanceRequestStatus;
  latitude: number;
  longitude: number;
  address: string;
  emergencyType: AmbulanceEmergencyType;
  injuredCount: number;
  requesterName: string | null;
  contactPhone: string | null;
  description: string | null;
  vehicleNumber: string;
  ambulanceType: AmbulanceType;
  assignedAt: string;
  serverTime: string;
  trackingRequired: boolean;
  /** Destination hospital (configured on the server). Null/absent when it is not configured. */
  hospitalName?: string | null;
  hospitalLatitude?: number | null;
  hospitalLongitude?: number | null;
  /** The server detects arrival at the pickup point / the hospital from GPS. When false the driver uses the manual button. */
  autoPickupArrival?: boolean;
  autoHospitalArrival?: boolean;
  /** GPS fixes less accurate than this (metres) are ignored for automatic arrival. */
  maxAccuracyMeters?: number;
  /** 'Auto' (recorded by the server from GPS) or 'Manual' (recorded by the driver), once the ambulance has arrived at the scene. */
  arrivalMethod?: string | null;
  hospitalArrivedAt?: string | null;
  /** 'Driver' or 'Dispatcher': who confirmed the patient is on board, and their name (null until confirmed). */
  pickupConfirmedSource?: string | null;
  pickupConfirmedBy?: string | null;
  /** 'Auto' (GPS) or 'Manual': how the arrival at the hospital was recorded (null until it was). */
  hospitalArrivalMethod?: string | null;
}

export interface DriverLocationRequest {
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  speedKmh?: number | null;
  heading?: number | null;
  clientTimestamp?: string;
}

export type ArrivalEvent = 'ArrivedAtPickup' | 'ArrivedAtHospital';

export interface DriverLocationResult {
  accepted: boolean;
  reason: string | null;
  serverTime: string;
  /** Set when THIS update made the server record an arrival, so the screen can refresh at once. */
  arrivalEvent?: ArrivalEvent | null;
}

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  heading: number | null;
  /** Device time of the fix (ms since epoch). */
  timestamp: number;
}

export type TrackingState =
  | 'inactive' | 'starting' | 'live' | 'stale' | 'not-delivering' | 'offline' | 'denied' | 'unavailable';

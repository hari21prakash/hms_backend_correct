import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type {
  Ambulance, AmbulanceQuery, CreateBookingRequest, CreateDriverRequest, DispatchAssignment, DispatchRequest,
  DriverAssignment, DriverLocationRequest, DriverLocationResult, DriverOption, Provider, ProviderDecision,
  PublicBookingResult, PublicTracking, SaveAmbulanceRequest, SaveProviderRequest, AmbulanceStatus,
} from '../types/ambulance';

type Envelope<T> = Promise<{ data: ApiResponse<T> }>;

async function readData<T>(request: Envelope<T>): Promise<T> {
  const response = await request;
  const data = response.data.data;
  if (data === undefined || data === null) throw new Error('The server returned an empty response.');
  return data;
}

/** Driver endpoints return null data when there is no (longer an) active assignment. */
async function readNullable<T>(request: Envelope<T | null>): Promise<T | null> {
  const response = await request;
  return response.data.data ?? null;
}

async function readList<T>(request: Envelope<T[]>): Promise<T[]> {
  const data = await readData(request);
  return Array.isArray(data) ? data : [];
}

export const TRACKING_TOKEN_HEADER = 'X-Tracking-Token';

export const ambulanceService = {
  // ------------------------------------------------------------ public (no login)
  createBooking: (request: CreateBookingRequest) =>
    readData(apiClient.post<ApiResponse<PublicBookingResult>>('/ambulance-requests', request)),
  /** The secret goes in a header (never the query string) so it is not written to access logs. */
  getPublicTracking: (requestNumber: string, token: string, signal?: AbortSignal) =>
    readData(apiClient.get<ApiResponse<PublicTracking>>(`/ambulance-requests/track/${encodeURIComponent(requestNumber)}`, {
      headers: { [TRACKING_TOKEN_HEADER]: token },
      signal,
    })),

  // ------------------------------------------------------------ fleet
  listAmbulances: (query: AmbulanceQuery = {}, signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<Ambulance[]>>('/ambulances', { params: query, signal })),
  getAvailable: (requestId?: string, signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<Ambulance[]>>('/ambulances/available', { params: { requestId }, signal })),
  createAmbulance: (request: SaveAmbulanceRequest) => readData(apiClient.post<ApiResponse<Ambulance>>('/ambulances', request)),
  updateAmbulance: (id: string, request: SaveAmbulanceRequest) => readData(apiClient.put<ApiResponse<Ambulance>>(`/ambulances/${id}`, request)),
  setAvailability: (id: string, status: AmbulanceStatus, note?: string) =>
    readData(apiClient.patch<ApiResponse<Ambulance>>(`/ambulances/${id}/availability`, { status, note })),
  setDriver: (id: string, driverUserId: string | null) =>
    readData(apiClient.patch<ApiResponse<Ambulance>>(`/ambulances/${id}/driver`, { driverUserId })),
  listDrivers: (signal?: AbortSignal) => readList(apiClient.get<ApiResponse<DriverOption[]>>('/ambulances/drivers', { signal })),
  createHospitalDriver: (request: CreateDriverRequest) =>
    readData(apiClient.post<ApiResponse<DriverOption>>('/ambulances/drivers', request)),

  // ------------------------------------------------------------ providers
  listProviders: (signal?: AbortSignal) => readList(apiClient.get<ApiResponse<Provider[]>>('/ambulance-providers', { signal })),
  createProvider: (request: SaveProviderRequest) => readData(apiClient.post<ApiResponse<Provider>>('/ambulance-providers', request)),
  updateProvider: (id: string, request: SaveProviderRequest) =>
    readData(apiClient.put<ApiResponse<Provider>>(`/ambulance-providers/${id}`, request)),
  decideProvider: (id: string, decision: ProviderDecision, reason?: string) =>
    readData(apiClient.patch<ApiResponse<Provider>>(`/ambulance-providers/${id}/approval`, { decision, reason })),
  listProviderDrivers: (id: string, signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<DriverOption[]>>(`/ambulance-providers/${id}/drivers`, { signal })),
  createProviderDriver: (id: string, request: CreateDriverRequest) =>
    readData(apiClient.post<ApiResponse<DriverOption>>(`/ambulance-providers/${id}/drivers`, request)),

  // ------------------------------------------------------------ dispatch
  listRequests: (open: boolean | undefined = true, signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<DispatchRequest[]>>('/ambulance-dispatch/requests', { params: { open }, signal })),
  getRequest: (id: string, signal?: AbortSignal) =>
    readData(apiClient.get<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}`, { signal })),
  acceptRequest: (id: string) => readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/accept`)),
  rejectRequest: (id: string, reason: string) =>
    readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/reject`, { reason })),
  cancelRequest: (id: string, reason: string) =>
    readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/cancel`, { reason })),
  assignAmbulance: (id: string, ambulanceId: string) =>
    readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/assign`, { ambulanceId })),
  /** Hospital/dispatch confirmation that the patient is on board. The driver's own button remains as the fallback. */
  confirmPickup: (id: string) => readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/confirm-pickup`)),
  /** Hospital/dispatch confirmation that the patient was handed over; completes the trip and releases the ambulance. */
  confirmHandover: (id: string) => readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/confirm-handover`)),
  completeRequest: (id: string) => readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/complete`)),
  linkPatient: (id: string, patientId: string) =>
    readData(apiClient.post<ApiResponse<DispatchRequest>>(`/ambulance-dispatch/requests/${id}/link-patient`, { patientId })),
  getActiveAssignments: (signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<DispatchAssignment[]>>('/ambulance-dispatch/active', { signal })),
  getFleet: (signal?: AbortSignal) => readList(apiClient.get<ApiResponse<Ambulance[]>>('/ambulance-dispatch/fleet', { signal })),

  // ------------------------------------------------------------ driver (acts on the signed-in driver's own assignment only)
  getMyAssignment: (signal?: AbortSignal) =>
    readNullable(apiClient.get<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/my-assignment', { signal })),
  sendLocation: (request: DriverLocationRequest) =>
    readData(apiClient.post<ApiResponse<DriverLocationResult>>('/ambulance-drivers/location', request)),
  acceptAssignment: () => readNullable(apiClient.post<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/accept')),
  declineAssignment: (reason?: string) =>
    readNullable(apiClient.post<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/decline', { reason })),
  startTrip: () => readNullable(apiClient.post<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/start-trip')),
  markArrived: () => readNullable(apiClient.post<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/arrived')),
  /** Fallback only: the server normally records the hospital arrival itself from GPS. */
  markHospitalArrived: () => readNullable(apiClient.post<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/hospital-arrived')),
  markPatientPickedUp: () => readNullable(apiClient.post<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/patient-picked-up')),
  completeTrip: () => readNullable(apiClient.post<ApiResponse<DriverAssignment | null>>('/ambulance-drivers/complete')),
};

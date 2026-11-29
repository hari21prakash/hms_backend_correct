import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type {
  AssignEmergencyCareRequest,
  CompleteEmergencyPatientRequest,
  EmergencyAdmission,
  EmergencyDashboard,
  EmergencyLookup,
  EmergencyRegistrationResult,
  RegisterEmergencyRequest,
} from '../types/emergency';
import type { Patient } from '../types/patients';

async function readData<T>(request: Promise<{ data: ApiResponse<T> }>) {
  const response = await request;
  if (response.data.data === undefined || response.data.data === null) {
    throw new Error('The server returned an empty response.');
  }
  return response.data.data;
}

export const emergencyService = {
  getLookup: (signal?: AbortSignal) =>
    readData(apiClient.get<ApiResponse<EmergencyLookup>>('/emergency/lookup', { signal })),
  register: (request: RegisterEmergencyRequest) =>
    readData(apiClient.post<ApiResponse<EmergencyRegistrationResult>>('/emergency/register', request)),
  getDashboard: (patientId: string, signal?: AbortSignal) =>
    readData(apiClient.get<ApiResponse<EmergencyDashboard>>(`/emergency/${patientId}`, { signal })),
  assignCare: (patientId: string, request: AssignEmergencyCareRequest) =>
    readData(apiClient.post<ApiResponse<EmergencyAdmission>>(`/emergency/${patientId}/assignment`, request)),
  completeDetails: (patientId: string, request: CompleteEmergencyPatientRequest) =>
    readData(apiClient.put<ApiResponse<Patient>>(`/emergency/${patientId}/identity`, request)),
};

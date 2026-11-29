import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { CreatePatientRequest, Patient, PatientPage, UpdatePatientProfileRequest } from '../types/patients';

export const patientService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<PatientPage> {
    const response = await apiClient.get<ApiResponse<PatientPage>>('/patients', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });
    if (!response.data.data) throw new Error('Patient list was empty.');
    return response.data.data;
  },

  /** The signed-in patient's own record; the server resolves it from the account, never from a client-supplied id. */
  async getMine(signal?: AbortSignal): Promise<Patient> {
    const response = await apiClient.get<ApiResponse<Patient>>('/patients/me', { signal });
    if (!response.data.data) throw new Error('Your patient record was not returned by the server.');
    return response.data.data;
  },

  /** Completes / corrects the signed-in patient's own profile. */
  async updateMine(request: UpdatePatientProfileRequest): Promise<Patient> {
    const response = await apiClient.put<ApiResponse<Patient>>('/patients/me', request);
    if (!response.data.data) throw new Error('The updated profile was not returned by the server.');
    return response.data.data;
  },

  /** Staff-side update of any patient record (requires patients.manage). */
  async update(id: string, request: UpdatePatientProfileRequest): Promise<Patient> {
    const response = await apiClient.put<ApiResponse<Patient>>(`/patients/${id}`, request);
    if (!response.data.data) throw new Error('The updated patient was not returned by the server.');
    return response.data.data;
  },

  async create(request: CreatePatientRequest): Promise<Patient> {
    const response = await apiClient.post<ApiResponse<Patient>>('/patients', request);
    if (!response.data.data) throw new Error('The patient was not returned by the server.');
    return response.data.data;
  },
};
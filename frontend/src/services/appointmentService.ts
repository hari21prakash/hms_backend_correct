import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { Appointment, AppointmentLookup, AppointmentPage, CreateAppointmentRequest } from '../types/appointments';

export const appointmentService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<AppointmentPage> {
    const response = await apiClient.get<ApiResponse<AppointmentPage>>('/appointments', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });

    if (!response.data.data) throw new Error('Appointment list was empty.');
    return response.data.data;
  },

  async getLookup(signal?: AbortSignal): Promise<AppointmentLookup> {
    const response = await apiClient.get<ApiResponse<AppointmentLookup>>('/appointments/lookup', { signal });
    if (!response.data.data) throw new Error('Lookup data was not returned by the server.');
    return response.data.data;
  },

  async cancel(id: string, reason?: string): Promise<Appointment> {
    const response = await apiClient.post<ApiResponse<Appointment>>(`/appointments/${id}/cancel`, { reason: reason?.trim() || null });
    if (!response.data.data) throw new Error('The cancelled appointment was not returned by the server.');
    return response.data.data;
  },

  async create(request: CreateAppointmentRequest): Promise<Appointment> {
  const payload = {
    ...request,
    startTime: `${request.startTime}:00`,
    endTime: `${request.endTime}:00`,
  };

  const response = await apiClient.post<ApiResponse<Appointment>>(
    '/appointments',
    payload
  );

  if (!response.data.data) {
    throw new Error('The appointment was not returned by the server.');
  }

  return response.data.data;
},
};

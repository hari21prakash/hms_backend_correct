import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type {
  Consultation,
  ConsultationLookup,
  ConsultationPage,
  CreateConsultationRequest,
  UpdateConsultationRequest,
} from '../types/consultations';

export const consultationService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<ConsultationPage> {
    const response = await apiClient.get<ApiResponse<ConsultationPage>>('/consultations', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });

    if (!response.data.data) throw new Error('Consultation list was empty.');
    return response.data.data;
  },

  async getLookup(signal?: AbortSignal): Promise<ConsultationLookup> {
    const response = await apiClient.get<ApiResponse<ConsultationLookup>>('/consultations/lookup', { signal });
    if (!response.data.data) throw new Error('Lookup data was not returned by the server.');
    return response.data.data;
  },

  async getById(id: string, signal?: AbortSignal): Promise<Consultation> {
    const response = await apiClient.get<ApiResponse<Consultation>>(`/consultations/${id}`, { signal });
    if (!response.data.data) throw new Error('Consultation details were not returned by the server.');
    return response.data.data;
  },

  async create(request: CreateConsultationRequest): Promise<Consultation> {
    const response = await apiClient.post<ApiResponse<Consultation>>('/consultations', request);
    if (!response.data.data) throw new Error('The consultation was not returned by the server.');
    return response.data.data;
  },

  async update(id: string, request: UpdateConsultationRequest): Promise<Consultation> {
    const response = await apiClient.put<ApiResponse<Consultation>>(`/consultations/${id}`, request);
    if (!response.data.data) throw new Error('The saved consultation was not returned by the server.');
    return response.data.data;
  },
};

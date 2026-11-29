import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { CreateNursingNoteRequest, CreateVitalSignRequest, NursingLookup, NursingPage } from '../types/nursing';

export const nursingService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<NursingPage> {
    const response = await apiClient.get<ApiResponse<NursingPage>>('/nursing', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });
    if (!response.data.data) throw new Error('Nursing records were empty.');
    return response.data.data;
  },

  async getLookup(signal?: AbortSignal): Promise<NursingLookup> {
    const response = await apiClient.get<ApiResponse<NursingLookup>>('/nursing/lookup', { signal });
    if (!response.data.data) throw new Error('Lookup data was not returned by the server.');
    return response.data.data;
  },

  async createVitalSign(request: CreateVitalSignRequest): Promise<unknown> {
    const response = await apiClient.post<ApiResponse<unknown>>('/nursing/vital-signs', request);
    if (!response.data.data) throw new Error('The vital signs were not saved.');
    return response.data.data;
  },

  async createNursingNote(request: CreateNursingNoteRequest): Promise<unknown> {
    const response = await apiClient.post<ApiResponse<unknown>>('/nursing/notes', request);
    if (!response.data.data) throw new Error('The nursing note was not saved.');
    return response.data.data;
  },
};

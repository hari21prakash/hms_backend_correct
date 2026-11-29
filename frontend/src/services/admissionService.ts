import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { AdmissionLookup, AdmissionPage, CreateAdmissionRequest } from '../types/admissions';

export const admissionService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<AdmissionPage> {
    const response = await apiClient.get<ApiResponse<AdmissionPage>>('/admissions', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });
    const payload = response.data.data;
    if (!payload) throw new Error('Admissions were empty.');
    return {
      items: Array.isArray(payload.items) ? payload.items : [],
      totalCount: Number(payload.totalCount ?? 0),
      page: Number(payload.page ?? page),
      pageSize: Number(payload.pageSize ?? pageSize),
    };
  },

  async getLookup(signal?: AbortSignal): Promise<AdmissionLookup> {
    const response = await apiClient.get<ApiResponse<AdmissionLookup>>('/admissions/lookup', { signal });
    const payload = response.data.data;
    if (!payload) throw new Error('Lookup data was not returned by the server.');
    return {
      patients: Array.isArray(payload.patients) ? payload.patients : [],
      doctors: Array.isArray(payload.doctors) ? payload.doctors : [],
      departments: Array.isArray(payload.departments) ? payload.departments : [],
      wards: Array.isArray(payload.wards) ? payload.wards : [],
      beds: Array.isArray(payload.beds) ? payload.beds : [],
    };
  },

  async create(request: CreateAdmissionRequest): Promise<unknown> {
    const response = await apiClient.post<ApiResponse<unknown>>('/admissions', request);
    if (!response.data.data) throw new Error('The admission was not returned by the server.');
    return response.data.data;
  },
};

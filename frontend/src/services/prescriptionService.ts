import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { CreatePrescriptionRequest, PharmacyStockPage, Prescription, PrescriptionLookup, PrescriptionPage } from '../types/prescriptions';

export const prescriptionService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<PrescriptionPage> {
    const response = await apiClient.get<ApiResponse<PrescriptionPage>>('/prescriptions', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });
    if (!response.data.data) throw new Error('Prescription list was empty.');
    return response.data.data;
  },

  async getLookup(signal?: AbortSignal): Promise<PrescriptionLookup> {
    const response = await apiClient.get<ApiResponse<PrescriptionLookup>>('/prescriptions/lookup', { signal });
    if (!response.data.data) throw new Error('Lookup data was not returned by the server.');
    return response.data.data;
  },

  async getById(id: string, signal?: AbortSignal): Promise<Prescription> {
    const response = await apiClient.get<ApiResponse<Prescription>>(`/prescriptions/${id}`, { signal });
    if (!response.data.data) throw new Error('Prescription details were not returned by the server.');
    return response.data.data;
  },

  async create(request: CreatePrescriptionRequest): Promise<Prescription> {
    const response = await apiClient.post<ApiResponse<Prescription>>('/prescriptions', request);
    if (!response.data.data) throw new Error('The prescription was not returned by the server.');
    return response.data.data;
  },

  async getStock(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<PharmacyStockPage> {
    const response = await apiClient.get<ApiResponse<PharmacyStockPage>>('/pharmacy/stock', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });
    if (!response.data.data) throw new Error('Pharmacy stock data was not returned by the server.');
    return response.data.data;
  },
};

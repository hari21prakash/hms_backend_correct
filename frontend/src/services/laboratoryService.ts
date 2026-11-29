import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { CreateLabOrderRequest, LaboratoryLookup, LaboratoryPage, RecordLabResultRequest } from '../types/laboratory';

export const laboratoryService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<LaboratoryPage> {
    const response = await apiClient.get<ApiResponse<LaboratoryPage>>('/laboratory', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });
    if (!response.data.data) throw new Error('Laboratory orders were empty.');
    return response.data.data;
  },

  async getLookup(signal?: AbortSignal): Promise<LaboratoryLookup> {
    const response = await apiClient.get<ApiResponse<LaboratoryLookup>>('/laboratory/lookup', { signal });
    if (!response.data.data) throw new Error('Lookup data was not returned by the server.');
    return response.data.data;
  },

  async recordResult(id: string, request: RecordLabResultRequest): Promise<unknown> {
    const response = await apiClient.post<ApiResponse<unknown>>(`/laboratory/${id}/result`, {
      resultValue: request.resultValue.trim(),
      unit: request.unit.trim() || null,
      isAbnormal: request.isAbnormal,
      remarks: request.remarks.trim() || null,
    });
    if (!response.data.data) throw new Error('The lab result was not returned by the server.');
    return response.data.data;
  },

  async create(request: CreateLabOrderRequest): Promise<unknown> {
    const response = await apiClient.post<ApiResponse<unknown>>('/laboratory', request);
    if (!response.data.data) throw new Error('The lab order was not returned by the server.');
    return response.data.data;
  },
};

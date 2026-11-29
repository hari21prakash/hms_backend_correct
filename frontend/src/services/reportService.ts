import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { ReportsSummary } from '../types/report';

export const reportService = {
  async getSummary(signal?: AbortSignal): Promise<ReportsSummary> {
    const response = await apiClient.get<ApiResponse<ReportsSummary>>('/reports/summary', { signal });
    if (!response.data.data) throw new Error('Reports summary was not returned by the server.');
    return response.data.data;
  },
};

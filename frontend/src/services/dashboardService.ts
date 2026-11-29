import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { DashboardSummary } from '../types/dashboard';

export const dashboardService = {
  async getSummary(signal?: AbortSignal): Promise<DashboardSummary> {
    const response = await apiClient.get<ApiResponse<DashboardSummary>>('/dashboard/summary', { signal });
    if (!response.data.data) throw new Error('Dashboard summary was not returned by the server.');
    return response.data.data;
  },
};

import type { ApiResponse, HealthStatus } from '../types/api';
import { ApiError, apiClient } from './apiClient';

/**
 * Fetches API + database status.
 * The API answers 503 (with a body) when the database is down; that body is still returned
 * so the UI can show which part is unhealthy.
 */
export async function getHealth(signal?: AbortSignal): Promise<HealthStatus> {
  try {
    const response = await apiClient.get<ApiResponse<HealthStatus>>('/health', { signal });
    if (!response.data.data) throw new ApiError('The health endpoint returned an empty response.');
    return response.data.data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 503 && error.data) {
      return error.data as HealthStatus;
    }
    throw error;
  }
}

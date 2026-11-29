import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type {
  BedOverview,
  BedStatus,
  CreateBedsRequest,
  CreateRoomRequest,
  CreateWardRequest,
  RoomOverview,
  WardOverview,
} from '../types/facilities';

async function readData<T>(request: Promise<{ data: ApiResponse<T> }>) {
  const response = await request;
  if (!response.data.data) throw new Error('The server returned an empty response.');
  return response.data.data;
}

export const facilityService = {
  async getWards(signal?: AbortSignal): Promise<WardOverview[]> {
    const wards = await readData(apiClient.get<ApiResponse<WardOverview[]>>('/facilities/wards', { signal }));
    return Array.isArray(wards) ? wards : [];
  },
  createWard: (request: CreateWardRequest) =>
    readData(apiClient.post<ApiResponse<WardOverview>>('/facilities/wards', request)),
  createRoom: (request: CreateRoomRequest) =>
    readData(apiClient.post<ApiResponse<RoomOverview>>('/facilities/rooms', request)),
  createBeds: (request: CreateBedsRequest) =>
    readData(apiClient.post<ApiResponse<BedOverview[]>>('/facilities/beds', request)),
  updateBedStatus: (bedId: string, status: BedStatus) =>
    readData(apiClient.put<ApiResponse<BedOverview>>(`/facilities/beds/${bedId}/status`, { status })),
};

import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';

export interface RoleRecord {
  id: string;
  name: string;
  description: string;
  isSystemRole: boolean;
  permissionCodes: string[];
}

export interface PermissionRecord {
  id: string;
  code: string;
  module: string;
  description: string;
}

async function readData<T>(request: Promise<{ data: ApiResponse<T> }>) {
  const response = await request;
  if (!response.data.data) throw new Error('The server returned an empty response.');
  return response.data.data;
}

export const roleService = {
  getRoles: () => readData(apiClient.get<ApiResponse<RoleRecord[]>>('/roles')),
  getPermissions: () => readData(apiClient.get<ApiResponse<PermissionRecord[]>>('/roles/permissions')),
  setPermissions: (roleId: string, permissionCodes: string[]) =>
    readData(apiClient.put<ApiResponse<RoleRecord>>(`/roles/${roleId}/permissions`, { permissionCodes })),
};
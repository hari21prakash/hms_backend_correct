import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';

export interface StaffRoleOption {
  name: string;
  description: string;
}

export interface CreateStaffAccountRequest {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  password: string;
  confirmPassword: string;
  role: string;
}

export interface StaffAccount {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
}

async function readData<T>(request: Promise<{ data: ApiResponse<T> }>) {
  const response = await request;
  if (!response.data.data) throw new Error('The server returned an empty response.');
  return response.data.data;
}

export const userService = {
  getAssignableRoles: () => readData(apiClient.get<ApiResponse<StaffRoleOption[]>>('/users/assignable-roles')),
  createStaffAccount: (request: CreateStaffAccountRequest) =>
    readData(apiClient.post<ApiResponse<StaffAccount>>('/users', request)),
};
import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type {
  Department,
  DischargeRequest,
  DischargeResult,
  DoctorStaff,
  LabTest,
  NurseStaff,
  SaveDepartmentRequest,
  SaveLabTestRequest,
  UpdateDoctorRequest,
  UpdateNurseRequest,
} from '../types/setup';

async function readData<T>(request: Promise<{ data: ApiResponse<T> }>) {
  const response = await request;
  if (response.data.data === undefined || response.data.data === null) {
    throw new Error('The server returned an empty response.');
  }
  return response.data.data;
}

async function readList<T>(request: Promise<{ data: ApiResponse<T[]> }>) {
  const data = await readData(request);
  return Array.isArray(data) ? data : [];
}

export const setupService = {
  getDepartments: (signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<Department[]>>('/departments', { signal })),
  createDepartment: (request: SaveDepartmentRequest) =>
    readData(apiClient.post<ApiResponse<Department>>('/departments', request)),
  updateDepartment: (id: string, request: SaveDepartmentRequest) =>
    readData(apiClient.put<ApiResponse<Department>>(`/departments/${id}`, request)),

  getDoctors: (signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<DoctorStaff[]>>('/staff/doctors', { signal })),
  updateDoctor: (id: string, request: UpdateDoctorRequest) =>
    readData(apiClient.put<ApiResponse<DoctorStaff>>(`/staff/doctors/${id}`, request)),
  getNurses: (signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<NurseStaff[]>>('/staff/nurses', { signal })),
  updateNurse: (id: string, request: UpdateNurseRequest) =>
    readData(apiClient.put<ApiResponse<NurseStaff>>(`/staff/nurses/${id}`, request)),

  getLabTests: (signal?: AbortSignal) =>
    readList(apiClient.get<ApiResponse<LabTest[]>>('/lab-tests', { signal })),
  createLabTest: (request: SaveLabTestRequest) =>
    readData(apiClient.post<ApiResponse<LabTest>>('/lab-tests', request)),
  updateLabTest: (id: string, request: SaveLabTestRequest) =>
    readData(apiClient.put<ApiResponse<LabTest>>(`/lab-tests/${id}`, request)),

  dischargeAdmission: (admissionId: string, request: DischargeRequest) =>
    readData(apiClient.post<ApiResponse<DischargeResult>>(`/admissions/${admissionId}/discharge`, request)),
  updateAppointmentStatus: (appointmentId: string, status: string) =>
    readData(apiClient.post<ApiResponse<unknown>>(`/appointments/${appointmentId}/status`, { status })),
};

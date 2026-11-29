import { apiClient } from './apiClient';
import type { ApiResponse, AuthResponse, AuthUser, RegisterRequest } from '../types/api';

async function readAuthResponse(request: Promise<{ data: ApiResponse<AuthResponse> }>) {
  const response = await request;
  if (!response.data.data) throw new Error('The authentication response was empty.');
  return response.data.data;
}

export const authService = {
  loginPatient(email: string, password: string) {
    return readAuthResponse(apiClient.post('/auth/patient-login', { email, password }));
  },
  loginStaff(role: string, email: string, password: string) {
    return readAuthResponse(apiClient.post('/auth/staff-login', { role, email, password }));
  },
  register(request: RegisterRequest) {
    return readAuthResponse(apiClient.post('/auth/register', request));
  },
  /** Asks the server to e-mail a reset link. The answer is the same whether or not the address has an account. */
  async forgotPassword(email: string) {
    const response = await apiClient.post<ApiResponse<null>>('/auth/forgot-password', { email });
    return response.data.message;
  },
  /** Sets a new password with the token from the e-mailed link. Resolves with the sign-in page to use next. */
  async resetPassword(token: string, newPassword: string, confirmPassword: string) {
    const response = await apiClient.post<ApiResponse<{ portal: 'patient' | 'staff' }>>('/auth/reset-password', { token, newPassword, confirmPassword });
    if (!response.data.data) throw new Error('The server did not confirm the password change.');
    return response.data.data;
  },
  me() {
    return apiClient.get<ApiResponse<AuthUser>>('/auth/me').then((response) => {
      if (!response.data.data) throw new Error('The user profile was not returned by the server.');
      return response.data.data;
    });
  },
  refresh() {
    return readAuthResponse(apiClient.post('/auth/refresh'));
  },
  logout() {
    return apiClient.post('/auth/logout');
  },
};
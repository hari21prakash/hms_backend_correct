/** Mirrors the backend ApiResponse envelope. */
export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  errors: string[];
  traceId?: string;
}

export interface DatabaseHealth {
  connected: boolean;
  latencyMs: number | null;
  pendingMigrations: number | null;
  provider: string;
}

export interface HealthStatus {
  status: string;
  application: string;
  version: string;
  environment: string;
  timestampUtc: string;
  database: DatabaseHealth;
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  permissions: string[];
  /** Set by the server for patient portal accounts; null for staff. */
  patientId?: string | null;
}

export interface AuthResponse {
  accessToken: string;
  accessTokenExpiresAt: string;
  user: AuthUser;
}

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  /** Optional at sign-up (yyyy-MM-dd). */
  dateOfBirth?: string | null;
  gender?: 'Male' | 'Female' | 'Other' | 'Unknown';
  password: string;
  confirmPassword: string;
}

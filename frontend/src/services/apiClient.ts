import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { env } from '../constants/env';
import type { ApiResponse } from '../types/api';

/** Normalised error thrown by every API call. */
export class ApiError extends Error {
  readonly status?: number;
  readonly errors: string[];
  readonly isNetworkError: boolean;
  readonly data?: unknown;
  readonly traceId?: string;

  constructor(
    message: string,
    options: {
      status?: number;
      errors?: string[];
      isNetworkError?: boolean;
      data?: unknown;
      traceId?: string;
    } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.errors = options.errors ?? [];
    this.isNetworkError = options.isNetworkError ?? false;
    this.data = options.data;
    this.traceId = options.traceId;
  }
}

export const isRequestCancelled = axios.isCancel;
export const AUTH_EXPIRED_EVENT = 'hms:auth-expired';
const ACCESS_TOKEN_STORAGE_KEY = 'hms.accessToken';

let accessToken: string | null = sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
let refreshPromise: Promise<string | null> | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
  if (token) {
    sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
    return;
  }

  sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
}

function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = apiClient
      .post<ApiResponse<{ accessToken: string }>>('/auth/refresh')
      .then((response) => response.data.data?.accessToken ?? null)
      .catch(() => null)
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

function toApiError(error: AxiosError<ApiResponse>): ApiError {
  if (error.response) {
    const body = error.response.data;
    return new ApiError(body?.message || `Request failed with status ${error.response.status}.`, {
      status: error.response.status,
      errors: body?.errors ?? [],
      data: body?.data,
      traceId: body?.traceId,
    });
  }

  if (error.request) {
    return new ApiError(
      'Unable to reach the server. Check your connection and make sure the API is running.',
      { isNetworkError: true },
    );
  }

  return new ApiError(error.message || 'An unexpected error occurred.');
}

export const apiClient = axios.create({
  baseURL: env.apiUrl,
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isCancel(error)) return Promise.reject(error);
    if (axios.isAxiosError(error)) {
      const request = error.config as (InternalAxiosRequestConfig & { authRetry?: boolean }) | undefined;
      const isAuthEndpoint = request?.url?.includes('/auth/');
      if (error.response?.status === 401 && request && !request.authRetry && !isAuthEndpoint) {
        request.authRetry = true;
        try {
          const token = await refreshAccessToken();
          if (!token) throw new Error('Session refresh did not return an access token.');
          setAccessToken(token);
          request.headers.Authorization = `Bearer ${token}`;
          return await apiClient(request);
        } catch {
          setAccessToken(null);
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
      }
      return Promise.reject(toApiError(error as AxiosError<ApiResponse>));
    }
    return Promise.reject(new ApiError('An unexpected error occurred.'));
  },
);

const rawApiUrl = import.meta.env.VITE_API_URL?.trim() ?? '';

export const env = {
  /** API base URL without a trailing slash, e.g. http://localhost:5080/api */
  apiUrl: rawApiUrl.replace(/\/+$/, ''),
  appName: import.meta.env.VITE_APP_NAME?.trim() || 'Hospital Management System',
  isApiUrlConfigured: rawApiUrl.length > 0,
} as const;

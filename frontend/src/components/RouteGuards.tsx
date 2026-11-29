import { Box, CircularProgress } from '@mui/material';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../contexts/AuthContext';
import { loginRouteForPath } from '../utils/portal';

function AuthLoading() {
  return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>;
}

export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <AuthLoading />;
  return user ? <Outlet /> : <Navigate to={loginRouteForPath(pathname)} replace />;
}

export function GuestRoute() {
  const { user, loading } = useAuth();
  if (loading) return <AuthLoading />;
  return user ? <Navigate to={ROUTES.dashboard} replace /> : <Outlet />;
}

export function PermissionRoute({ permission, children }: { permission: string | string[]; children: ReactNode }) {
  const { user } = useAuth();
  const required = Array.isArray(permission) ? permission : [permission];
  return required.some((code) => user?.permissions?.includes(code)) ? <>{children}</> : <Navigate to={ROUTES.dashboard} replace />;
}

/** Pages that only make sense for a patient portal account (they read the caller's own record). */
export function PatientOnlyRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user?.role === 'Patient' ? <>{children}</> : <Navigate to={ROUTES.dashboard} replace />;
}

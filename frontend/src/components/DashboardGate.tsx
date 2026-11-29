import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../contexts/AuthContext';

/**
 * Ambulance drivers and provider administrators have no dashboard permission, so "/" would only show them an error.
 * Send them to their own screen instead. Anyone who CAN see the dashboard (every existing role) is unaffected.
 */
export function DashboardGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const permissions = user?.permissions ?? [];
  if (!permissions.includes('dashboard.read')) {
    if (permissions.includes('ambulances.driver.status')) return <Navigate to={ROUTES.driverAmbulance} replace />;
    if (permissions.includes('ambulances.read')) return <Navigate to={ROUTES.ambulances} replace />;
  }
  return <>{children}</>;
}

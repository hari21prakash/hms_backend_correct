import { PATIENT_ROLE } from '../constants/roles';
import { ROUTES } from '../constants/routes';

const PORTAL_KEY = 'hms.portal';

/** Remembers which portal the person last signed in through, so an expired session returns them to the right login page. */
export function rememberPortal(role: string) {
  try {
    localStorage.setItem(PORTAL_KEY, role === PATIENT_ROLE ? 'patient' : 'staff');
  } catch {
    // Storage can be unavailable (private mode); the default login page is used instead.
  }
}

export function loginRouteForRole(role: string | null | undefined): string {
  return role && role !== PATIENT_ROLE ? ROUTES.staffLogin : ROUTES.login;
}

/**
 * Screens that only hospital-side ambulance staff (drivers, provider administrators, dispatchers, fleet managers) use.
 * Nobody opens these as a patient, so a signed-out visitor is sent to the staff login, not the patient portal.
 */
const STAFF_ONLY_PATHS = [ROUTES.driverAmbulance, ROUTES.ambulances, ROUTES.ambulanceDispatch, ROUTES.ambulanceProviders, '/driver'];

export function isStaffOnlyPath(pathname: string): boolean {
  return STAFF_ONLY_PATHS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

/** Where a signed-out visitor who asked for `pathname` should sign in. */
export function loginRouteForPath(pathname: string): string {
  return isStaffOnlyPath(pathname) ? ROUTES.staffLogin : loginRouteForRememberedPortal();
}

export function loginRouteForRememberedPortal(): string {
  try {
    return localStorage.getItem(PORTAL_KEY) === 'staff' ? ROUTES.staffLogin : ROUTES.login;
  } catch {
    return ROUTES.login;
  }
}

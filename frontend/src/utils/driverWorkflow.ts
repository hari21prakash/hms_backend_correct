import type { DriverAssignment, TrackingState } from '../types/ambulance';
import { distanceMeters } from './geo';

/**
 * What the driver has to do RIGHT NOW. GPS-detected steps have no button; only what GPS cannot know is asked of the driver.
 *
 *  accept            -> Accept assignment (this also starts the trip and GPS)
 *  start             -> "Start trip" (only for an assignment accepted by an older version of the app)
 *  to-pickup         -> driving to the patient; arrival is detected automatically
 *  confirm-pickup    -> arrived at the patient: "Confirm patient picked up"
 *  to-hospital       -> driving to the hospital; arrival is detected automatically
 *  confirm-handover  -> arrived at the hospital: "Confirm patient handover"
 */
export type DriverStage = 'none' | 'accept' | 'start' | 'to-pickup' | 'confirm-pickup' | 'to-hospital' | 'confirm-handover';

export function deriveDriverStage(assignment: DriverAssignment | null): DriverStage {
  if (!assignment) return 'none';
  switch (assignment.status) {
    case 'Pending': return 'accept';
    case 'Accepted': return 'start';
    case 'EnRoute': return 'to-pickup';
    case 'Arrived': return 'confirm-pickup';
    case 'PickedUp': return assignment.requestStatus === 'AtHospital' ? 'confirm-handover' : 'to-hospital';
    default: return 'none';
  }
}

/** A hint is shown within this distance of the destination, so a driver who is clearly there is never stuck. */
export const NEAR_DESTINATION_METERS = 300;

const GPS_PROBLEM_STATES: TrackingState[] = ['denied', 'unavailable', 'offline', 'not-delivering', 'stale'];

export interface ManualArrivalInput {
  stage: DriverStage;
  trackingState: TrackingState;
  fix: { latitude: number; longitude: number; accuracyMeters: number | null } | null;
  target: { latitude: number; longitude: number } | null;
  /** Does the server detect this arrival from GPS? */
  autoDetect: boolean;
  maxAccuracyMeters: number;
}

/**
 * Why the manual arrival button is offered, or null while automatic detection is working and the button should stay hidden.
 * The button is the fallback, not part of the normal flow.
 */
export function manualArrivalReason(input: ManualArrivalInput): string | null {
  if (input.stage !== 'to-pickup' && input.stage !== 'to-hospital') return null;
  if (GPS_PROBLEM_STATES.includes(input.trackingState)) return 'GPS is not working, so arrival cannot be detected automatically.';
  if (!input.autoDetect) {
    return input.stage === 'to-hospital'
      ? 'The hospital location is not set up, so arrival at the hospital cannot be detected automatically.'
      : 'Automatic arrival detection is switched off.';
  }
  const accuracy = input.fix?.accuracyMeters ?? null;
  if (input.fix && (accuracy === null || accuracy > input.maxAccuracyMeters)) {
    return `GPS accuracy is too low for automatic arrival (it needs ${input.maxAccuracyMeters} m or better).`;
  }
  if (input.fix && input.target) {
    const away = distanceMeters(input.fix.latitude, input.fix.longitude, input.target.latitude, input.target.longitude);
    if (away <= NEAR_DESTINATION_METERS) return 'Close to the destination but not detected yet? You can confirm arrival yourself.';
  }
  return null;
}

/** True when the last fix is too inaccurate for automatic arrival (used for the on-screen warning). */
export function isAccuracyPoor(fix: { accuracyMeters: number | null } | null, maxAccuracyMeters: number): boolean {
  return fix !== null && (fix.accuracyMeters === null || fix.accuracyMeters > maxAccuracyMeters);
}

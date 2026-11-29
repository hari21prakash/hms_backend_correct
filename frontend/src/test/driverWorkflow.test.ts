import { describe, expect, it } from 'vitest';
import type { DriverAssignment } from '../types/ambulance';
import { distanceMeters } from '../utils/geo';
import { deriveDriverStage, isAccuracyPoor, manualArrivalReason, NEAR_DESTINATION_METERS, type ManualArrivalInput } from '../utils/driverWorkflow';

const assignment = (status: DriverAssignment['status'], requestStatus: DriverAssignment['requestStatus']): DriverAssignment => ({
  assignmentId: 'a', status, requestNumber: 'AMB-1', requestStatus, latitude: 9.45, longitude: 77.55, address: 'x', emergencyType: 'Accident', injuredCount: 1,
  requesterName: null, contactPhone: null, description: null, vehicleNumber: 'V', ambulanceType: 'AdvancedLifeSupport', assignedAt: '', serverTime: '', trackingRequired: true,
});

describe('distanceMeters (haversine)', () => {
  it('is zero for the same point, symmetric, and about 111 m per 0.001 degree of latitude', () => {
    expect(distanceMeters(9.45, 77.55, 9.45, 77.55)).toBe(0);
    expect(distanceMeters(0, 0, 0.001, 0)).toBeGreaterThan(110.7);
    expect(distanceMeters(0, 0, 0.001, 0)).toBeLessThan(111.7);
    expect(distanceMeters(9.45, 77.55, 9.5, 77.6)).toBeCloseTo(distanceMeters(9.5, 77.6, 9.45, 77.55), 6);
  });
});

describe('deriveDriverStage: only what GPS cannot know needs the driver', () => {
  it.each([
    ['Pending', 'Assigned', 'accept'],
    ['Accepted', 'Assigned', 'start'],
    ['EnRoute', 'Dispatched', 'to-pickup'],
    ['Arrived', 'Arrived', 'confirm-pickup'],
    ['PickedUp', 'PatientPickedUp', 'to-hospital'],
    ['PickedUp', 'AtHospital', 'confirm-handover'],
    ['Completed', 'AtHospital', 'none'],
    ['Cancelled', 'Cancelled', 'none'],
  ] as const)('%s / %s -> %s', (status, requestStatus, stage) => {
    expect(deriveDriverStage(assignment(status, requestStatus))).toBe(stage);
  });

  it('is "none" without an assignment', () => expect(deriveDriverStage(null)).toBe('none'));
});

describe('manualArrivalReason: the fallback is offered only when automatic detection cannot work', () => {
  const far = { latitude: 9.3, longitude: 77.4, accuracyMeters: 10 };
  const base: ManualArrivalInput = {
    stage: 'to-pickup', trackingState: 'live', fix: far, target: { latitude: 9.45, longitude: 77.55 }, autoDetect: true, maxAccuracyMeters: 50,
  };

  it('stays hidden while GPS is healthy, accurate and the ambulance is far away', () => expect(manualArrivalReason(base)).toBeNull());

  it('stays hidden while waiting for the first fix', () => expect(manualArrivalReason({ ...base, trackingState: 'starting', fix: null })).toBeNull());

  it.each(['denied', 'unavailable', 'offline', 'not-delivering', 'stale'] as const)('is offered when GPS is %s', (trackingState) => {
    expect(manualArrivalReason({ ...base, trackingState })).toMatch(/GPS is not working/);
  });

  it('is offered when GPS accuracy is poor or unknown', () => {
    expect(manualArrivalReason({ ...base, fix: { ...far, accuracyMeters: 51 } })).toMatch(/accuracy is too low/);
    expect(manualArrivalReason({ ...base, fix: { ...far, accuracyMeters: null } })).toMatch(/accuracy is too low/);
    expect(manualArrivalReason({ ...base, fix: { ...far, accuracyMeters: 50 } })).toBeNull();     // exactly the limit is fine
  });

  it('is offered when the server cannot detect this arrival (hospital not configured, or automation off)', () => {
    expect(manualArrivalReason({ ...base, stage: 'to-hospital', autoDetect: false })).toMatch(/hospital location is not set up/);
    expect(manualArrivalReason({ ...base, autoDetect: false })).toMatch(/switched off/);
  });

  it('is offered when the driver is clearly at the destination but the server has not detected it', () => {
    const near = { latitude: 9.45 + 0.002, longitude: 77.55, accuracyMeters: 10 };                  // about 220 m
    expect(distanceMeters(near.latitude, near.longitude, 9.45, 77.55)).toBeLessThan(NEAR_DESTINATION_METERS);
    expect(manualArrivalReason({ ...base, fix: near })).toMatch(/Close to the destination/);
  });

  it('is never offered outside the two travelling stages', () => {
    for (const stage of ['none', 'accept', 'start', 'confirm-pickup', 'confirm-handover'] as const) {
      expect(manualArrivalReason({ ...base, stage, trackingState: 'denied' })).toBeNull();
    }
  });
});

describe('isAccuracyPoor', () => {
  it('flags a fix worse than the limit or without an accuracy, and nothing when there is no fix', () => {
    expect(isAccuracyPoor(null, 50)).toBe(false);
    expect(isAccuracyPoor({ accuracyMeters: 50 }, 50)).toBe(false);
    expect(isAccuracyPoor({ accuracyMeters: 51 }, 50)).toBe(true);
    expect(isAccuracyPoor({ accuracyMeters: null }, 50)).toBe(true);
  });
});

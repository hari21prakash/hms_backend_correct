import { describe, expect, it } from 'vitest';
import type { DispatchRequest, DriverAssignment } from '../types/ambulance';
import { buildTripTimeline, factsFromDispatch, factsFromDriver, type TripFacts } from '../utils/tripTimeline';

const states = (facts: TripFacts) => buildTripTimeline(facts).map((step) => `${step.key}:${step.state}`).join(' ');

describe('buildTripTimeline', () => {
  it('walks through the five steps, marking exactly one as current', () => {
    expect(states({ assignmentStatus: 'Pending', requestStatus: 'Assigned' })).toBe('accepted:current atPatient:todo onBoard:todo atHospital:todo handover:todo');
    expect(states({ assignmentStatus: 'EnRoute', requestStatus: 'Dispatched' })).toBe('accepted:done atPatient:current onBoard:todo atHospital:todo handover:todo');
    expect(states({ assignmentStatus: 'Arrived', requestStatus: 'Arrived' })).toBe('accepted:done atPatient:done onBoard:current atHospital:todo handover:todo');
    expect(states({ assignmentStatus: 'PickedUp', requestStatus: 'PatientPickedUp' })).toBe('accepted:done atPatient:done onBoard:done atHospital:current handover:todo');
    expect(states({ assignmentStatus: 'PickedUp', requestStatus: 'AtHospital' })).toBe('accepted:done atPatient:done onBoard:done atHospital:done handover:current');
    expect(states({ assignmentStatus: 'Completed', requestStatus: 'AtHospital', handoverSource: 'Driver' })).toBe('accepted:done atPatient:done onBoard:done atHospital:done handover:done');
  });

  it('marks nothing as current when there is no active trip (not assigned, declined or cancelled)', () => {
    expect(states({ assignmentStatus: null, requestStatus: 'Requested' })).toBe('accepted:todo atPatient:todo onBoard:todo atHospital:todo handover:todo');
    expect(states({ assignmentStatus: 'Cancelled', requestStatus: 'Cancelled' })).toBe('accepted:todo atPatient:todo onBoard:todo atHospital:todo handover:todo');
  });

  it('tells GPS-detected steps apart from steps a person recorded, and names the person', () => {
    const steps = buildTripTimeline({
      assignmentStatus: 'Completed', requestStatus: 'AtHospital', arrivalMethod: 'Auto', pickupSource: 'Dispatcher', pickupBy: 'Hana Admin',
      hospitalArrivalMethod: 'Manual', handoverSource: 'Driver', handoverBy: 'Dev Driver', arrivedAt: '2026-11-23T10:00:00Z',
    });
    const via = Object.fromEntries(steps.map((s) => [s.key, s.via]));
    expect(via).toEqual({
      accepted: 'Driver', atPatient: 'GPS', onBoard: 'Dispatch (Hana Admin)', atHospital: 'Manual (driver)', handover: 'Driver (Dev Driver)',
    });
    expect(steps.find((s) => s.key === 'atPatient')!.at).toBe('2026-11-23T10:00:00Z');
  });

  it('shows no source for a step that has not happened yet', () => {
    const steps = buildTripTimeline({ assignmentStatus: 'EnRoute', requestStatus: 'Dispatched', arrivalMethod: 'Auto', pickupSource: 'Driver' });
    expect(steps.map((s) => s.via)).toEqual(['Driver', null, null, null, null]);
  });
});

describe('facts from the two screens agree', () => {
  const driver = (over: Partial<DriverAssignment>): DriverAssignment => ({
    assignmentId: 'a', status: 'Arrived', requestNumber: 'AMB-1', requestStatus: 'Arrived', latitude: 0, longitude: 0, address: '', emergencyType: 'Accident', injuredCount: 1,
    requesterName: null, contactPhone: null, description: null, vehicleNumber: 'V', ambulanceType: 'AdvancedLifeSupport', assignedAt: '', serverTime: '', trackingRequired: true, ...over,
  });

  it('a completed trip is rebuilt from the saved trip record when there is no active assignment any more', () => {
    const request = {
      status: 'AtHospital', activeAssignment: null,
      trip: { arrivalMethod: 'Auto', arrivedAt: null, pickupSource: 'Driver', pickupBy: 'Dev', pickedUpAt: null, hospitalArrivalMethod: 'Auto', hospitalArrivedAt: null, handoverSource: 'Dispatcher', handoverBy: 'Hana', handedOverAt: null },
    } as unknown as DispatchRequest;
    expect(states(factsFromDispatch(request))).toBe('accepted:done atPatient:done onBoard:done atHospital:done handover:done');
  });

  it('the driver and dispatch views of the same moment give the same steps', () => {
    const fromDriver = factsFromDriver(driver({ status: 'PickedUp', requestStatus: 'PatientPickedUp', arrivalMethod: 'Auto', pickupConfirmedSource: 'Driver', pickupConfirmedBy: 'Dev' }));
    const fromDispatch = factsFromDispatch({
      status: 'PatientPickedUp', activeAssignment: { status: 'PickedUp', arrivalMethod: 'Auto', pickupConfirmedSource: 'Driver' },
      trip: { arrivalMethod: 'Auto', pickupSource: 'Driver', pickupBy: 'Dev' },
    } as unknown as DispatchRequest);
    expect(states(fromDriver)).toBe(states(fromDispatch));
    expect(buildTripTimeline(fromDriver).map((s) => s.via)).toEqual(buildTripTimeline(fromDispatch).map((s) => s.via));
  });
});

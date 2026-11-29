import type { AmbulanceRequestStatus, AssignmentStatus, DispatchRequest, DriverAssignment } from '../types/ambulance';

export type StepKey = 'accepted' | 'atPatient' | 'onBoard' | 'atHospital' | 'handover';
export type StepState = 'done' | 'current' | 'todo';

export interface TimelineStep {
  key: StepKey;
  label: string;
  state: StepState;
  /** Who or what recorded it: "GPS", "Manual (driver)", "Driver", "Dispatch (Hana Admin)". Null until it has happened. */
  via: string | null;
  at: string | null;
}

/** Everything the progress list needs, whichever screen it comes from (the driver's or the dispatch desk's). */
export interface TripFacts {
  /** The assignment's status, or null when there is no active assignment (not assigned yet, or already completed). */
  assignmentStatus: AssignmentStatus | null;
  requestStatus: AmbulanceRequestStatus;
  arrivalMethod?: string | null;
  arrivedAt?: string | null;
  pickupSource?: string | null;
  pickupBy?: string | null;
  pickedUpAt?: string | null;
  hospitalArrivalMethod?: string | null;
  hospitalArrivedAt?: string | null;
  handoverSource?: string | null;
  handoverBy?: string | null;
  handedOverAt?: string | null;
}

const ACCEPTED_OR_LATER: AssignmentStatus[] = ['Accepted', 'EnRoute', 'Arrived', 'PickedUp', 'Completed'];

function viaArrival(method: string | null | undefined): string | null {
  if (method === 'Auto') return 'GPS';
  if (method === 'Manual') return 'Manual (driver)';
  return null;
}

function viaPerson(source: string | null | undefined, by: string | null | undefined): string | null {
  if (source === 'Driver') return by ? `Driver (${by})` : 'Driver';
  if (source === 'Dispatcher') return by ? `Dispatch (${by})` : 'Dispatch';
  return null;
}

/**
 * The five steps of a trip, in order, with the first unfinished one marked "current". Steps already done show who recorded them,
 * so a status updated by GPS is clearly told apart from one confirmed by a person.
 */
export function buildTripTimeline(facts: TripFacts): TimelineStep[] {
  const status = facts.assignmentStatus;
  const completed = status === 'Completed' || Boolean(facts.handoverSource) || facts.requestStatus === 'Completed';
  const done: Record<StepKey, boolean> = {
    accepted: completed || (status !== null && ACCEPTED_OR_LATER.includes(status)),
    atPatient: completed || status === 'Arrived' || status === 'PickedUp',
    onBoard: completed || status === 'PickedUp',
    atHospital: completed || facts.requestStatus === 'AtHospital',
    handover: completed,
  };
  const order: StepKey[] = ['accepted', 'atPatient', 'onBoard', 'atHospital', 'handover'];
  const labels: Record<StepKey, string> = {
    accepted: 'Assignment accepted',
    atPatient: 'Arrived at the patient',
    onBoard: 'Patient on board',
    atHospital: 'Arrived at the hospital',
    handover: 'Patient handed over',
  };
  const via: Record<StepKey, string | null> = {
    accepted: done.accepted ? 'Driver' : null,
    atPatient: done.atPatient ? viaArrival(facts.arrivalMethod) : null,
    onBoard: done.onBoard ? viaPerson(facts.pickupSource, facts.pickupBy) : null,
    atHospital: done.atHospital ? viaArrival(facts.hospitalArrivalMethod) : null,
    handover: done.handover ? viaPerson(facts.handoverSource, facts.handoverBy) : null,
  };
  const at: Record<StepKey, string | null> = {
    accepted: null,
    atPatient: done.atPatient ? facts.arrivedAt ?? null : null,
    onBoard: done.onBoard ? facts.pickedUpAt ?? null : null,
    atHospital: done.atHospital ? facts.hospitalArrivedAt ?? null : null,
    handover: done.handover ? facts.handedOverAt ?? null : null,
  };

  const firstOpen = order.find((key) => !done[key]);
  const active = status !== null && status !== 'Declined' && status !== 'Cancelled';
  return order.map((key) => ({
    key,
    label: labels[key],
    state: done[key] ? 'done' : key === firstOpen && active ? 'current' : 'todo',
    via: via[key],
    at: at[key],
  }));
}

export function factsFromDriver(a: DriverAssignment): TripFacts {
  return {
    assignmentStatus: a.status,
    requestStatus: a.requestStatus,
    arrivalMethod: a.arrivalMethod,
    pickupSource: a.pickupConfirmedSource,
    pickupBy: a.pickupConfirmedBy,
    hospitalArrivalMethod: a.hospitalArrivalMethod,
    hospitalArrivedAt: a.hospitalArrivedAt,
  };
}

export function factsFromDispatch(r: DispatchRequest): TripFacts {
  const trip = r.trip ?? null;
  return {
    assignmentStatus: r.activeAssignment?.status ?? (trip?.handoverSource ? 'Completed' : null),
    requestStatus: r.status,
    arrivalMethod: trip?.arrivalMethod ?? r.activeAssignment?.arrivalMethod,
    arrivedAt: trip?.arrivedAt ?? r.activeAssignment?.arrivedAt,
    pickupSource: trip?.pickupSource ?? r.activeAssignment?.pickupConfirmedSource,
    pickupBy: trip?.pickupBy,
    pickedUpAt: trip?.pickedUpAt ?? r.activeAssignment?.pickedUpAt,
    hospitalArrivalMethod: trip?.hospitalArrivalMethod ?? r.activeAssignment?.hospitalArrivalMethod,
    hospitalArrivedAt: trip?.hospitalArrivedAt,
    handoverSource: trip?.handoverSource,
    handoverBy: trip?.handoverBy,
    handedOverAt: trip?.handedOverAt,
  };
}

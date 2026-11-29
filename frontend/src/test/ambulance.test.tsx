import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { AuthUser } from '../types/api';
import type { Ambulance, DispatchAssignment, DispatchRequest, Provider, PublicTracking } from '../types/ambulance';

// ---- mocks -------------------------------------------------------------------------------------------------------
const auth: { user: AuthUser | null; loading: boolean } = { user: null, loading: false };
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user, loading: auth.loading, logout: vi.fn() }) }));

const svc = vi.hoisted(() => ({
  createBooking: vi.fn(), getPublicTracking: vi.fn(), listAmbulances: vi.fn(), getAvailable: vi.fn(), listProviders: vi.fn(),
  decideProvider: vi.fn(), createProvider: vi.fn(), listProviderDrivers: vi.fn(), createProviderDriver: vi.fn(),
  listRequests: vi.fn(), getRequest: vi.fn(), getFleet: vi.fn(), getActiveAssignments: vi.fn(), assignAmbulance: vi.fn(),
  acceptRequest: vi.fn(), rejectRequest: vi.fn(), cancelRequest: vi.fn(), completeRequest: vi.fn(), confirmPickup: vi.fn(), confirmHandover: vi.fn(), linkPatient: vi.fn(),
  getMyAssignment: vi.fn(), sendLocation: vi.fn(), acceptAssignment: vi.fn(), declineAssignment: vi.fn(), startTrip: vi.fn(),
  markArrived: vi.fn(), markHospitalArrived: vi.fn(), markPatientPickedUp: vi.fn(), completeTrip: vi.fn(), updateAmbulance: vi.fn(), createAmbulance: vi.fn(),
  setAvailability: vi.fn(), setDriver: vi.fn(), listDrivers: vi.fn(), createHospitalDriver: vi.fn(),
}));
vi.mock('../services/ambulanceService', () => ({ ambulanceService: svc, TRACKING_TOKEN_HEADER: 'X-Tracking-Token' }));

const rt = vi.hoisted(() => ({
  tracking: null as null | { onTracking: (v: unknown) => void; onLocation: (u: unknown) => void; onArrived: () => void; onStateChange: (s: string) => void },
  dispatch: null as null | Record<string, (x: unknown) => void>,
  stop: vi.fn(async () => undefined),
}));
vi.mock('../services/ambulanceRealtime', () => ({
  startTrackingRealtime: vi.fn((_n: string, _t: string, handlers: never) => { rt.tracking = handlers; return { stop: rt.stop }; }),
  startDispatchRealtime: vi.fn((handlers: never) => { rt.dispatch = handlers; return { stop: rt.stop }; }),
}));

vi.mock('../services/patientService', () => ({ patientService: { getPage: vi.fn().mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 8 }) } }));
vi.mock('../services/emergencyService', () => ({ emergencyService: { getLookup: vi.fn().mockResolvedValue({ doctors: [], beds: [] }), register: vi.fn() } }));

// Leaflet needs a real browser layout engine; the map is replaced by a stub that exposes what the pages hand to it.
vi.mock('../components/AmbulanceMap', () => ({
  DEFAULT_MAP_CENTER: [22.5, 79], DEFAULT_MAP_ZOOM: 5,
  AmbulanceMap: ({ markers = [], onSelectPoint, ariaLabel }: { markers?: { id: string; kind: string; label: string; stale?: boolean }[]; onSelectPoint?: (a: number, b: number) => void; ariaLabel?: string }) => (
    <div role="region" aria-label={ariaLabel}>
      {onSelectPoint && <button type="button" onClick={() => onSelectPoint(9.5, 77.6)}>tap-map</button>}
      {markers.map((m) => <span key={m.id} data-testid="marker">{m.kind}:{m.label}{m.stale ? ':stale' : ''}</span>)}
    </div>
  ),
}));
vi.mock('../pages/DashboardPage', () => ({ DashboardPage: () => <div data-testid="dashboard-stub" /> }));
vi.mock('../layouts/MainLayout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { MainLayout: () => <div data-testid="main-layout"><Outlet /></div> };
});

import { ToastProvider } from '../contexts/ToastContext';
import { AppRoutes } from '../routes/AppRoutes';
import { PublicAmbulanceBookingPage } from '../pages/PublicAmbulanceBookingPage';
import { PublicAmbulanceTrackingPage, readTokenFromHash } from '../pages/PublicAmbulanceTrackingPage';
import { AmbulanceDispatchPage } from '../pages/AmbulanceDispatchPage';
import { AmbulanceProvidersPage } from '../pages/AmbulanceProvidersPage';
import { AmbulanceDriverPage } from '../pages/AmbulanceDriverPage';
import { GpsStatusIndicator } from '../components/GpsStatusIndicator';
import { deriveTrackingState, GPS_STALE_AFTER_MS, useAmbulanceGps } from '../hooks/useAmbulanceGps';
import { ApiError } from '../services/apiClient';

// ---- helpers -----------------------------------------------------------------------------------------------------
const userWith = (permissions: string[], role = 'Receptionist'): AuthUser => ({ id: 'u1', email: 'u@x.test', firstName: 'Test', lastName: 'User', role, permissions });

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}{location.hash}</div>;
}

function renderAt(route: string, ui: ReactNode, path = '*') {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path={path} element={ui} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

const iso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();

const tracking = (over: Partial<PublicTracking> = {}): PublicTracking => ({
  requestNumber: 'AMB-2026-000007', status: 'Dispatched', statusLabel: 'Ambulance is on the way', createdAt: iso(-600000), serverTime: iso(),
  destination: { latitude: 9.45, longitude: 77.55, address: 'NH 44 toll plaza' }, assignmentStatusLabel: 'On the way to you',
  vehicleNumber: 'TN 01 AB 1001', ambulanceType: 'AdvancedLifeSupport', isTrackingActive: true,
  location: { latitude: 9.4, longitude: 77.5, accuracyMeters: 10, speedKmh: 40, updatedAt: iso(-3000) }, distanceKm: 6.2, etaMinutes: 11,
  trail: [], timeline: [{ status: 'Requested', at: iso(-600000) }, { status: 'Dispatched', at: iso(-60000) }], ...over,
});

const requestRow = (over: Partial<DispatchRequest> = {}): DispatchRequest => ({
  id: 'r-1', requestNumber: 'AMB-2026-000001', status: 'Requested', statusReason: null, latitude: 9.45, longitude: 77.55, address: 'Highway junction',
  emergencyType: 'Accident', injuredCount: 3, requesterName: 'Witness', contactPhone: '555-0100', description: 'Two vehicles', createdAt: iso(-120000),
  patientId: null, patientNumber: null, patientName: null, activeAssignment: null, history: null, ...over,
});

const ambulanceRow = (over: Partial<Ambulance> = {}): Ambulance => ({
  id: 'a-1', vehicleNumber: 'TN 01 AB 1001', type: 'AdvancedLifeSupport', ownerType: 'Hospital', providerId: null, providerName: null, providerStatus: null,
  make: null, model: null, year: null, capacity: 2, notes: null, status: 'Available', isActive: true, driverUserId: 'd-1', driverName: 'Dev Driver', driverPhone: '555-0111',
  location: null, dispatchEligible: true, ineligibleReason: null, distanceKm: 2.4, activeRequestId: null, activeRequestNumber: null, activeAssignmentStatus: null, ...over,
});

const providerRow = (over: Partial<Provider> = {}): Provider => ({
  id: 'p-1', name: 'Alpha Ambulances', contactPerson: 'Pat', email: 'a@p.test', phone: '555-0100', address: '1 Fleet St', licenseNumber: 'LIC-A', notes: null,
  status: 'Pending', statusReason: null, reviewedAt: null, reviewedBy: null, createdAt: iso(-86400000), ambulanceCount: 2, availableAmbulanceCount: 1, driverCount: 2, ...over,
});

function mockGeolocation(impl: Partial<Geolocation>) {
  Object.defineProperty(navigator, 'geolocation', { value: impl, configurable: true });
}

beforeEach(() => {
  auth.user = null;
  auth.loading = false;
  svc.listRequests.mockResolvedValue([]);
  svc.getFleet.mockResolvedValue([]);
  svc.getActiveAssignments.mockResolvedValue([]);
  svc.getAvailable.mockResolvedValue([]);
  svc.listAmbulances.mockResolvedValue([]);
  svc.listProviders.mockResolvedValue([]);
  svc.getMyAssignment.mockResolvedValue(null);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); rt.tracking = null; rt.dispatch = null; });

// =====================================================================================================================
describe('Public booking form', () => {
  it('needs no login, shows every required field, and asks for a location before submitting', async () => {
    renderAt('/ambulance/request', <PublicAmbulanceBookingPage />);

    expect(screen.getByRole('heading', { name: /Emergency ambulance request/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Get my current location/i })).toBeTruthy();
    for (const label of [/Accident address/i, /Emergency type/i, /Number of injured people/i, /Your name/i, /Contact number/i, /Additional details/i]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }

    fireEvent.click(screen.getByRole('button', { name: /Submit ambulance request/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Choose the accident location/);
    expect(svc.createBooking).not.toHaveBeenCalled();
  });

  it('books with a manually selected map location, fills the address if left blank, and shows the confirmation with the tracking link', async () => {
    svc.createBooking.mockResolvedValue({ requestNumber: 'AMB-2026-000042', trackingToken: 'T'.repeat(43), trackingPath: `/ambulance/track/AMB-2026-000042#t=${'T'.repeat(43)}`, status: 'Requested', createdAt: iso() });
    renderAt('/ambulance/request', <PublicAmbulanceBookingPage />);

    fireEvent.click(screen.getByText('tap-map'));                         // manual selection on the map
    fireEvent.change(screen.getByLabelText(/Number of injured people/i), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit ambulance request/i }));

    await waitFor(() => expect(svc.createBooking).toHaveBeenCalledTimes(1));
    expect(svc.createBooking).toHaveBeenCalledWith(expect.objectContaining({
      latitude: 9.5, longitude: 77.6, emergencyType: 'Accident', injuredCount: 2, address: expect.stringContaining('Pinned on map'),
    }));
    expect((await screen.findByTestId('request-number')).textContent).toBe('AMB-2026-000042');
    expect((screen.getByLabelText('Tracking link') as HTMLTextAreaElement).value).toContain('/ambulance/track/AMB-2026-000042#t=');
  });

  it('cannot be submitted twice while a request is in flight', async () => {
    let finish: (v: unknown) => void = () => undefined;
    svc.createBooking.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderAt('/ambulance/request', <PublicAmbulanceBookingPage />);
    fireEvent.click(screen.getByText('tap-map'));
    const submit = screen.getByRole('button', { name: /Submit ambulance request/i });

    fireEvent.click(submit); fireEvent.click(submit); fireEvent.click(submit);
    expect(svc.createBooking).toHaveBeenCalledTimes(1);
    finish({ requestNumber: 'AMB-1', trackingToken: 'x'.repeat(43), trackingPath: '/ambulance/track/AMB-1#t=x', status: 'Requested', createdAt: iso() });
  });

  it('explains rate limiting without losing what the person typed', async () => {
    svc.createBooking.mockRejectedValue(new ApiError('Too many requests.', { status: 429 }));
    renderAt('/ambulance/request', <PublicAmbulanceBookingPage />);
    fireEvent.click(screen.getByText('tap-map'));
    fireEvent.change(screen.getByLabelText(/Accident address/i), { target: { value: 'Near the bridge' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit ambulance request/i }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/Too many requests from this connection/);
    expect((screen.getByLabelText(/Accident address/i) as HTMLInputElement).value).toBe('Near the bridge');
  });
});

describe('GPS permission denied on the booking page', () => {
  it('shows a friendly message and lets the person choose the location on the map instead', async () => {
    mockGeolocation({ getCurrentPosition: (_ok, fail) => fail?.({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError) });
    renderAt('/ambulance/request', <PublicAmbulanceBookingPage />);

    fireEvent.click(screen.getByRole('button', { name: /Get my current location/i }));
    expect((await screen.findByText(/Location permission was denied/i)).textContent).toMatch(/tap the map/i);
    expect(screen.getByText(/No location selected yet/i)).toBeTruthy();

    fireEvent.click(screen.getByText('tap-map'));                          // manual selection still works
    expect(await screen.findByText(/9\.50000, 77\.60000/)).toBeTruthy();
  });

  it('uses the GPS position when permission is granted', async () => {
    mockGeolocation({ getCurrentPosition: (ok) => ok({ coords: { latitude: 12.97, longitude: 77.59, accuracy: 18 }, timestamp: Date.now() } as GeolocationPosition) });
    renderAt('/ambulance/request', <PublicAmbulanceBookingPage />);

    fireEvent.click(screen.getByRole('button', { name: /Get my current location/i }));
    expect(await screen.findByText(/12\.97000, 77\.59000/)).toBeTruthy();
    expect(screen.getByText(/GPS accuracy about 18 m/)).toBeTruthy();
  });
});

// =====================================================================================================================
describe('Public tracking page', () => {
  const token = 'K'.repeat(43);
  const open = () => renderAt(`/ambulance/track/AMB-2026-000007#t=${token}`, <PublicAmbulanceTrackingPage />, '/ambulance/track/:requestNumber');

  it('reads the secret from the URL fragment', () => {
    expect(readTokenFromHash(`#t=${token}`)).toBe(token);
    expect(readTokenFromHash('')).toBe('');
    expect(readTokenFromHash('#x=1')).toBe('');
  });

  it('sends the token to the API and shows status, vehicle, ETA, destination and a live position', async () => {
    svc.getPublicTracking.mockResolvedValue(tracking());
    open();

    expect((await screen.findByTestId('status-label')).textContent).toBe('Ambulance is on the way');
    expect(svc.getPublicTracking).toHaveBeenCalledWith('AMB-2026-000007', token, expect.anything());
    expect(screen.getByTestId('vehicle').textContent).toBe('TN 01 AB 1001');
    expect(screen.getByText(/About/).textContent).toMatch(/11 min/);
    expect(screen.getByTestId('gps-state').getAttribute('data-state')).toBe('live');
    expect(screen.getAllByTestId('marker').map((m) => m.textContent)).toEqual(['incident:Accident location', 'ambulance:TN 01 AB 1001']);
    expect(rt.tracking).not.toBeNull();                                    // live connection was started for this request
  });

  it('never shows a stale position as live', async () => {
    svc.getPublicTracking.mockResolvedValue(tracking({ location: { latitude: 9.4, longitude: 77.5, accuracyMeters: null, speedKmh: null, updatedAt: iso(-120000) } }));
    open();

    await screen.findByTestId('status-label');
    expect(screen.getByTestId('gps-state').getAttribute('data-state')).toBe('stale');
    expect(screen.getByText(/may be out of date/i)).toBeTruthy();
    expect(screen.getAllByTestId('marker').some((m) => m.textContent?.endsWith(':stale'))).toBe(true);
    expect(screen.queryByText(/This is only an estimate/)).toBeNull();      // no ETA from an old position
  });

  it('updates the position when a live message arrives', async () => {
    svc.getPublicTracking.mockResolvedValue(tracking({ location: null, isTrackingActive: false, etaMinutes: null, distanceKm: null }));
    open();
    await screen.findByTestId('status-label');
    expect(screen.getByTestId('gps-state').getAttribute('data-state')).toBe('inactive');

    act(() => rt.tracking!.onLocation({ location: { latitude: 9.41, longitude: 77.51, accuracyMeters: 5, speedKmh: 30, updatedAt: iso() }, distanceKm: 3, etaMinutes: 6, serverTime: iso() }));
    await waitFor(() => expect(screen.getByTestId('gps-state').getAttribute('data-state')).toBe('live'));
    expect(screen.getByText(/About/).textContent).toMatch(/6 min/);
  });

  it('without the token it opens nothing and does not call the API', async () => {
    renderAt('/ambulance/track/AMB-2026-000007', <PublicAmbulanceTrackingPage />, '/ambulance/track/:requestNumber');

    expect(await screen.findByText(/request number alone cannot open it/i)).toBeTruthy();
    expect(svc.getPublicTracking).not.toHaveBeenCalled();
    expect(rt.tracking).toBeNull();
  });

  it('shows a clear message for a wrong token / unknown request', async () => {
    svc.getPublicTracking.mockRejectedValue(new ApiError('Tracking information was not found.', { status: 404 }));
    open();

    expect((await screen.findByRole('alert')).textContent).toMatch(/could not find this request/i);
  });
});

// =====================================================================================================================
describe('Driver GPS status', () => {
  it('derives an honest tracking state', () => {
    const base = { active: true, permission: 'granted' as const, online: true, lastFix: null, lastFixAt: 1000, lastDeliveredAt: 1000, consecutiveFailures: 0 };
    expect(deriveTrackingState({ ...base, active: false }, 2000)).toBe('inactive');
    expect(deriveTrackingState({ ...base, permission: 'denied' }, 2000)).toBe('denied');
    expect(deriveTrackingState({ ...base, permission: 'unavailable' }, 2000)).toBe('unavailable');
    expect(deriveTrackingState({ ...base, online: false }, 2000)).toBe('offline');
    expect(deriveTrackingState({ ...base, lastFixAt: null }, 2000)).toBe('starting');
    expect(deriveTrackingState(base, 1000 + GPS_STALE_AFTER_MS - 1)).toBe('live');
    expect(deriveTrackingState(base, 1000 + GPS_STALE_AFTER_MS + 1)).toBe('stale');
    expect(deriveTrackingState({ ...base, consecutiveFailures: 3 }, 2000)).toBe('not-delivering');
  });

  it('the indicator never says Live for a stale or undelivered position, and tells the driver to keep the page open', () => {
    const { rerender } = render(<GpsStatusIndicator state="live" lastUpdate={Date.now() - 2000} online />);
    expect(screen.getByTestId('gps-state').textContent).toBe('Live');

    rerender(<GpsStatusIndicator state="stale" lastUpdate={Date.now() - 60000} online />);
    expect(screen.getByTestId('gps-state').textContent).toBe('Location out of date');
    expect(screen.getByText(/OUT OF DATE/)).toBeTruthy();

    rerender(<GpsStatusIndicator state="offline" lastUpdate={Date.now() - 5000} online={false} />);
    expect(screen.getByText('No internet')).toBeTruthy();
    expect(screen.getByText(/You are offline/)).toBeTruthy();

    rerender(<GpsStatusIndicator state="live" lastUpdate={Date.now()} online backgrounded />);
    expect(screen.getByText(/keep this page open and the screen on/i)).toBeTruthy();

    rerender(<GpsStatusIndicator state="denied" lastUpdate={null} online />);
    expect(screen.getByText(/permission was denied/i)).toBeTruthy();
  });

  describe('watchPosition hook', () => {
    type Success = (p: GeolocationPosition) => void;
    type Failure = (e: GeolocationPositionError) => void;
    const watch = { success: null as Success | null, failure: null as Failure | null, clear: vi.fn(), start: vi.fn() };
    const position = (lat = 9.4, lon = 77.5): GeolocationPosition => ({ coords: { latitude: lat, longitude: lon, accuracy: 9, speed: 10, heading: 90, altitude: null, altitudeAccuracy: null }, timestamp: Date.now() } as GeolocationPosition);

    beforeEach(() => {
      vi.useFakeTimers();
      watch.success = null; watch.failure = null; watch.clear = vi.fn(); watch.start = vi.fn();
      mockGeolocation({
        watchPosition: (ok: Success, fail: Failure) => { watch.start(); watch.success = ok; watch.failure = fail; return 7; },
        clearWatch: watch.clear,
      });
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    });

    it('goes live on the first fix, sends it at once, then about every 7 seconds', async () => {
      const send = vi.fn().mockResolvedValue({ accepted: true, reason: null, serverTime: iso() });
      const { result } = renderHook(() => useAmbulanceGps({ active: true, send }));
      expect(result.current.state).toBe('starting');

      await act(async () => { watch.success!(position()); });
      expect(result.current.state).toBe('live');
      expect(send).toHaveBeenCalledTimes(1);                                // first fix goes out immediately

      await act(async () => { vi.advanceTimersByTime(7100); watch.success!(position(9.41, 77.51)); });
      await act(async () => { vi.advanceTimersByTime(100); });
      expect(send.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(send.mock.calls[0][0]).toEqual(expect.objectContaining({ latitude: 9.4, longitude: 77.5, accuracyMeters: 9, speedKmh: 36 }));
    });

    it('reports a denied permission and an unavailable GPS', async () => {
      const send = vi.fn();
      const { result } = renderHook(() => useAmbulanceGps({ active: true, send }));

      await act(async () => { watch.failure!({ code: 1, message: 'denied' } as GeolocationPositionError); });
      expect(result.current.state).toBe('denied');
      expect(result.current.message).toMatch(/permission was denied/i);
      expect(send).not.toHaveBeenCalled();

      await act(async () => { watch.failure!({ code: 2, message: 'unavailable' } as GeolocationPositionError); });
      expect(result.current.state).toBe('unavailable');
    });

    it('becomes stale when no new fix arrives, and never claims to be live', async () => {
      const send = vi.fn().mockResolvedValue({ accepted: true, reason: null, serverTime: iso() });
      const { result } = renderHook(() => useAmbulanceGps({ active: true, send }));
      await act(async () => { watch.success!(position()); });
      expect(result.current.state).toBe('live');

      await act(async () => { vi.advanceTimersByTime(GPS_STALE_AFTER_MS + 4000); });
      expect(result.current.state).toBe('stale');
    });

    it('stops sending while offline and resumes (immediately) when the connection returns', async () => {
      const send = vi.fn().mockResolvedValue({ accepted: true, reason: null, serverTime: iso() });
      const { result } = renderHook(() => useAmbulanceGps({ active: true, send }));
      await act(async () => { watch.success!(position()); });
      expect(send).toHaveBeenCalledTimes(1);

      await act(async () => { window.dispatchEvent(new Event('offline')); });
      expect(result.current.state).toBe('offline');
      await act(async () => { vi.advanceTimersByTime(15000); });
      expect(send).toHaveBeenCalledTimes(1);                                // nothing is sent while offline

      await act(async () => { watch.success!(position(9.42, 77.52)); window.dispatchEvent(new Event('online')); });
      await act(async () => { vi.advanceTimersByTime(50); });
      expect(send.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(result.current.online).toBe(true);
    });

    it('flags a location that cannot be delivered after repeated failures', async () => {
      const send = vi.fn().mockRejectedValue(new Error('network'));
      const { result } = renderHook(() => useAmbulanceGps({ active: true, send }));
      await act(async () => { watch.success!(position()); });
      for (let i = 0; i < 3; i += 1) {
        await act(async () => { vi.advanceTimersByTime(7100); watch.success!(position(9.4 + i / 100, 77.5)); });
      }
      expect(result.current.state).toBe('not-delivering');
    });

    it('warns when the tab goes to the background, and stops the GPS watch when the trip ends', async () => {
      const send = vi.fn().mockResolvedValue({ accepted: true, reason: null, serverTime: iso() });
      const { result, rerender } = renderHook(({ active }) => useAmbulanceGps({ active, send }), { initialProps: { active: true } });
      await act(async () => { watch.success!(position()); });

      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
      expect(result.current.backgrounded).toBe(true);
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
      expect(watch.start.mock.calls.length).toBeGreaterThanOrEqual(2);       // the watch is re-armed after a possible suspension

      rerender({ active: false });
      expect(watch.clear).toHaveBeenCalled();
      expect(result.current.state).toBe('inactive');
      expect(result.current.lastFix).toBeNull();
    });
  });

  describe('GPS-assisted driver workflow', () => {
    const driverAssignment = (over: Record<string, unknown> = {}) => ({
      assignmentId: 'as-1', status: 'Pending', requestNumber: 'AMB-2026-000009', requestStatus: 'Assigned', latitude: 9.45, longitude: 77.55, address: 'NH 44',
      emergencyType: 'Accident', injuredCount: 2, requesterName: 'Witness', contactPhone: '555-0100', description: 'Collision', vehicleNumber: 'TN 01 AB 1001',
      ambulanceType: 'AdvancedLifeSupport', assignedAt: iso(-60000), serverTime: iso(), trackingRequired: false,
      hospitalName: 'City General', hospitalLatitude: 9.5, hospitalLongitude: 77.6, autoPickupArrival: true, autoHospitalArrival: true, maxAccuracyMeters: 50, ...over,
    });
    const asDriver = () => { auth.user = userWith(['ambulances.driver.status', 'ambulances.driver.location'], 'Ambulance Driver'); };
    const names = (re: RegExp) => screen.queryByRole('button', { name: re });

    it('Accept starts the trip and GPS in ONE tap: there is no separate Start trip step', async () => {
      asDriver();
      const watchPosition = vi.fn().mockReturnValue(3);
      mockGeolocation({ watchPosition, clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment());
      svc.acceptAssignment.mockResolvedValue(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }));
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);

      expect((await screen.findByTestId('driver-request')).textContent).toBe('AMB-2026-000009');
      expect(screen.getByTestId('driver-pickup').textContent).toBe('NH 44');
      expect(screen.getByTestId('driver-hospital').textContent).toBe('City General');
      expect(screen.getByRole('link', { name: /Navigate to the accident/i }).getAttribute('href')).toContain('destination=9.45,77.55');
      expect(watchPosition).not.toHaveBeenCalled();                                  // not tracking before the assignment is accepted
      expect(names(/Start trip/i)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: /Accept assignment/i }));

      await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1));           // GPS starts right after accepting
      expect(svc.startTrip).not.toHaveBeenCalled();
      expect(svc.acceptAssignment).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('driver-stage').textContent).toMatch(/Heading to the patient/i);
      expect(screen.getByTestId('gps-state')).toBeTruthy();
      expect(screen.getByRole('region', { name: /Route map/i }).textContent).toContain('hospital:City General');
      // travelling to the pickup: the only manual control is the quiet fallback (no warning while GPS is healthy), no confirm buttons
      expect(screen.queryByText(/GPS is not working|accuracy is too low/i)).toBeNull();
      expect(screen.getAllByRole('button', { name: /I am at the patient/i })).toHaveLength(1);
      expect(names(/Confirm patient/i)).toBeNull();
      expect(screen.getByRole('list', { name: /Trip progress/i })).toBeTruthy();
      expect(screen.getByTestId('trip-step-atPatient').getAttribute('data-state')).toBe('current');
    });

    it('at the patient the only action is "Confirm patient picked up"; afterwards the driver just drives', async () => {
      asDriver();
      mockGeolocation({ watchPosition: vi.fn().mockReturnValue(3), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({ status: 'Arrived', requestStatus: 'Arrived', trackingRequired: true, arrivalMethod: 'Auto' }));
      svc.markPatientPickedUp.mockResolvedValue(driverAssignment({ status: 'PickedUp', requestStatus: 'PatientPickedUp', trackingRequired: true }));
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);

      const confirm = await screen.findByRole('button', { name: /Confirm patient picked up/i });
      expect(screen.getByTestId('driver-stage').textContent).toMatch(/at the patient/i);
      expect(names(/Confirm patient handover/i)).toBeNull();
      fireEvent.click(confirm);

      await waitFor(() => expect(screen.getByTestId('driver-stage').textContent).toMatch(/Heading to the hospital/i));
      expect(svc.markPatientPickedUp).toHaveBeenCalledTimes(1);
      expect(names(/Confirm patient/i)).toBeNull();                                  // nothing to press while driving
      expect(screen.getByRole('link', { name: /Navigate to the hospital/i }).getAttribute('href')).toContain('destination=9.5,77.6');
    });

    it('at the hospital the only action is "Confirm patient handover", which completes the trip', async () => {
      asDriver();
      mockGeolocation({ watchPosition: vi.fn().mockReturnValue(3), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({ status: 'PickedUp', requestStatus: 'AtHospital', trackingRequired: true }));
      svc.completeTrip.mockResolvedValue(null);
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);

      fireEvent.click(await screen.findByRole('button', { name: /Confirm patient handover/i }));

      expect(await screen.findByText(/No active assignment/i)).toBeTruthy();
      expect(svc.completeTrip).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/no longer active/i)).toBeNull();                      // finishing it yourself is not an "it disappeared" surprise
    });

    it('offers the manual arrival fallback only when GPS cannot do the job, and the fallback uses the existing endpoint', async () => {
      asDriver();
      svc.getMyAssignment.mockResolvedValue(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }));
      svc.markArrived.mockResolvedValue(driverAssignment({ status: 'Arrived', requestStatus: 'Arrived', trackingRequired: true, arrivalMethod: 'Manual' }));

      // healthy GPS, still waiting for the first fix: the fallback stays quiet (a plain button, no warning)
      mockGeolocation({ watchPosition: vi.fn().mockReturnValue(3), clearWatch: vi.fn() });
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);
      await screen.findByTestId('driver-stage');
      expect(screen.getAllByRole('button', { name: /I am at the patient/i })).toHaveLength(1);
      expect(screen.queryByText(/GPS is not working/i)).toBeNull();
      cleanup();

      // permission denied: the fallback appears with the reason
      mockGeolocation({ watchPosition: vi.fn((_ok: unknown, fail: (e: GeolocationPositionError) => void) => { fail({ code: 1, message: 'denied' } as GeolocationPositionError); return 3; }), clearWatch: vi.fn() });
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);
      expect(await screen.findByText(/GPS is not working, so arrival cannot be detected automatically/i)).toBeTruthy();
      expect(screen.getAllByText(/permission was denied/i).length).toBeGreaterThan(0);   // the clear "GPS permission is disabled" message

      fireEvent.click(screen.getByRole('button', { name: /I am at the patient/i }));
      await waitFor(() => expect(svc.markArrived).toHaveBeenCalledTimes(1));
      expect(await screen.findByRole('button', { name: /Confirm patient picked up/i })).toBeTruthy();
    });

    it('uses the hospital fallback endpoint when the hospital location is not configured', async () => {
      asDriver();
      mockGeolocation({ watchPosition: vi.fn().mockReturnValue(3), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({
        status: 'PickedUp', requestStatus: 'PatientPickedUp', trackingRequired: true, hospitalName: null, hospitalLatitude: null, hospitalLongitude: null, autoHospitalArrival: false,
      }));
      svc.markHospitalArrived.mockResolvedValue(driverAssignment({ status: 'PickedUp', requestStatus: 'AtHospital', trackingRequired: true }));
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);

      expect(await screen.findByText(/hospital location is not set up/i)).toBeTruthy();
      expect(screen.getByTestId('driver-hospital').textContent).toMatch(/Not set up/i);
      fireEvent.click(screen.getByRole('button', { name: /I am at the hospital/i }));

      expect(await screen.findByRole('button', { name: /Confirm patient handover/i })).toBeTruthy();
      expect(svc.markHospitalArrived).toHaveBeenCalledTimes(1);
    });

    it('when the SERVER reports an automatic arrival the screen refreshes at once and shows the next action', async () => {
      asDriver();
      let onFix: ((position: GeolocationPosition) => void) | null = null;
      mockGeolocation({ watchPosition: vi.fn((ok: (p: GeolocationPosition) => void) => { onFix = ok; return 3; }), clearWatch: vi.fn() });
      svc.getMyAssignment
        .mockResolvedValueOnce(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }))
        .mockResolvedValue(driverAssignment({ status: 'Arrived', requestStatus: 'Arrived', trackingRequired: true, arrivalMethod: 'Auto' }));
      svc.sendLocation.mockResolvedValue({ accepted: true, reason: null, serverTime: iso(), arrivalEvent: 'ArrivedAtPickup' });
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);
      await screen.findByTestId('driver-stage');
      expect(names(/Confirm patient picked up/i)).toBeNull();

      await act(async () => {
        onFix!({ coords: { latitude: 9.45, longitude: 77.55, accuracy: 10, speed: 0, heading: null, altitude: null, altitudeAccuracy: null }, timestamp: Date.now() } as unknown as GeolocationPosition);
      });

      expect(await screen.findByRole('button', { name: /Confirm patient picked up/i })).toBeTruthy();
      expect(svc.sendLocation).toHaveBeenCalledTimes(1);
      expect(svc.markArrived).not.toHaveBeenCalled();                                  // the browser never reports arrival itself
    });

    it('warns clearly when the GPS accuracy is too low for automatic arrival', async () => {
      asDriver();
      let onFix: ((position: GeolocationPosition) => void) | null = null;
      mockGeolocation({ watchPosition: vi.fn((ok: (p: GeolocationPosition) => void) => { onFix = ok; return 3; }), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }));
      svc.sendLocation.mockResolvedValue({ accepted: true, reason: null, serverTime: iso() });
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);
      await screen.findByTestId('driver-stage');

      await act(async () => {
        onFix!({ coords: { latitude: 9.3, longitude: 77.4, accuracy: 120, speed: 0, heading: null, altitude: null, altitudeAccuracy: null }, timestamp: Date.now() } as unknown as GeolocationPosition);
      });

      expect((await screen.findAllByText(/GPS accuracy is low/i)).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/50 m or better/i).length).toBeGreaterThan(0);
      expect(await screen.findByRole('button', { name: /I am at the patient/i })).toBeTruthy();   // the fallback is offered for the same reason
    });

    it('shows who recorded each step: GPS for arrivals, a person for the pick-up, and no pick-up button once dispatch confirmed it', async () => {
      asDriver();
      mockGeolocation({ watchPosition: vi.fn().mockReturnValue(3), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({
        status: 'PickedUp', requestStatus: 'PatientPickedUp', trackingRequired: true, arrivalMethod: 'Auto', pickupConfirmedSource: 'Dispatcher', pickupConfirmedBy: 'Hana Admin',
      }));
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);

      await screen.findByTestId('driver-stage');
      expect(screen.getByTestId('trip-step-atPatient-via').textContent).toMatch(/GPS/);
      expect(screen.getByTestId('trip-step-onBoard-via').textContent).toMatch(/Dispatch \(Hana Admin\)/);
      expect(screen.getByTestId('trip-step-onBoard').getAttribute('data-state')).toBe('done');
      expect(screen.getByTestId('trip-step-atHospital').getAttribute('data-state')).toBe('current');
      expect(names(/Confirm patient picked up/i)).toBeNull();                          // already done: the action is hidden, not repeated
      expect(screen.getByTestId('driver-stage').textContent).toMatch(/Heading to the hospital/i);
    });

    it('never offers two buttons for the same action', async () => {
      asDriver();
      mockGeolocation({ watchPosition: vi.fn((_ok: unknown, fail: (e: GeolocationPositionError) => void) => { fail({ code: 1, message: 'denied' } as GeolocationPositionError); return 3; }), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }));
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);

      await screen.findByText(/GPS is not working/i);                                  // the emphasised form of the fallback is showing
      expect(screen.getAllByRole('button', { name: /I am at the patient/i })).toHaveLength(1);
    });

    it('switches the manual arrival button off while the vehicle is moving', async () => {
      asDriver();
      let onFix: ((position: GeolocationPosition) => void) | null = null;
      mockGeolocation({ watchPosition: vi.fn((ok: (p: GeolocationPosition) => void) => { onFix = ok; return 3; }), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }));
      svc.sendLocation.mockResolvedValue({ accepted: true, reason: null, serverTime: iso() });
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);
      await screen.findByTestId('driver-stage');
      expect((screen.getByRole('button', { name: /I am at the patient/i }) as HTMLButtonElement).disabled).toBe(false);

      await act(async () => {
        onFix!({ coords: { latitude: 9.3, longitude: 77.4, accuracy: 8, speed: 12, heading: 90, altitude: null, altitudeAccuracy: null }, timestamp: Date.now() } as unknown as GeolocationPosition);   // 12 m/s = 43 km/h
      });

      await waitFor(() => expect((screen.getByRole('button', { name: /I am at the patient/i }) as HTMLButtonElement).disabled).toBe(true));
      expect(screen.getByText(/Available when you stop/i)).toBeTruthy();
    });

    it('warns when the internet connection is lost, then recovers', async () => {
      asDriver();
      mockGeolocation({ watchPosition: vi.fn().mockReturnValue(3), clearWatch: vi.fn() });
      svc.getMyAssignment.mockResolvedValue(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }));
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);
      await screen.findByTestId('driver-stage');
      expect(screen.queryByText(/No internet connection/i)).toBeNull();

      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      await act(async () => { window.dispatchEvent(new Event('offline')); });
      expect(await screen.findByText(/No internet connection/i)).toBeTruthy();
      expect(await screen.findByText(/GPS is not working, so arrival cannot be detected automatically/i)).toBeTruthy();   // and the fallback is offered

      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      await act(async () => { window.dispatchEvent(new Event('online')); });
      await waitFor(() => expect(screen.queryByText(/No internet connection/i)).toBeNull());
    });

    it('tells the driver when the assignment disappears (for example the dispatcher cancelled it)', async () => {
      asDriver();
      mockGeolocation({ watchPosition: vi.fn().mockReturnValue(3), clearWatch: vi.fn() });
      vi.useFakeTimers({ shouldAdvanceTime: true });
      svc.getMyAssignment
        .mockResolvedValueOnce(driverAssignment({ status: 'EnRoute', requestStatus: 'Dispatched', trackingRequired: true }))
        .mockResolvedValue(null);
      renderAt('/driver/ambulance', <AmbulanceDriverPage />);
      await screen.findByTestId('driver-stage');

      await act(async () => { vi.advanceTimersByTime(9000); });

      expect(await screen.findByText(/no longer active/i)).toBeTruthy();
      expect(screen.getByText(/No active assignment/i)).toBeTruthy();
    });
  });
});

// =====================================================================================================================
describe('Dispatch assignment', () => {
  const staff = () => userWith(['ambulances.requests.read', 'ambulances.requests.manage', 'ambulances.dispatch', 'ambulances.tracking.read', 'ambulances.read']);

  it('lists incoming requests, shows hospital and external ambulances with distance, and assigns the chosen one', async () => {
    auth.user = staff();
    const request = requestRow();
    svc.listRequests.mockResolvedValue([request]);
    svc.getRequest.mockResolvedValue({ ...request, history: [] });
    svc.getAvailable.mockResolvedValue([
      ambulanceRow({ id: 'a-1', vehicleNumber: 'HOSP 1', distanceKm: 1.2 }),
      ambulanceRow({ id: 'a-2', vehicleNumber: 'EXT 7', ownerType: 'External', providerName: 'Alpha Ambulances', providerId: 'p-1', providerStatus: 'Approved', distanceKm: 4.8 }),
    ]);
    svc.assignAmbulance.mockResolvedValue({ ...request, status: 'Assigned' });
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Open request AMB-2026-000001/ }));
    expect((await screen.findByText('Hospital ambulances'))).toBeTruthy();
    expect(screen.getByText('External providers (approved)')).toBeTruthy();
    expect(screen.getByText('1.2 km away')).toBeTruthy();
    expect(screen.getByText('4.8 km away')).toBeTruthy();
    expect(screen.getAllByText(/Driver: Dev Driver/).length).toBe(2);   // both candidate rows show the driver for authorised staff
    expect(svc.getAvailable).toHaveBeenCalledWith('r-1', expect.anything());

    const externalRow = screen.getByText('EXT 7').closest('li') as HTMLElement;
    fireEvent.click(within(externalRow).getByRole('button', { name: 'Assign' }));

    await waitFor(() => expect(svc.assignAmbulance).toHaveBeenCalledWith('r-1', 'a-2'));
  });

  it('shows a conflict from the server (someone else took the ambulance) and refreshes', async () => {
    auth.user = staff();
    const request = requestRow();
    svc.listRequests.mockResolvedValue([request]);
    svc.getRequest.mockResolvedValue({ ...request, history: [] });
    svc.getAvailable.mockResolvedValue([ambulanceRow()]);
    svc.assignAmbulance.mockRejectedValue(new ApiError('This ambulance or this request was just assigned by someone else.', { status: 409 }));
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Open request/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Assign' }));

    expect(await screen.findByText(/just assigned by someone else/i)).toBeTruthy();
    await waitFor(() => expect(svc.listRequests.mock.calls.length).toBeGreaterThanOrEqual(2));   // reloaded after the failure
  });

  it('adds new requests live and marks out-of-date ambulance positions on the map', async () => {
    auth.user = staff();
    svc.getFleet.mockResolvedValue([ambulanceRow({ id: 'a-9', vehicleNumber: 'OLD 9', location: { latitude: 9.4, longitude: 77.5, accuracyMeters: null, speedKmh: null, updatedAt: iso(-120000) } })]);
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);
    expect(await screen.findByText(/No open ambulance requests/)).toBeTruthy();

    act(() => rt.dispatch!.onRequestCreated(requestRow({ id: 'r-5', requestNumber: 'AMB-2026-000005' })));
    expect(await screen.findByRole('button', { name: /Open request AMB-2026-000005/ })).toBeTruthy();
    expect(screen.getAllByTestId('marker').some((m) => m.textContent === 'ambulance:OLD 9:stale')).toBe(true);
  });

  const assignmentRow = (over: Partial<DispatchAssignment> = {}): DispatchAssignment => ({
    id: 'as-1', requestId: 'r-1', requestNumber: 'AMB-2026-000001', ambulanceId: 'a-1', vehicleNumber: 'TN 01 AB 1001', ambulanceType: 'AdvancedLifeSupport', ownerType: 'Hospital',
    providerName: null, status: 'Arrived', isActive: true, driverName: 'Dev Driver', driverPhone: '555-0111', assignedAt: iso(-600000), acceptedAt: iso(-590000), startedAt: iso(-580000),
    arrivedAt: iso(-60000), pickedUpAt: null, completedAt: null, declineReason: null,
    location: { latitude: 9.45, longitude: 77.55, accuracyMeters: 8, speedKmh: 0, updatedAt: iso(-5000) }, distanceKm: 0.02,
    arrivalMethod: 'Auto', hospitalArrivalMethod: null, pickupConfirmedSource: null, pendingConfirmation: 'Pickup', ...over,
  });
  const atScene = () => requestRow({ status: 'Arrived', activeAssignment: assignmentRow(), trip: { arrivalMethod: 'Auto', arrivedAt: iso(-60000), pickupSource: null, pickupBy: null, pickedUpAt: null, hospitalArrivalMethod: null, hospitalArrivedAt: null, handoverSource: null, handoverBy: null, handedOverAt: null } });

  it('lists trips waiting for a pick-up or handover confirmation, and shows that GPS detected the arrival', async () => {
    auth.user = staff();
    const waiting = atScene();
    const atHospital = requestRow({
      id: 'r-2', requestNumber: 'AMB-2026-000002', status: 'AtHospital',
      activeAssignment: assignmentRow({ id: 'as-2', requestId: 'r-2', requestNumber: 'AMB-2026-000002', vehicleNumber: 'TN 02', status: 'PickedUp', pendingConfirmation: 'Handover' }),
    });
    svc.listRequests.mockResolvedValue([waiting, atHospital, requestRow({ id: 'r-3', requestNumber: 'AMB-2026-000003' })]);
    svc.getRequest.mockImplementation(async (id: string) => ({ ...[waiting, atHospital].find((r) => r.id === id)!, history: [] }));
    svc.getAvailable.mockResolvedValue([]);
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);

    const panel = await screen.findByTestId('pending-confirmations');
    expect(within(panel).getByText(/Waiting for confirmation \(2\)/)).toBeTruthy();       // only the two trips that need a person
    expect(within(panel).getByText('Patient on board?')).toBeTruthy();
    expect(within(panel).getByText('Patient handed over?')).toBeTruthy();
    expect(within(panel).queryByText('AMB-2026-000003')).toBeNull();

    fireEvent.click(within(panel).getByRole('button', { name: /Open AMB-2026-000001 to confirm/ }));
    const needed = await screen.findByTestId('confirmation-needed');
    expect(needed.textContent).toMatch(/Waiting for confirmation that the patient is on board/);
    expect(screen.getByTestId('trip-step-atPatient-via').textContent).toMatch(/GPS/);        // GPS-detected arrival is labelled as such
    expect(screen.getByTestId('trip-step-atPatient').getAttribute('data-state')).toBe('done');
    expect(screen.getByTestId('trip-step-onBoard').getAttribute('data-state')).toBe('current');
  });

  it('lets authorised staff confirm the pick-up with one click, calling the server (which enforces the permission)', async () => {
    auth.user = staff();
    const waiting = atScene();
    svc.listRequests.mockResolvedValue([waiting]);
    svc.getRequest.mockResolvedValue({ ...waiting, history: [] });
    svc.getAvailable.mockResolvedValue([]);
    const confirmed = requestRow({
      status: 'PatientPickedUp',
      activeAssignment: assignmentRow({ status: 'PickedUp', pendingConfirmation: null, pickupConfirmedSource: 'Dispatcher' }),
      trip: { arrivalMethod: 'Auto', arrivedAt: iso(-60000), pickupSource: 'Dispatcher', pickupBy: 'Hana Admin', pickedUpAt: iso(), hospitalArrivalMethod: null, hospitalArrivedAt: null, handoverSource: null, handoverBy: null, handedOverAt: null },
      history: [],
    });
    svc.confirmPickup.mockResolvedValue(confirmed);
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Open request AMB-2026-000001/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirm patient picked up/i }));

    await waitFor(() => expect(svc.confirmPickup).toHaveBeenCalledWith('r-1'));
    expect(svc.confirmPickup).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId('confirmation-needed')).toBeNull());     // the waiting banner is gone
    expect(screen.getByTestId('trip-step-onBoard-via').textContent).toMatch(/Dispatch \(Hana Admin\)/);   // who confirmed is shown
    expect(screen.getAllByRole('button', { name: /Confirm patient picked up/i })).toHaveLength(0);
  });

  it('confirms the handover from the dashboard', async () => {
    auth.user = staff();
    const atHospital = requestRow({
      status: 'AtHospital',
      activeAssignment: assignmentRow({ status: 'PickedUp', pendingConfirmation: 'Handover', hospitalArrivalMethod: 'Auto', pickupConfirmedSource: 'Driver' }),
    });
    svc.listRequests.mockResolvedValue([atHospital]);
    svc.getRequest.mockResolvedValue({ ...atHospital, history: [] });
    svc.getAvailable.mockResolvedValue([]);
    svc.confirmHandover.mockResolvedValue({ ...atHospital, activeAssignment: null, history: [], trip: { arrivalMethod: 'Auto', arrivedAt: null, pickupSource: 'Driver', pickupBy: 'Dev Driver', pickedUpAt: null, hospitalArrivalMethod: 'Auto', hospitalArrivedAt: null, handoverSource: 'Dispatcher', handoverBy: 'Hana Admin', handedOverAt: iso() } });
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Open request AMB-2026-000001/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirm patient handover/i }));

    await waitFor(() => expect(svc.confirmHandover).toHaveBeenCalledWith('r-1'));
    await waitFor(() => expect(screen.getByTestId('trip-step-handover').getAttribute('data-state')).toBe('done'));
    expect(screen.getByTestId('trip-step-handover-via').textContent).toMatch(/Dispatch \(Hana Admin\)/);
  });

  it('shows staff without the manage permission what is pending, but no confirm button', async () => {
    auth.user = userWith(['ambulances.requests.read']);
    const waiting = atScene();
    svc.listRequests.mockResolvedValue([waiting]);
    svc.getRequest.mockResolvedValue({ ...waiting, history: [] });
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Open request AMB-2026-000001/ }));
    expect((await screen.findByTestId('confirmation-needed')).textContent).toMatch(/do not have permission to confirm/i);
    expect(screen.queryByRole('button', { name: /Confirm patient picked up/i })).toBeNull();
  });

  it('updates live when the DRIVER confirms first: the waiting banner disappears and the source is shown', async () => {
    auth.user = staff();
    const waiting = atScene();
    svc.listRequests.mockResolvedValue([waiting]);
    const driverConfirmed = requestRow({
      status: 'PatientPickedUp',
      activeAssignment: assignmentRow({ status: 'PickedUp', pendingConfirmation: null, pickupConfirmedSource: 'Driver' }),
      trip: { arrivalMethod: 'Auto', arrivedAt: iso(-60000), pickupSource: 'Driver', pickupBy: 'Dev Driver', pickedUpAt: iso(), hospitalArrivalMethod: null, hospitalArrivedAt: null, handoverSource: null, handoverBy: null, handedOverAt: null },
    });
    svc.getRequest.mockResolvedValueOnce({ ...waiting, history: [] }).mockResolvedValue({ ...driverConfirmed, history: [] });
    svc.getAvailable.mockResolvedValue([]);
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Open request AMB-2026-000001/ }));
    await screen.findByTestId('confirmation-needed');

    act(() => rt.dispatch!.onRequestUpdated(driverConfirmed));                               // the SignalR update from the driver's tap

    await waitFor(() => expect(screen.queryByTestId('confirmation-needed')).toBeNull());
    expect(screen.queryByTestId('pending-confirmations')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('trip-step-onBoard-via').textContent).toMatch(/Driver \(Dev Driver\)/));
  });

  it('hides assignment controls from staff who may only read requests', async () => {
    auth.user = userWith(['ambulances.requests.read']);
    const request = requestRow();
    svc.listRequests.mockResolvedValue([request]);
    svc.getRequest.mockResolvedValue({ ...request, history: [] });
    renderAt('/ambulance-dispatch', <AmbulanceDispatchPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Open request/ }));
    await screen.findByText(/Reported by/);
    expect(screen.queryByRole('button', { name: 'Assign' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(svc.getFleet).not.toHaveBeenCalled();                            // no dispatch permission: no fleet request
  });
});

// =====================================================================================================================
describe('Provider management', () => {
  it('a hospital administrator approves a pending provider and must give a reason to reject', async () => {
    auth.user = userWith(['ambulances.providers.manage', 'ambulances.manage', 'ambulances.read'], 'Hospital Admin');
    svc.listProviders.mockResolvedValue([providerRow()]);
    svc.decideProvider.mockResolvedValue(providerRow({ status: 'Approved' }));
    renderAt('/ambulance-providers', <AmbulanceProvidersPage />);

    expect(await screen.findByText('Alpha Ambulances')).toBeTruthy();
    expect(screen.getByText('Pending')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(svc.decideProvider).toHaveBeenCalledWith('p-1', 'Approve', undefined));

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const confirm = await screen.findByRole('button', { name: /Confirm reject/i });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);             // a reason is mandatory
    fireEvent.change(screen.getByLabelText(/Reason/i), { target: { value: 'Licence expired' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(svc.decideProvider).toHaveBeenCalledWith('p-1', 'Reject', 'Licence expired'));
  });

  it('shows suspend for approved and reinstate for suspended providers', async () => {
    auth.user = userWith(['ambulances.providers.manage', 'ambulances.manage'], 'Hospital Admin');
    svc.listProviders.mockResolvedValue([providerRow({ id: 'p-a', name: 'Approved Co', status: 'Approved' }), providerRow({ id: 'p-s', name: 'Suspended Co', status: 'Suspended', licenseNumber: 'LIC-S' })]);
    renderAt('/ambulance-providers', <AmbulanceProvidersPage />);

    await screen.findByText('Approved Co');
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reinstate' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('a provider administrator sees only their own organisation and cannot register, approve or suspend', async () => {
    auth.user = userWith(['ambulances.manage', 'ambulances.read', 'ambulances.tracking.read'], 'Ambulance Provider Admin');
    svc.listProviders.mockResolvedValue([providerRow({ status: 'Approved' })]);
    renderAt('/ambulance-providers', <AmbulanceProvidersPage />);

    await screen.findByText('Alpha Ambulances');
    expect(screen.getAllByRole('row').length).toBe(2);                      // header + their own organisation only
    for (const name of [/Register provider/i, 'Approve', 'Reject', 'Suspend', 'Reinstate']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Details' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('registers a provider with an optional administrator login', async () => {
    auth.user = userWith(['ambulances.providers.manage', 'ambulances.manage'], 'Hospital Admin');
    svc.createProvider.mockResolvedValue(providerRow());
    renderAt('/ambulance-providers', <AmbulanceProvidersPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Register provider/i }));
    const dialog = await screen.findByRole('dialog');
    const fill = (label: RegExp, value: string) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
    fill(/Organisation name/, 'Gamma Ambulances'); fill(/Licence/, 'LIC-G'); fill(/Contact person/, 'Gina');
    fill(/Contact email/, 'g@p.test'); fill(/Contact phone/, '555-0150'); fill(/^Address/, '5 Fleet St');
    fill(/Login email/, 'gina@p.test'); fill(/Temporary password/, 'validPassword1'); fill(/First name/, 'Gina'); fill(/Last name/, 'G');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(svc.createProvider).toHaveBeenCalledTimes(1));
    expect(svc.createProvider).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gamma Ambulances', licenseNumber: 'LIC-G', adminEmail: 'gina@p.test', adminPassword: 'validPassword1' }));
  });
});

// =====================================================================================================================
describe('Public and protected routes', () => {
  const at = (route: string) => render(
    <ToastProvider><MemoryRouter initialEntries={[route]}><AppRoutes /><LocationProbe /></MemoryRouter></ToastProvider>,
  );

  it('the booking and tracking pages open without signing in', async () => {
    auth.user = null;
    const first = at('/ambulance/request');
    expect(await screen.findByRole('heading', { name: /Emergency ambulance request/i })).toBeTruthy();
    first.unmount();

    svc.getPublicTracking.mockResolvedValue(tracking());
    at(`/ambulance/track/AMB-2026-000007#t=${'K'.repeat(43)}`);
    expect((await screen.findByTestId('status-label')).textContent).toBe('Ambulance is on the way');
  });

  it.each(['/ambulances', '/ambulance-dispatch', '/ambulance-providers', '/driver/ambulance'])('%s redirects an anonymous visitor to sign in', async (route) => {
    auth.user = null;
    at(route);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/login/i));
  });

  it.each(['/ambulances', '/ambulance-dispatch', '/ambulance-providers', '/driver/ambulance'])('%s sends a signed-out visitor to the STAFF login, never the patient login', async (route) => {
    auth.user = null;
    localStorage.removeItem('hms.portal');
    at(route);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/staff/login'));
  });

  it('the staff login offers the ambulance driver and provider administrator roles', async () => {
    const { STAFF_ROLES } = await import('../constants/roles');
    const names = STAFF_ROLES.map((role) => role.name);
    expect(names).toContain('Ambulance Driver');
    expect(names).toContain('Ambulance Provider Admin');
  });

  it('other protected pages still use the remembered portal (patient portal by default)', async () => {
    auth.user = null;
    localStorage.removeItem('hms.portal');
    at('/appointments');
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/login'));
  });

  it('staff without the permission are sent back to the dashboard, not shown the page', async () => {
    auth.user = userWith(['dashboard.read', 'patients.read'], 'Doctor');
    at('/ambulance-dispatch');
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/'));
    expect(screen.getByTestId('dashboard-stub')).toBeTruthy();
    expect(svc.listRequests).not.toHaveBeenCalled();
  });

  it('a driver without a dashboard permission lands on the driver page', async () => {
    auth.user = userWith(['ambulances.driver.status', 'ambulances.driver.location'], 'Ambulance Driver');
    at('/');
    expect(await screen.findByText(/No active assignment/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Ambulance driver/i })).toBeTruthy();
  });

  it('a driver cannot open the dispatch desk or the fleet page', async () => {
    auth.user = userWith(['ambulances.driver.status', 'ambulances.driver.location'], 'Ambulance Driver');
    at('/ambulance-dispatch');
    await waitFor(() => expect(svc.listRequests).not.toHaveBeenCalled());
    expect(screen.queryByText(/Incoming requests/)).toBeNull();
  });
});

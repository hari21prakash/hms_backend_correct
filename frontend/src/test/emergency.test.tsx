import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { AuthUser } from '../types/api';
import type { EmergencyDashboard } from '../types/emergency';

// ---- mocks -------------------------------------------------------------------------------------------------------
const auth: { user: AuthUser | null } = { user: null };
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));

const emergency = vi.hoisted(() => ({
  getLookup: vi.fn(),
  register: vi.fn(),
  getDashboard: vi.fn(),
  assignCare: vi.fn(),
  completeDetails: vi.fn(),
}));
vi.mock('../services/emergencyService', () => ({ emergencyService: emergency }));

const patients = vi.hoisted(() => ({ getPage: vi.fn(), create: vi.fn() }));
vi.mock('../services/patientService', () => ({ patientService: patients }));

import { ToastProvider } from '../contexts/ToastContext';
import { PatientsPage } from '../pages/PatientsPage';
import { EmergencyDashboardPage } from '../pages/EmergencyDashboardPage';

// ---- helpers -----------------------------------------------------------------------------------------------------
const userWith = (permissions: string[]): AuthUser => ({
  id: 'u1', email: 'u1@x.test', firstName: 'T', lastName: 'U', role: 'Receptionist', permissions,
});

function LocationProbe() {
  const location = useLocation();
  const warnings = (location.state as { warnings?: string[] } | null)?.warnings ?? [];
  return <div data-testid="location">{location.pathname}|{warnings.join(';')}</div>;
}

function renderAt(route: string, ui: ReactNode, path: string) {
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

const patientRow = {
  id: 'p-1', patientNumber: 'PAT-2026-000001', firstName: 'Walk', lastName: 'In', dateOfBirth: '1990-01-02', gender: 'Female',
  phone: '555', email: null, city: 'Boston', state: 'MA', status: 'Active', registeredAt: new Date().toISOString(), bloodGroup: 'Unknown',
  address: '', postalCode: null, emergencyContactName: '', emergencyContactPhone: '', insuranceProvider: null, insuranceNumber: null,
  hasPortalAccount: false,
};

const dashboard = (over: Partial<EmergencyDashboard> = {}): EmergencyDashboard => ({
  patientId: 'p-9', patientNumber: 'EM-2026-0001', patientName: 'Unknown Patient', approximateAge: 40, dateOfBirth: null, gender: 'Unknown',
  identificationStatus: 'Unidentified', emergencyType: 'Accident', emergencyNotes: 'Road accident', registeredAt: new Date().toISOString(),
  registeredBy: 'Rita Reception', phone: '', address: '', emergencyContactName: '', emergencyContactPhone: '',
  admission: { id: 'a1', admissionNumber: 'ADM-2026-000001', status: 'Admitted', admittedAt: new Date().toISOString(), reason: 'Emergency: Accident',
    doctorId: null, doctorName: null, wardName: null, roomNumber: null, bedNumber: null },
  prescriptions: [], labOrders: [], timeline: [], restrictedSections: [], ...over,
});

beforeEach(() => {
  patients.getPage.mockResolvedValue({ items: [patientRow], totalCount: 1, page: 1, pageSize: 10 });
  emergency.getLookup.mockResolvedValue({ doctors: [], beds: [] });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

// ---- tests -------------------------------------------------------------------------------------------------------
describe('Emergency Registration button', () => {
  it('is shown to staff with emergency.manage, next to the unchanged normal registration button', async () => {
    auth.user = userWith(['patients.read', 'emergency.manage']);
    renderAt('/patients', <PatientsPage />, '/patients');
    expect(await screen.findByRole('button', { name: /Emergency Registration/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Register patient/ })).toBeTruthy();
  });

  it('is hidden from staff without emergency.manage', async () => {
    auth.user = userWith(['patients.read']);
    renderAt('/patients', <PatientsPage />, '/patients');
    await screen.findByText('Walk In');
    expect(screen.queryByRole('button', { name: /Emergency Registration/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Register patient/ })).toBeTruthy();
  });
});

describe('Emergency registration form', () => {
  const open = async () => {
    auth.user = userWith(['patients.read', 'emergency.manage']);
    renderAt('/patients', <PatientsPage />, '/patients');
    fireEvent.click(await screen.findByRole('button', { name: /Emergency Registration/ }));
    return screen.findByRole('button', { name: /Register emergency patient/ });
  };

  it('registers an unidentified patient with no normal registration fields and opens the dashboard with the warnings', async () => {
    emergency.register.mockResolvedValue({
      patientId: 'p-9', patientNumber: 'EM-2026-0001', patientName: 'Unknown Patient', admissionId: 'a1', admissionNumber: 'ADM-2026-000001',
      bedAssigned: false, bedLabel: null, warnings: ['No beds are currently available.'],
    });
    const submit = await open();

    // none of the normal registration fields are asked for
    expect(screen.queryByLabelText(/Date of birth/i)).toBeNull();
    expect(screen.queryByLabelText(/^Phone/i)).toBeNull();
    expect(screen.queryByLabelText(/Address/i)).toBeNull();

    fireEvent.click(submit);
    await waitFor(() => expect(emergency.register).toHaveBeenCalledTimes(1));
    expect(emergency.register).toHaveBeenCalledWith({
      patientName: undefined, approximateAge: null, gender: 'Unknown', emergencyType: 'Other', identificationStatus: 'Unidentified',
      emergencyNotes: undefined, doctorId: null, bedId: null,
    });
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/emergency/p-9|No beds are currently available.'));
  });

  it('requires a name when the patient is identified but details are incomplete', async () => {
    const submit = await open();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Identification status/ }));
    fireEvent.click(within(await screen.findByRole('listbox')).getByText('Identified but details incomplete'));
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/Patient name/), { target: { value: 'Ravi Kumar' } });
    await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false));
  });

  it('cannot be submitted twice while a request is in flight', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    emergency.register.mockReturnValue(new Promise((r) => { resolve = r; }));
    const submit = await open();

    fireEvent.click(submit);
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(emergency.register).toHaveBeenCalledTimes(1);
    expect((await screen.findByRole('button', { name: /Registering/ }) as HTMLButtonElement).disabled).toBe(true);
    resolve({ patientId: 'p-9', patientNumber: 'EM-2026-0001', patientName: 'Unknown Patient', admissionId: 'a', admissionNumber: 'ADM', bedAssigned: false, bedLabel: null, warnings: [] });
  });
});

describe('Emergency dashboard', () => {
  it('shows the emergency ID, the missing doctor/bed warning, and hides sections the role may not read', async () => {
    auth.user = userWith(['patients.read']);
    emergency.getDashboard.mockResolvedValue(dashboard({ prescriptions: null, labOrders: null, restrictedSections: ['Prescriptions', 'Laboratory orders'] }));
    renderAt('/emergency/p-9', <EmergencyDashboardPage />, '/emergency/:patientId');

    expect((await screen.findAllByText(/EM-2026-0001/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/Your role cannot view: Prescriptions, Laboratory orders/)).toBeTruthy();
    expect(screen.getByText(/No doctor assigned yet/)).toBeTruthy();
    expect(screen.queryByText(/Prescriptions \(/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Complete Patient Details/ })).toBeNull(); // read-only role
  });

  it('completes the patient details on the same record', async () => {
    auth.user = userWith(['patients.read', 'emergency.manage']);
    emergency.getDashboard.mockResolvedValue(dashboard());
    emergency.completeDetails.mockResolvedValue({ ...patientRow, id: 'p-9' });
    renderAt('/emergency/p-9', <EmergencyDashboardPage />, '/emergency/:patientId');

    fireEvent.click(await screen.findByRole('button', { name: /Complete Patient Details/ }));
    fireEvent.change(await screen.findByLabelText(/First name/), { target: { value: 'Ravi' } });
    fireEvent.change(screen.getByLabelText(/Last name/), { target: { value: 'Kumar' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and mark as identified/ }));

    await waitFor(() => expect(emergency.completeDetails).toHaveBeenCalledTimes(1));
    const [patientId, body] = emergency.completeDetails.mock.calls[0];
    expect(patientId).toBe('p-9');
    expect(body).toMatchObject({ firstName: 'Ravi', lastName: 'Kumar', gender: 'Unknown', dateOfBirth: null });
  });
});

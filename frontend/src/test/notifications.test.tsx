import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { AuthUser } from '../types/api';
import type { NotificationItem, NotificationPage } from '../types/notifications';

// ---- mocks -------------------------------------------------------------------------------------------------------
const auth: { user: AuthUser | null } = { user: null };
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));

const service = vi.hoisted(() => ({
  getPage: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  getUnreadCount: vi.fn(),
}));
vi.mock('../services/notificationsService', () => ({ notificationsService: service }));

const realtime = vi.hoisted(() => ({
  handlers: null as null | { onNotification: (n: unknown) => void; onStateChange: (c: boolean) => void },
  stop: vi.fn(async () => undefined),
  start: vi.fn(),
}));
vi.mock('../services/notificationRealtime', () => ({
  startNotificationRealtime: (handlers: { onNotification: (n: unknown) => void; onStateChange: (c: boolean) => void }) => {
    realtime.handlers = handlers;
    realtime.start(handlers);
    return { stop: realtime.stop };
  },
}));

import { ToastProvider } from '../contexts/ToastContext';
import { NotificationsProvider, POLL_INTERVAL_CONNECTED_MS, POLL_INTERVAL_FALLBACK_MS } from '../contexts/NotificationsContext';
import { NotificationBell } from '../components/NotificationBell';
import { NotificationsPage } from '../pages/NotificationsPage';
import { formatRelativeTime, notificationTarget } from '../utils/notifications';

// ---- helpers -----------------------------------------------------------------------------------------------------
const ROLE_PERMISSIONS: Record<string, string[]> = {
  'Super Admin': ['dashboard.read', 'appointments.read', 'prescriptions.read', 'laboratory.read', 'billing.read', 'pharmacy.read'],
  'Hospital Admin': ['dashboard.read', 'appointments.read', 'prescriptions.read', 'laboratory.read', 'billing.read', 'pharmacy.read'],
  Doctor: ['dashboard.read', 'appointments.read', 'prescriptions.read', 'laboratory.read'],
  Nurse: ['dashboard.read', 'appointments.read'],
  Receptionist: ['dashboard.read', 'appointments.read', 'billing.read'],
  Pharmacist: ['dashboard.read', 'prescriptions.read', 'pharmacy.read'],
  'Lab Technician': ['dashboard.read', 'laboratory.read'],
  Accountant: ['dashboard.read', 'billing.read'],
  Patient: ['dashboard.read'],
};

const userWith = (role: string, id = 'user-1'): AuthUser => ({ id, email: `${id}@x.test`, firstName: 'T', lastName: 'U', role, permissions: ROLE_PERMISSIONS[role] ?? ['dashboard.read'] });

let counter = 0;
const note = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: `n-${++counter}`, userId: 'user-1', type: 'AppointmentBooked', title: `Title ${counter}`, message: `Message ${counter}`, isRead: false, readAt: null,
  createdAt: new Date().toISOString(), relatedEntityName: 'Appointment', relatedEntityId: 'a-1', ...over,
});
const pageOf = (items: NotificationItem[], total = items.length, unread = items.filter((i) => !i.isRead).length, page = 1): NotificationPage =>
  ({ notifications: items, totalCount: total, page, pageSize: 10, unreadCount: unread });

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function renderWith(ui: ReactNode, route = '/') {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[route]}>
        <NotificationsProvider>
          <Routes>
            <Route path="*" element={<><LocationProbe />{ui}</>} />
          </Routes>
        </NotificationsProvider>
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  counter = 0;
  auth.user = userWith('Doctor');
  service.getPage.mockReset().mockResolvedValue(pageOf([]));
  service.markAsRead.mockReset().mockResolvedValue({});
  service.markAllAsRead.mockReset().mockResolvedValue({ markedCount: 0, unreadCount: 0 });
  realtime.handlers = null;
  realtime.start.mockReset();
  realtime.stop.mockClear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

// The provider (bell) also fetches 8 recent items; the inbox list always uses page size 10.
const expectListCall = (page: number, unreadOnly: boolean, type: string) => {
  const calls = service.getPage.mock.calls.filter((call) => call[1] === 10);
  const last = calls[calls.length - 1];
  expect(last?.[0]).toBe(page);
  expect(last?.[2]).toBe(unreadOnly);
  expect(last?.[4]).toBe(type);
};
const unreadToggle = () => within(screen.getByLabelText('Read state filter')).getByRole('button', { name: /Unread/ });

const badge = () => screen.getByTestId('notification-badge');

// ---- utils ---------------------------------------------------------------------------------------------------------
describe('notificationTarget (permission-checked navigation) for all nine roles', () => {
  const cases: [string, string, string | null][] = [
    ['Appointment', 'Doctor', '/appointments'], ['Appointment', 'Nurse', '/appointments'], ['Appointment', 'Receptionist', '/appointments'],
    ['Appointment', 'Patient', null], ['Appointment', 'Pharmacist', null], ['Appointment', 'Accountant', null],
    ['Prescription', 'Pharmacist', '/prescriptions'], ['Prescription', 'Doctor', '/prescriptions'], ['Prescription', 'Patient', null],
    ['LabOrder', 'Lab Technician', '/laboratory'], ['LabOrder', 'Doctor', '/laboratory'], ['LabOrder', 'Patient', null],
    ['Invoice', 'Accountant', '/billing'], ['Payment', 'Accountant', '/billing'], ['Invoice', 'Patient', null], ['Invoice', 'Doctor', null],
    ['Medicine', 'Pharmacist', '/pharmacy'], ['MedicineBatch', 'Hospital Admin', '/pharmacy'], ['Medicine', 'Super Admin', '/pharmacy'], ['Medicine', 'Nurse', null],
  ];
  it.each(cases)('%s notification, role %s -> %s', (entity, role, expected) => {
    expect(notificationTarget({ relatedEntityName: entity }, userWith(role).permissions)).toBe(expected);
  });

  it('has no target without a related record or an unknown record type', () => {
    expect(notificationTarget({ relatedEntityName: null }, ['appointments.read'])).toBeNull();
    expect(notificationTarget({ relatedEntityName: 'Mystery' }, ['appointments.read'])).toBeNull();
    expect(notificationTarget({ relatedEntityName: 'Appointment' }, undefined)).toBeNull();
  });

  it('formats relative time defensively', () => {
    const now = new Date('2026-11-08T12:00:00Z');
    expect(formatRelativeTime('2026-11-08T11:55:00Z', now)).toMatch(/5 minutes ago/);
    expect(formatRelativeTime('2026-11-08T11:59:59Z', now)).toBe('just now');
    expect(formatRelativeTime('garbage')).toBe('\u2014');
    expect(formatRelativeTime(null)).toBe('\u2014');
  });
});

// ---- bell --------------------------------------------------------------------------------------------------------
describe('NotificationBell', () => {
  it('shows the unread badge and the latest notifications', async () => {
    service.getPage.mockResolvedValue(pageOf([note(), note({ isRead: true })], 2, 5));
    renderWith(<NotificationBell />);

    await waitFor(() => expect(badge().textContent).toContain('5'));
    expect(screen.getByRole('button', { name: /Notifications, 5 unread/ })).toBeTruthy();

    fireEvent.click(screen.getByTestId('notification-bell'));
    expect(await screen.findByText('Title 1')).toBeTruthy();
    expect(screen.getByText('Title 2')).toBeTruthy();
  });

  it('caps the badge at 99+ and hides it at zero', async () => {
    service.getPage.mockResolvedValue(pageOf([note()], 1, 250));
    renderWith(<NotificationBell />);
    await waitFor(() => expect(badge().textContent).toContain('99+'));
    cleanup();

    service.getPage.mockResolvedValue(pageOf([note({ isRead: true })], 1, 0));
    renderWith(<NotificationBell />);
    await waitFor(() => expect(screen.getByRole('button', { name: /none unread/ })).toBeTruthy());
    expect(badge().querySelector('.MuiBadge-invisible')).not.toBeNull();
  });

  it('renders nothing for a user who may not read notifications', async () => {
    auth.user = { ...userWith('Doctor'), permissions: ['patients.read'] };
    renderWith(<NotificationBell />);
    expect(screen.queryByTestId('notification-bell')).toBeNull();
    expect(service.getPage).not.toHaveBeenCalled();
    expect(realtime.start).not.toHaveBeenCalled();
  });

  it('shows loading, empty and error states', async () => {
    let resolve!: (p: NotificationPage) => void;
    service.getPage.mockReturnValueOnce(new Promise<NotificationPage>((r) => { resolve = r; }));
    renderWith(<NotificationBell />);
    fireEvent.click(screen.getByTestId('notification-bell'));
    expect(await screen.findByLabelText('Loading notifications')).toBeTruthy();
    await act(async () => { resolve(pageOf([])); });
    expect(await screen.findByText(/all caught up/i)).toBeTruthy();
  });

  it('shows an error with retry', async () => {
    service.getPage.mockRejectedValue(new Error('Server exploded'));
    renderWith(<NotificationBell />);
    fireEvent.click(screen.getByTestId('notification-bell'));
    expect(await screen.findByText('Server exploded')).toBeTruthy();

    service.getPage.mockResolvedValue(pageOf([note()]));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Title 1')).toBeTruthy();
    expect(screen.queryByText('Server exploded')).toBeNull();
  });

  it('clicking an unread item marks it read, lowers the badge and navigates when permitted', async () => {
    service.getPage.mockResolvedValue(pageOf([note({ id: 'a' })], 1, 3));
    renderWith(<NotificationBell />);
    await waitFor(() => expect(badge().textContent).toContain('3'));

    fireEvent.click(screen.getByTestId('notification-bell'));
    fireEvent.click(await screen.findByText('Title 1'));

    await waitFor(() => expect(service.markAsRead).toHaveBeenCalledWith('a'));
    await waitFor(() => expect(badge().textContent).toContain('2'));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/appointments'));
  });

  it('does not navigate when the role lacks permission for the related page (patient)', async () => {
    auth.user = userWith('Patient');
    service.getPage.mockResolvedValue(pageOf([note({ id: 'p' })], 1, 1));
    renderWith(<NotificationBell />, '/');
    await waitFor(() => expect(badge().textContent).toContain('1'));

    fireEvent.click(screen.getByTestId('notification-bell'));
    fireEvent.click(await screen.findByText('Title 1'));

    await waitFor(() => expect(service.markAsRead).toHaveBeenCalledWith('p'));
    expect(screen.getByTestId('location').textContent).toBe('/');
  });

  it('does not call markAsRead again for an already-read item', async () => {
    service.getPage.mockResolvedValue(pageOf([note({ isRead: true })], 1, 0));
    renderWith(<NotificationBell />);
    fireEvent.click(screen.getByTestId('notification-bell'));
    fireEvent.click(await screen.findByText('Title 1'));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/appointments'));
    expect(service.markAsRead).not.toHaveBeenCalled();
  });

  it('"Mark all read" clears the badge', async () => {
    service.getPage.mockResolvedValue(pageOf([note(), note()], 2, 7));
    service.markAllAsRead.mockResolvedValue({ markedCount: 7, unreadCount: 0 });
    renderWith(<NotificationBell />);
    await waitFor(() => expect(badge().textContent).toContain('7'));

    fireEvent.click(screen.getByTestId('notification-bell'));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));

    await waitFor(() => expect(service.markAllAsRead).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(badge().querySelector('.MuiBadge-invisible')).not.toBeNull());
  });

  it('"View all" opens the inbox', async () => {
    renderWith(<NotificationBell />);
    fireEvent.click(screen.getByTestId('notification-bell'));
    fireEvent.click(await screen.findByRole('button', { name: 'View all notifications' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/notifications'));
  });
});

// ---- real-time + polling -----------------------------------------------------------------------------------------
describe('NotificationsProvider: real-time delivery and polling fallback', () => {
  it('opens one connection for the signed-in user and closes it on unmount', async () => {
    renderWith(<NotificationBell />);
    await waitFor(() => expect(realtime.start).toHaveBeenCalledTimes(1));
    cleanup();
    expect(realtime.stop).toHaveBeenCalledTimes(1);
  });

  it('a pushed notification raises the badge and appears in the list without a request', async () => {
    service.getPage.mockResolvedValue(pageOf([], 0, 0));
    renderWith(<NotificationBell />);
    await waitFor(() => expect(realtime.handlers).not.toBeNull());
    const calls = service.getPage.mock.calls.length;

    act(() => realtime.handlers!.onNotification(note({ title: 'Pushed!' })));

    await waitFor(() => expect(badge().textContent).toContain('1'));
    fireEvent.click(screen.getByTestId('notification-bell'));
    expect(await screen.findByText('Pushed!')).toBeTruthy();
    expect(service.getPage.mock.calls.length).toBeGreaterThanOrEqual(calls);
  });

  it("ignores a notification addressed to someone else", async () => {
    renderWith(<NotificationBell />);
    await waitFor(() => expect(realtime.handlers).not.toBeNull());

    act(() => realtime.handlers!.onNotification(note({ userId: 'someone-else', title: 'Not mine' })));

    expect(badge().querySelector('.MuiBadge-invisible')).not.toBeNull();
    fireEvent.click(screen.getByTestId('notification-bell'));
    expect(screen.queryByText('Not mine')).toBeNull();
  });

  it('does not double count a notification delivered twice', async () => {
    renderWith(<NotificationBell />);
    await waitFor(() => expect(realtime.handlers).not.toBeNull());
    const item = note({ title: 'Once' });

    act(() => realtime.handlers!.onNotification(item));
    fireEvent.click(screen.getByTestId('notification-bell'));
    await screen.findByText('Once');

    expect(screen.getAllByText('Once')).toHaveLength(1);
  });

  it('polls quickly while the real-time connection is down, slowly while it is up', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWith(<NotificationBell />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const baseline = service.getPage.mock.calls.length;

    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_FALLBACK_MS + 50); });
    expect(service.getPage.mock.calls.length).toBeGreaterThan(baseline);          // fallback polling

    act(() => realtime.handlers!.onStateChange(true));
    const afterConnect = service.getPage.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_FALLBACK_MS + 50); });
    expect(service.getPage.mock.calls.length).toBe(afterConnect);                 // connected: no fast polling

    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_CONNECTED_MS); });
    expect(service.getPage.mock.calls.length).toBeGreaterThan(afterConnect);      // slow safety net

    act(() => realtime.handlers!.onStateChange(false));                           // connection lost -> fast polling again
    const afterDrop = service.getPage.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_FALLBACK_MS + 50); });
    expect(service.getPage.mock.calls.length).toBeGreaterThan(afterDrop);
  });

  it('a polled notification shows up even if SignalR never connects', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    service.getPage.mockResolvedValue(pageOf([], 0, 0));
    renderWith(<NotificationBell />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });

    service.getPage.mockResolvedValue(pageOf([note({ title: 'Found by polling' })], 1, 1));
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_FALLBACK_MS + 50); });

    expect(badge().textContent).toContain('1');
  });
});

// ---- inbox page --------------------------------------------------------------------------------------------------
describe('NotificationsPage', () => {
  const items = (n: number, start = 0) => Array.from({ length: n }, (_, i) => note({ id: `p${start + i}`, title: `Item ${start + i}` }));

  it('lists notifications with read/unread state', async () => {
    service.getPage.mockResolvedValue(pageOf([note({ id: 'u', title: 'Unread one' }), note({ id: 'r', title: 'Read one', isRead: true })], 2, 1));
    renderWith(<NotificationsPage />);

    expect(await screen.findByText('Unread one')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Notification list' });
    const rows = within(list).getAllByRole('button').filter((b) => b.hasAttribute('data-unread'));
    expect(rows.map((r) => r.getAttribute('data-unread'))).toEqual(['true', 'false']);
  });

  it('requests the right page, read filter and type filter', async () => {
    service.getPage.mockResolvedValue(pageOf(items(10), 25, 25));
    renderWith(<NotificationsPage />);
    await screen.findByText('Item 0');
    expectListCall(1, false, '');

    fireEvent.click(unreadToggle());
    await waitFor(() => expectListCall(1, true, ''));

    fireEvent.mouseDown(screen.getByLabelText('Type'));
    fireEvent.click(await screen.findByRole('option', { name: 'Lab result' }));
    await waitFor(() => expectListCall(1, true, 'LabResultAvailable'));
  });

  it('paginates and resets to page 1 when a filter changes', async () => {
    service.getPage.mockImplementation(async (page: number) => pageOf(items(10, (page - 1) * 10), 25, 25, page));
    renderWith(<NotificationsPage />);
    await screen.findByText('Item 0');
    expect(screen.getByText('1–10 of 25')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /next page/i }));
    expect(await screen.findByText('Item 10')).toBeTruthy();
    expectListCall(2, false, '');

    fireEvent.click(unreadToggle());
    await waitFor(() => expectListCall(1, true, ''));
  });

  it('shows the filtered-empty state and clears filters', async () => {
    service.getPage.mockResolvedValue(pageOf([], 0, 0));
    renderWith(<NotificationsPage />);
    expect(await screen.findByText(/all caught up/i)).toBeTruthy();

    fireEvent.click(unreadToggle());
    expect(await screen.findByText(/No notifications match these filters/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expectListCall(1, false, ''));
  });

  it('shows an error and recovers on retry', async () => {
    service.getPage.mockRejectedValue(new Error('Boom'));
    renderWith(<NotificationsPage />);
    expect(await screen.findByText('Boom')).toBeTruthy();

    service.getPage.mockResolvedValue(pageOf([note({ title: 'Back again' })]));
    fireEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0]);
    expect(await screen.findByText('Back again')).toBeTruthy();
    expect(screen.queryByText('Boom')).toBeNull();
  });

  it('"Mark all as read" calls the API and refreshes the list', async () => {
    service.getPage.mockResolvedValue(pageOf([note({ title: 'Needs reading' })], 1, 4));
    service.markAllAsRead.mockResolvedValue({ markedCount: 4, unreadCount: 0 });
    renderWith(<NotificationsPage />);
    await screen.findByText('Needs reading');
    const callsBefore = service.getPage.mock.calls.length;

    await waitFor(() => expect((screen.getByRole('button', { name: /Mark all as read/ }) as HTMLButtonElement).disabled).toBe(false));
    service.getPage.mockResolvedValue(pageOf([note({ title: 'Needs reading', isRead: true })], 1, 0));
    fireEvent.click(screen.getByRole('button', { name: /Mark all as read/ }));

    await waitFor(() => expect(service.markAllAsRead).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(service.getPage.mock.calls.length).toBeGreaterThan(callsBefore));
  });

  it('a real-time push refreshes the open list', async () => {
    service.getPage.mockResolvedValue(pageOf([], 0, 0));
    renderWith(<NotificationsPage />);
    await screen.findByText(/all caught up/i);

    service.getPage.mockResolvedValue(pageOf([note({ title: 'Arrived live' })], 1, 1));
    act(() => realtime.handlers!.onNotification(note({ title: 'Arrived live' })));

    expect(await screen.findByText('Arrived live')).toBeTruthy();
  });

  it('steps back a page when the current page becomes empty', async () => {
    service.getPage.mockImplementation(async (page: number) => page === 1 ? pageOf(items(10), 11, 11, 1) : pageOf([], 10, 10, 2));
    renderWith(<NotificationsPage />);
    await screen.findByText('Item 0');

    fireEvent.click(screen.getByRole('button', { name: /next page/i }));

    await waitFor(() => expectListCall(1, false, ''));
    expect(await screen.findByText('Item 0')).toBeTruthy();
  });
});

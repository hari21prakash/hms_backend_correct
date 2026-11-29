import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const auth = { loginPatient: vi.fn(), loginStaff: vi.fn() };
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));

const svc = vi.hoisted(() => ({ forgotPassword: vi.fn(), resetPassword: vi.fn() }));
vi.mock('../services/authService', () => ({ authService: svc }));

import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { LoginPage } from '../pages/LoginPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { StaffLoginPage } from '../pages/StaffLoginPage';
import { ApiError } from '../services/apiClient';

const Where = () => {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}{location.search}</div>;
};

function renderAt(path: string, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', state }]}>
      <Routes>
        <Route path="/login" element={<><LoginPage /><Where /></>} />
        <Route path="/staff/login" element={<><StaffLoginPage /><Where /></>} />
        <Route path="/forgot-password" element={<><ForgotPasswordPage /><Where /></>} />
        <Route path="/reset-password" element={<><ResetPasswordPage /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => { vi.clearAllMocks(); window.location.hash = ''; });
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('Every login page offers "Forgot your password?"', () => {
  it('the patient login links to the shared recovery page, remembering the patient portal', () => {
    renderAt('/login');
    const link = screen.getByRole('link', { name: /Forgot your password\?/i });
    expect(link.getAttribute('href')).toBe('/forgot-password?portal=patient');
  });

  it('the staff login links to the same page, remembering the staff portal', () => {
    renderAt('/staff/login');
    const link = screen.getByRole('link', { name: /Forgot your password\?/i });
    expect(link.getAttribute('href')).toBe('/forgot-password?portal=staff');
  });

  it('both login pages show the "password updated" notice after a reset, and nothing otherwise', () => {
    renderAt('/login');
    expect(screen.queryByTestId('login-notice')).toBeNull();
    cleanup();
    renderAt('/login', { notice: 'Your password has been updated. Sign in with your new password.' });
    expect(screen.getByTestId('login-notice').textContent).toMatch(/password has been updated/);
    cleanup();
    renderAt('/staff/login', { notice: 'Your password has been updated. Sign in with your new password.' });
    expect(screen.getByTestId('login-notice').textContent).toMatch(/password has been updated/);
  });
});

describe('ForgotPasswordPage', () => {
  it('asks for the e-mail only, and shows the same neutral confirmation the server returns', async () => {
    svc.forgotPassword.mockResolvedValue('If an account exists for that e-mail address, we have sent a link to reset its password.');
    renderAt('/forgot-password?portal=patient');

    const submit = screen.getByRole('button', { name: /Send reset link/i }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);                                        // nothing to send yet
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: '  alice@hospital.test ' } });
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

    expect((await screen.findByTestId('reset-requested')).textContent).toMatch(/If an account exists/);
    expect(svc.forgotPassword).toHaveBeenCalledWith('alice@hospital.test');   // trimmed
    expect(screen.queryByLabelText(/Email/i)).toBeNull();                      // the form is replaced by the confirmation
    expect(screen.getByRole('link', { name: /Back to patient sign in/i }).getAttribute('href')).toBe('/login');
  });

  it('goes back to the STAFF login for staff, and lets the person try another address', async () => {
    svc.forgotPassword.mockResolvedValue('If an account exists...');
    renderAt('/forgot-password?portal=staff');
    expect(screen.getByRole('link', { name: /Back to staff sign in/i }).getAttribute('href')).toBe('/staff/login');

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'dr@hospital.test' } });
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    await screen.findByTestId('reset-requested');
    fireEvent.click(screen.getByRole('button', { name: /different e-mail/i }));
    expect(screen.getByLabelText(/Email/i)).toBeTruthy();
  });

  it('shows the server message when requests are rate limited, and a clear message when offline', async () => {
    renderAt('/forgot-password');
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'a@b.test' } });

    svc.forgotPassword.mockRejectedValueOnce(new ApiError('Too many requests. Please wait a moment and try again.', { status: 429 }));
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Too many requests/);

    svc.forgotPassword.mockRejectedValueOnce(new Error('Network Error'));
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/check your connection/i));
    expect(screen.queryByTestId('reset-requested')).toBeNull();               // never claims success on failure
  });
});

describe('ResetPasswordPage', () => {
  const fill = (password: string, confirmation = password) => {
    fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: password } });
    fireEvent.change(screen.getByLabelText(/Confirm new password/i), { target: { value: confirmation } });
  };

  it('explains an incomplete link and offers a new one', () => {
    renderAt('/reset-password');
    expect(screen.getByTestId('reset-link-missing').textContent).toMatch(/incomplete/i);
    expect(screen.getByRole('link', { name: /Request a new reset link/i }).getAttribute('href')).toBe('/forgot-password');
    expect(screen.queryByLabelText(/New password/i)).toBeNull();
  });

  it('reads the token from the link, takes it out of the address bar, and sends it with the new password', async () => {
    window.location.hash = '#t=TOKEN-from-email';
    svc.resetPassword.mockResolvedValue({ portal: 'patient' });
    renderAt('/reset-password');

    await waitFor(() => expect(window.location.hash).toBe(''));                // the one-time token no longer sits in the URL
    fill('a-Long-Enough-Password');
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    await waitFor(() => expect(svc.resetPassword).toHaveBeenCalledWith('TOKEN-from-email', 'a-Long-Enough-Password', 'a-Long-Enough-Password'));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/login'));      // patients go to the patient login...
  });

  it('sends staff to the staff login after a successful reset', async () => {
    window.location.hash = '#t=abc';
    svc.resetPassword.mockResolvedValue({ portal: 'staff' });
    renderAt('/reset-password');

    fill('a-Long-Enough-Password');
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/staff/login'));
  });

  it('checks the password rules before calling the server', async () => {
    window.location.hash = '#t=abc';
    renderAt('/reset-password');

    fill('short');
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
    expect((await screen.findByTestId('reset-error')).textContent).toMatch(/at least 12/);

    fill('a-Long-Enough-Password', 'a-Different-Confirmation');
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
    await waitFor(() => expect(screen.getByTestId('reset-error').textContent).toMatch(/do not match/));
    expect(svc.resetPassword).not.toHaveBeenCalled();
  });

  it('an expired or used link offers a new one; other errors do not', async () => {
    window.location.hash = '#t=old';
    renderAt('/reset-password');
    fill('a-Long-Enough-Password');

    svc.resetPassword.mockRejectedValueOnce(new ApiError('This reset link is invalid or has expired. Please request a new one.', { status: 400 }));
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
    expect((await screen.findByTestId('reset-error')).textContent).toMatch(/invalid or has expired/);
    expect(screen.getByRole('link', { name: /Request a new reset link/i })).toBeTruthy();

    svc.resetPassword.mockRejectedValueOnce(new ApiError('Your new password must be different from your current one.', { status: 400 }));
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
    await waitFor(() => expect(screen.getByTestId('reset-error').textContent).toMatch(/different from your current/));
    expect(screen.queryByRole('link', { name: /Request a new reset link/i })).toBeNull();      // retyping can fix this one
  });

  it('can show and hide the typed password', () => {
    window.location.hash = '#t=abc';
    renderAt('/reset-password');
    expect((screen.getByLabelText(/^New password/i) as HTMLInputElement).type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect((screen.getByLabelText(/^New password/i) as HTMLInputElement).type).toBe('text');
    expect((screen.getByLabelText(/Confirm new password/i) as HTMLInputElement).type).toBe('text');
  });
});

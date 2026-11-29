import { useState, type FormEvent } from 'react';
import { Alert, Box, Button, Divider, Link, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { ROUTES } from '../constants/routes';
import { ApiError } from '../services/apiClient';
import { authService } from '../services/authService';

/**
 * "Forgot password" for every account: patients and all staff roles use this one page (the e-mail identifies the account).
 * The answer is deliberately the same whether or not the address has an account, so it cannot be used to discover accounts.
 */
export function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const staff = params.get('portal') === 'staff';
  const loginRoute = staff ? ROUTES.staffLogin : ROUTES.login;
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      setSentMessage(await authService.forgotPassword(email.trim()));
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Unable to send the request. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      portalLabel="Account recovery"
      title="Forgot your password?"
      subtitle="Enter the e-mail address of your account and we will send you a link to choose a new password."
      icon={<KeyRound size={24} />}
      accent={staff ? '#1f2a44' : '#0b7a75'}
    >
      <Stack spacing={3}>
        {sentMessage ? (
          <>
            <Alert severity="success" data-testid="reset-requested">{sentMessage}</Alert>
            <Typography variant="body2" color="text.secondary">
              The link works once and expires in about 30 minutes. No e-mail? Check your spam folder, make sure the address is the one on your account, or wait a minute and try again.
            </Typography>
            <Button variant="outlined" onClick={() => setSentMessage('')}>Use a different e-mail address</Button>
          </>
        ) : (
          <>
            {error && <Alert severity="error">{error}</Alert>}
            <Box component="form" onSubmit={handleSubmit}>
              <Stack spacing={2}>
                <TextField label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" autoFocus fullWidth />
                <Button type="submit" variant="contained" size="large" disabled={submitting || email.trim().length === 0}>
                  {submitting ? 'Sending…' : 'Send reset link'}
                </Button>
              </Stack>
            </Box>
          </>
        )}
        <Divider />
        <Typography variant="body2" color="text.secondary">
          Remembered it? <Link component={RouterLink} to={loginRoute}>Back to {staff ? 'staff' : 'patient'} sign in</Link>
        </Typography>
      </Stack>
    </AuthShell>
  );
}

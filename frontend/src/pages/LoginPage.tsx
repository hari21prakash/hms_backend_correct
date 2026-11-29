import { useState, type FormEvent } from 'react';
import { Alert, Box, Button, Divider, Link, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { HeartPulse } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { useAuth } from '../contexts/AuthContext';
import { ROUTES } from '../constants/routes';
import { ApiError } from '../services/apiClient';

/** Patient portal sign-in. Hospital staff use /staff/login instead. */
export function LoginPage() {
  const { loginPatient } = useAuth();
  const navigate = useNavigate();
  const notice = (useLocation().state as { notice?: string } | null)?.notice;      // e.g. "password updated" after a reset
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await loginPatient(email, password);
      navigate(ROUTES.dashboard, { replace: true });
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      portalLabel="Patient portal"
      title="Patient sign in"
      subtitle="View your profile, appointments and care information."
      icon={<HeartPulse size={24} />}
      accent="#0b7a75"
    >
      <Stack spacing={3}>
        {notice && <Alert severity="success" data-testid="login-notice">{notice}</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <Box component="form" onSubmit={handleSubmit}>
          <Stack spacing={2}>
            <TextField label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" fullWidth />
            <TextField label="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" fullWidth />
            <Button type="submit" variant="contained" size="large" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
            <Typography variant="body2" sx={{ textAlign: 'center' }}>
              <Link component={RouterLink} to={`${ROUTES.forgotPassword}?portal=patient`}>Forgot your password?</Link>
            </Typography>
          </Stack>
        </Box>
        <Typography variant="body2" color="text.secondary">
          New patient? <Link component={RouterLink} to={ROUTES.register}>Create an account</Link>
        </Typography>
        <Divider />
        <Typography variant="body2" color="text.secondary">
          Doctor, nurse, lab, pharmacy or administration? <Link component={RouterLink} to={ROUTES.staffLogin}>Staff login</Link>
        </Typography>
      </Stack>
    </AuthShell>
  );
}

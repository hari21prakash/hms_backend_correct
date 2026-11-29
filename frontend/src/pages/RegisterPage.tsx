import { useState, type FormEvent } from 'react';
import { Alert, Box, Button, Link, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Stethoscope } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ROUTES } from '../constants/routes';
import { ApiError } from '../services/apiClient';
import type { RegisterRequest } from '../types/api';

const emptyForm: RegisterRequest = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  dateOfBirth: '',
  gender: 'Unknown',
  password: '',
  confirmPassword: '',
};

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const updateField = (field: keyof RegisterRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await register({ ...form, dateOfBirth: form.dateOfBirth || null });
      navigate(ROUTES.dashboard, { replace: true });
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.errors.length) {
        setError(`${requestError.message} ${requestError.errors.join(' ')}`);
      } else {
        setError(requestError instanceof Error ? requestError.message : 'Unable to create your account.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', px: 2, py: 5, bgcolor: 'background.default' }}>
      <Paper variant="outlined" sx={{ width: '100%', maxWidth: 520, p: { xs: 3, sm: 4 }, borderRadius: 1 }}>
        <Stack spacing={3}>
          <Box>
            <Box sx={{ width: 42, height: 42, mb: 2, display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 1 }}>
              <Stethoscope size={22} />
            </Box>
            <Typography variant="h5" component="h1">Create patient account</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>Register to access your patient portal.</Typography>
          </Box>
          {error && <Alert severity="error">{error}</Alert>}
          <Box component="form" onSubmit={handleSubmit}>
            <Stack spacing={2}>
              <TextField label="First name" value={form.firstName} onChange={(event) => updateField('firstName', event.target.value)} required autoComplete="given-name" fullWidth />
              <TextField label="Last name" value={form.lastName} onChange={(event) => updateField('lastName', event.target.value)} required autoComplete="family-name" fullWidth />
              <TextField label="Email" type="email" value={form.email} onChange={(event) => updateField('email', event.target.value)} required autoComplete="email" fullWidth />
              <TextField label="Phone" type="tel" value={form.phoneNumber} onChange={(event) => updateField('phoneNumber', event.target.value)} autoComplete="tel" fullWidth />
              <TextField label="Date of birth (optional)" type="date" value={form.dateOfBirth ?? ''} onChange={(event) => updateField('dateOfBirth', event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: new Date().toISOString().slice(0, 10) }} fullWidth />
              <TextField select label="Gender (optional)" value={form.gender ?? 'Unknown'} onChange={(event) => updateField('gender', event.target.value)} fullWidth>
                <MenuItem value="Unknown">Prefer not to say</MenuItem>
                <MenuItem value="Female">Female</MenuItem>
                <MenuItem value="Male">Male</MenuItem>
                <MenuItem value="Other">Other</MenuItem>
              </TextField>
              <TextField label="Password" type="password" value={form.password} onChange={(event) => updateField('password', event.target.value)} required inputProps={{ minLength: 12 }} helperText="Use at least 12 characters." autoComplete="new-password" fullWidth />
              <TextField label="Confirm password" type="password" value={form.confirmPassword} onChange={(event) => updateField('confirmPassword', event.target.value)} required autoComplete="new-password" fullWidth />
              <Button type="submit" variant="contained" size="large" disabled={submitting}>
                {submitting ? 'Creating account…' : 'Create account'}
              </Button>
            </Stack>
          </Box>
          <Typography variant="body2" color="text.secondary">
            Already registered? <Link component={RouterLink} to={ROUTES.login}>Sign in</Link>
          </Typography>
        </Stack>
      </Paper>
    </Box>
  );
}
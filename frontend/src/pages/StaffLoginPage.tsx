import { useState, type FormEvent } from 'react';
import { Alert, Box, Button, Divider, IconButton, InputAdornment, Link, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { useAuth } from '../contexts/AuthContext';
import { STAFF_ROLES } from '../constants/roles';
import { ROUTES } from '../constants/routes';
import { ApiError } from '../services/apiClient';

/** Staff portal sign-in: choose your role, then enter your work e-mail and password. */
export function StaffLoginPage() {
  const { loginStaff } = useAuth();
  const navigate = useNavigate();
  const notice = (useLocation().state as { notice?: string } | null)?.notice;      // e.g. "password updated" after a reset
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedRole = STAFF_ROLES.find((item) => item.name === role);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!role) {
      setError('Please select your role.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await loginStaff(role, email, password);
      navigate(ROUTES.dashboard, { replace: true });
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      portalLabel="Staff portal"
      title="Staff sign in"
      subtitle="Authorised hospital personnel only. Select your role to continue."
      icon={<ShieldCheck size={24} />}
      accent="#1f2a44"
    >
      <Stack spacing={3}>
        {notice && <Alert severity="success" data-testid="login-notice">{notice}</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <Box component="form" onSubmit={handleSubmit}>
          <Stack spacing={2}>
            <TextField
              select
              label="Role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              required
              fullWidth
              helperText={selectedRole?.description ?? 'Choose the role assigned to your account'}
            >
              {STAFF_ROLES.map((item) => (
                <MenuItem key={item.name} value={item.name}>{item.name}</MenuItem>
              ))}
            </TextField>
            <TextField label="Work email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="username" fullWidth />
            <TextField
              label="Password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoComplete="current-password"
              fullWidth
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((current) => !current)}
                      edge="end"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
            <Button type="submit" variant="contained" size="large" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
            <Typography variant="body2" sx={{ textAlign: 'center' }}>
              <Link component={RouterLink} to={`${ROUTES.forgotPassword}?portal=staff`}>Forgot your password?</Link>
            </Typography>
          </Stack>
        </Box>
        <Typography variant="body2" color="text.secondary">
          Staff accounts are created by a hospital administrator. If you cannot reset your password, contact your administrator.
        </Typography>
        <Divider />
        <Typography variant="body2" color="text.secondary">
          Are you a patient? <Link component={RouterLink} to={ROUTES.login}>Go to patient login</Link>
        </Typography>
      </Stack>
    </AuthShell>
  );
}

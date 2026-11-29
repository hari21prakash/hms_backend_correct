import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Box, Button, IconButton, InputAdornment, Link, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { ROUTES } from '../constants/routes';
import { ApiError } from '../services/apiClient';
import { authService } from '../services/authService';
import { passwordProblem, readResetToken } from '../utils/passwordReset';

/** Opened from the e-mailed link (/reset-password#t=TOKEN). Choose a new password; nobody is signed in automatically. */
export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [token] = useState(() => readResetToken(window.location.hash));      // read once, then removed from the address bar
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [linkProblem, setLinkProblem] = useState(false);

  // Take the token out of the URL so it does not stay in the history, a screenshot or a copied address.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return;
    const problem = passwordProblem(password, confirmation);
    if (problem) { setError(problem); return; }
    setSubmitting(true);
    setError('');
    try {
      const result = await authService.resetPassword(token, password, confirmation);
      navigate(result.portal === 'staff' ? ROUTES.staffLogin : ROUTES.login, {
        replace: true,
        state: { notice: 'Your password has been updated. Sign in with your new password.' },
      });
    } catch (requestError) {
      const message = requestError instanceof ApiError ? requestError.message : 'Unable to reset the password. Please check your connection and try again.';
      setError(message);
      setLinkProblem(/reset link/i.test(message));                           // an invalid or expired link cannot be fixed by retyping
    } finally {
      setSubmitting(false);
    }
  };

  const requestNew = (
    <Link component={RouterLink} to={ROUTES.forgotPassword}>Request a new reset link</Link>
  );

  return (
    <AuthShell
      portalLabel="Account recovery"
      title="Choose a new password"
      subtitle="Pick a password you have not used elsewhere. You will sign in with it afterwards."
      icon={<KeyRound size={24} />}
      accent="#37474f"
    >
      <Stack spacing={3}>
        {!token ? (
          <Alert severity="warning" data-testid="reset-link-missing">
            This reset link is incomplete. Open the link from your e-mail again (copy the whole address), or {requestNew}.
          </Alert>
        ) : (
          <>
            {error && <Alert severity="error" data-testid="reset-error">{error}{linkProblem && <> {requestNew}.</>}</Alert>}
            <Box component="form" onSubmit={handleSubmit}>
              <Stack spacing={2}>
                <TextField
                  label="New password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  autoComplete="new-password"
                  autoFocus
                  fullWidth
                  helperText="Use at least 12 characters."
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((current) => !current)} edge="end">
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <TextField label="Confirm new password" type={showPassword ? 'text' : 'password'} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required autoComplete="new-password" fullWidth />
                <Button type="submit" variant="contained" size="large" disabled={submitting}>
                  {submitting ? 'Saving…' : 'Update password'}
                </Button>
              </Stack>
            </Box>
          </>
        )}
        <Typography variant="body2" color="text.secondary">
          Back to <Link component={RouterLink} to={ROUTES.login}>patient sign in</Link> or <Link component={RouterLink} to={ROUTES.staffLogin}>staff sign in</Link>
        </Typography>
      </Stack>
    </AuthShell>
  );
}

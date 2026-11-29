import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Box, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { UserPlus } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { userService, type CreateStaffAccountRequest, type StaffRoleOption } from '../services/userService';

const emptyForm: CreateStaffAccountRequest = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  password: '',
  confirmPassword: '',
  role: '',
};

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Unable to create the account.';
}

export function UsersPage() {
  const { notify } = useToast();
  const [roles, setRoles] = useState<StaffRoleOption[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loadingRoles, setLoadingRoles] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    userService.getAssignableRoles()
      .then((availableRoles) => {
        setRoles(availableRoles);
        setForm((current) => ({ ...current, role: current.role || availableRoles[0]?.name || '' }));
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRoles(false);
      });
    return () => controller.abort();
  }, []);

  const updateField = (field: keyof CreateStaffAccountRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const created = await userService.createStaffAccount(form);
      notify(`${created.role} account created for ${created.firstName} ${created.lastName}.`, 'success');
      setForm({ ...emptyForm, role: form.role });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="User accounts"
        subtitle="Create staff accounts and assign their system roles."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'User accounts' }]}
      />
      <Paper variant="outlined" sx={{ maxWidth: 760, p: { xs: 2, sm: 3 }, borderRadius: 1 }}>
        <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 2 }}>Create staff account</Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Box component="form" onSubmit={handleSubmit}>
          <Stack spacing={2}>
            <TextField label="First name" value={form.firstName} onChange={(event) => updateField('firstName', event.target.value)} required autoComplete="given-name" />
            <TextField label="Last name" value={form.lastName} onChange={(event) => updateField('lastName', event.target.value)} required autoComplete="family-name" />
            <TextField label="Email" type="email" value={form.email} onChange={(event) => updateField('email', event.target.value)} required autoComplete="email" />
            <TextField label="Phone" type="tel" value={form.phoneNumber} onChange={(event) => updateField('phoneNumber', event.target.value)} autoComplete="tel" />
            <TextField
              select
              label="System role"
              value={form.role}
              onChange={(event) => updateField('role', event.target.value)}
              required
              disabled={loadingRoles || roles.length === 0}
              helperText={roles.find((role) => role.name === form.role)?.description}
            >
              {roles.map((role) => <MenuItem key={role.name} value={role.name}>{role.name}</MenuItem>)}
            </TextField>
            <TextField label="Initial password" type="password" value={form.password} onChange={(event) => updateField('password', event.target.value)} required inputProps={{ minLength: 12 }} helperText="Use at least 12 characters." autoComplete="new-password" />
            <TextField label="Confirm password" type="password" value={form.confirmPassword} onChange={(event) => updateField('confirmPassword', event.target.value)} required autoComplete="new-password" />
            <Box>
              <Button type="submit" variant="contained" startIcon={<UserPlus size={18} />} disabled={saving || loadingRoles || roles.length === 0}>
                {saving ? 'Creating account…' : 'Create account'}
              </Button>
            </Box>
          </Stack>
        </Box>
      </Paper>
    </>
  );
}
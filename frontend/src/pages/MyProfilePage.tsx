import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Box, Button, Chip, Grid, MenuItem, Paper, TextField, Typography } from '@mui/material';
import { PageHeader } from '../components/PageHeader';
import { LoadingState } from '../components/LoadingState';
import { ErrorState } from '../components/ErrorState';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { patientService } from '../services/patientService';
import {
  BLOOD_GROUP_LABELS,
  type BloodGroup,
  type Patient,
  type PatientGender,
  type UpdatePatientProfileRequest,
} from '../types/patients';

function toForm(patient: Patient): UpdatePatientProfileRequest {
  return {
    firstName: patient.firstName,
    lastName: patient.lastName,
    dateOfBirth: patient.dateOfBirth ?? '',
    gender: patient.gender,
    bloodGroup: patient.bloodGroup,
    phone: patient.phone ?? '',
    address: patient.address ?? '',
    city: patient.city ?? '',
    state: patient.state ?? '',
    postalCode: patient.postalCode ?? '',
    emergencyContactName: patient.emergencyContactName ?? '',
    emergencyContactPhone: patient.emergencyContactPhone ?? '',
    insuranceProvider: patient.insuranceProvider ?? '',
    insuranceNumber: patient.insuranceNumber ?? '',
  };
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

/** Fields a self-registered patient still has to fill in. */
function missingFields(form: UpdatePatientProfileRequest) {
  const missing: string[] = [];
  if (!form.dateOfBirth) missing.push('date of birth');
  if (form.gender === 'Unknown') missing.push('gender');
  if (!form.phone.trim()) missing.push('phone');
  if (!form.address.trim() || !form.city.trim() || !form.state.trim()) missing.push('address');
  if (!form.emergencyContactName.trim() || !form.emergencyContactPhone.trim()) missing.push('emergency contact');
  return missing;
}

export function MyProfilePage() {
  const { notify } = useToast();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState<UpdatePatientProfileRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    patientService
      .getMine(controller.signal)
      .then((result) => {
        setPatient(result);
        setForm(toForm(result));
        setError('');
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const update = (field: keyof UpdatePatientProfileRequest, value: string) =>
    setForm((current) => (current ? { ...current, [field]: value } : current));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const saved = await patientService.updateMine({ ...form, dateOfBirth: form.dateOfBirth || null });
      setPatient(saved);
      setForm(toForm(saved));
      notify('Profile saved.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading your profile…" />;
  if (error || !patient || !form) {
    return (
      <ErrorState
        title="Your profile could not be loaded"
        message={error || 'Your patient record was not returned by the server.'}
        onRetry={() => setReloadKey((key) => key + 1)}
      />
    );
  }

  const missing = missingFields(form);

  return (
    <>
      <PageHeader
        title="My profile"
        subtitle="Your personal and contact details held by the hospital."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'My profile' }]}
      />

      <Paper variant="outlined" sx={{ p: 2.5, mb: 3, borderRadius: 1, display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'center' }}>
        <Box>
          <Typography variant="caption" color="text.secondary">Patient number</Typography>
          <Typography variant="h6" sx={{ fontFamily: 'monospace' }}>{patient.patientNumber}</Typography>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">Login e-mail</Typography>
          <Typography variant="body1">{patient.email ?? '—'}</Typography>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">Status</Typography>
          <Box><Chip size="small" label={patient.status} color={patient.status === 'Active' ? 'success' : 'default'} variant="outlined" /></Box>
        </Box>
      </Paper>

      {missing.length > 0 && (
        <Alert severity="info" sx={{ mb: 3 }}>
          Your profile is incomplete. Please add: {missing.join(', ')}.
        </Alert>
      )}

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1 }}>
        <Box component="form" onSubmit={handleSubmit}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <TextField label="First name" value={form.firstName} onChange={(e) => update('firstName', e.target.value)} required fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Last name" value={form.lastName} onChange={(e) => update('lastName', e.target.value)} required fullWidth />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Date of birth" type="date" value={form.dateOfBirth ?? ''} onChange={(e) => update('dateOfBirth', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} inputProps={{ max: new Date().toISOString().slice(0, 10) }} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField select label="Gender" value={form.gender} onChange={(e) => update('gender', e.target.value as PatientGender)} fullWidth>
                <MenuItem value="Unknown">Not specified</MenuItem>
                <MenuItem value="Female">Female</MenuItem>
                <MenuItem value="Male">Male</MenuItem>
                <MenuItem value="Other">Other</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField select label="Blood group" value={form.bloodGroup} onChange={(e) => update('bloodGroup', e.target.value as BloodGroup)} fullWidth>
                {(Object.keys(BLOOD_GROUP_LABELS) as BloodGroup[]).map((key) => (
                  <MenuItem key={key} value={key}>{BLOOD_GROUP_LABELS[key]}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Phone" type="tel" value={form.phone} onChange={(e) => update('phone', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Email" value={patient.email ?? ''} fullWidth disabled helperText="Your e-mail is your login and cannot be changed here." />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Street address" value={form.address} onChange={(e) => update('address', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="City" value={form.city} onChange={(e) => update('city', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="State / region" value={form.state} onChange={(e) => update('state', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Postal code" value={form.postalCode} onChange={(e) => update('postalCode', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Emergency contact name" value={form.emergencyContactName} onChange={(e) => update('emergencyContactName', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Emergency contact phone" type="tel" value={form.emergencyContactPhone} onChange={(e) => update('emergencyContactPhone', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Insurance provider" value={form.insuranceProvider} onChange={(e) => update('insuranceProvider', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Insurance number" value={form.insuranceNumber} onChange={(e) => update('insuranceNumber', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Button onClick={() => setForm(toForm(patient))} disabled={saving}>Reset</Button>
              <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</Button>
            </Grid>
          </Grid>
        </Box>
      </Paper>
    </>
  );
}

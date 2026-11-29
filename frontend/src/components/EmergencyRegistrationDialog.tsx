import { useEffect, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, TextField, Typography,
} from '@mui/material';
import { Siren } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { emergencyService } from '../services/emergencyService';
import {
  EMERGENCY_TYPES,
  IDENTIFICATION_OPTIONS,
  type EmergencyLookup,
  type EmergencyRegistrationResult,
  type EmergencyType,
  type IdentificationStatus,
} from '../types/emergency';
import type { PatientGender } from '../types/patients';

interface Props {
  open: boolean;
  onClose: () => void;
  /**
   * Optional. When given (for example by the ambulance dispatch desk), the dialog hands the new patient to the caller
   * instead of opening the emergency dashboard. The registration itself is exactly the same request.
   */
  onRegistered?: (result: EmergencyRegistrationResult) => void;
  /** Optional prefill, e.g. a reference to the ambulance request. */
  initialNotes?: string;
}

const GENDERS: PatientGender[] = ['Unknown', 'Male', 'Female', 'Other'];

const emptyForm = {
  patientName: '',
  approximateAge: '',
  gender: 'Unknown' as PatientGender,
  emergencyType: 'Other' as EmergencyType,
  identificationStatus: 'Unidentified' as Exclude<IdentificationStatus, 'Identified'>,
  emergencyNotes: '',
  doctorId: '',
  bedId: '',
};

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function EmergencyRegistrationDialog({ open, onClose, onRegistered, initialNotes }: Props) {
  const { notify } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [lookup, setLookup] = useState<EmergencyLookup | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [saving, setSaving] = useState(false);

  // Doctors and free beds are optional extras: if they fail to load, the emergency can still be registered.
  useEffect(() => {
    if (!open) return undefined;
    setForm({ ...emptyForm, emergencyNotes: initialNotes ?? '' });
    setLookupError('');
    const controller = new AbortController();
    emergencyService
      .getLookup(controller.signal)
      .then(setLookup)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLookupError(getErrorMessage(error));
      });
    return () => controller.abort();
  }, [open, initialNotes]);

  const set = <K extends keyof typeof emptyForm>(field: K, value: (typeof emptyForm)[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const needsName = form.identificationStatus === 'IdentifiedIncomplete' && !form.patientName.trim();
  const ageValue = form.approximateAge.trim() === '' ? null : Number(form.approximateAge);
  const ageInvalid = ageValue !== null && (!Number.isInteger(ageValue) || ageValue < 0 || ageValue > 130);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || needsName || ageInvalid) return; // guards against double submission
    setSaving(true);
    try {
      const result = await emergencyService.register({
        patientName: form.patientName.trim() || undefined,
        approximateAge: ageValue,
        gender: form.gender,
        emergencyType: form.emergencyType,
        identificationStatus: form.identificationStatus,
        emergencyNotes: form.emergencyNotes.trim() || undefined,
        doctorId: form.doctorId || null,
        bedId: form.bedId || null,
      });
      notify(`Emergency patient ${result.patientNumber} registered.`, 'success');
      onClose();
      if (onRegistered) onRegistered(result);
      else navigate(`${ROUTES.emergency}/${result.patientId}`, { state: { warnings: result.warnings } });
    } catch (error) {
      notify(getErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} fullWidth maxWidth="md">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'error.main' }}>
        <Siren size={22} /> Emergency patient registration
      </DialogTitle>
      <Box component="form" onSubmit={submit}>
        <DialogContent dividers>
          <Alert severity="warning" sx={{ mb: 2 }}>
            Only the emergency details are needed now. Phone, address, date of birth and contact can be added later
            with <strong>Complete Patient Details</strong>.
          </Alert>
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Patient name"
                value={form.patientName}
                onChange={(e) => set('patientName', e.target.value)}
                helperText="Leave blank if unknown - saved as Unknown Patient"
                error={needsName}
                inputProps={{ maxLength: 200 }}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <TextField
                fullWidth
                label="Approximate age"
                type="number"
                value={form.approximateAge}
                onChange={(e) => set('approximateAge', e.target.value)}
                error={ageInvalid}
                helperText={ageInvalid ? '0 to 130' : 'Optional'}
                inputProps={{ min: 0, max: 130 }}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <TextField select fullWidth label="Gender" value={form.gender} onChange={(e) => set('gender', e.target.value as PatientGender)}>
                {GENDERS.map((gender) => <MenuItem key={gender} value={gender}>{gender}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField select fullWidth required label="Emergency type" value={form.emergencyType} onChange={(e) => set('emergencyType', e.target.value as EmergencyType)}>
                {EMERGENCY_TYPES.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                select
                fullWidth
                required
                label="Identification status"
                value={form.identificationStatus}
                onChange={(e) => set('identificationStatus', e.target.value as Exclude<IdentificationStatus, 'Identified'>)}
                helperText={needsName ? 'Enter the patient name for an identified patient' : undefined}
                error={needsName}
              >
                {IDENTIFICATION_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                multiline
                minRows={2}
                label="Emergency notes"
                value={form.emergencyNotes}
                onChange={(e) => set('emergencyNotes', e.target.value)}
                inputProps={{ maxLength: 1000 }}
              />
            </Grid>

            <Grid item xs={12}>
              <Typography variant="subtitle2">Care team and bed (optional - can be assigned afterwards)</Typography>
              {lookupError && <Alert severity="info" sx={{ mt: 1 }}>Doctors and beds could not be loaded ({lookupError}). You can still register the patient.</Alert>}
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField select fullWidth label="Assign doctor" value={form.doctorId} onChange={(e) => set('doctorId', e.target.value)}>
                <MenuItem value="">Assign later</MenuItem>
                {lookup?.doctors.map((doctor) => (
                  <MenuItem key={doctor.id} value={doctor.id}>{doctor.name} - {doctor.specialization}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                select
                fullWidth
                label="Assign bed"
                value={form.bedId}
                onChange={(e) => set('bedId', e.target.value)}
                helperText={lookup && lookup.beds.length === 0 ? 'No beds are available right now - you can still register the patient.' : undefined}
              >
                <MenuItem value="">Assign later</MenuItem>
                {lookup?.beds.map((bed) => (
                  <MenuItem key={bed.id} value={bed.id}>{bed.label}{bed.wardType === 'Emergency' ? ' (Emergency ward)' : ''}</MenuItem>
                ))}
              </TextField>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            type="submit"
            variant="contained"
            color="error"
            disabled={saving || needsName || ageInvalid}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Siren size={18} />}
          >
            {saving ? 'Registering...' : 'Register emergency patient'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

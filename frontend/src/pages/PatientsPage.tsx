import { useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  InputAdornment,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Search, UserPlus } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../contexts/AuthContext';
import { EmergencyRegistrationDialog } from '../components/EmergencyRegistrationDialog';
import { ApiError } from '../services/apiClient';
import { patientService } from '../services/patientService';
import type { CreatePatientRequest, Patient, PatientGender, PatientPage } from '../types/patients';
import { PageHeader } from '../components/PageHeader';
import { useToast } from '../hooks/useToast';

const PAGE_SIZE = 10;

const emptyForm: CreatePatientRequest = {
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  gender: 'Female',
  phone: '',
  email: '',
  address: '',
  city: '',
  state: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
};

function formatDate(value: string | null) {
  if (!value) return '—';
  // 'yyyy-MM-dd' must be parsed as a local date; new Date('yyyy-MM-dd') is UTC and can show the previous day.
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(year, month - 1, day));
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function PatientsPage() {
  const { notify } = useToast();
  const { user } = useAuth();
  const canEmergency = Boolean(user?.permissions?.includes('emergency.manage'));
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [patientPage, setPatientPage] = useState<PatientPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<CreatePatientRequest>(emptyForm);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      patientService
        .getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal)
        .then((result) => {
          setPatientPage(result);
          setError('');
        })
        .catch((requestError: unknown) => {
          if (!controller.signal.aborted) setError(getErrorMessage(requestError));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, search ? 250 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, pageNumber]);

  const updateField = (field: keyof CreatePatientRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await patientService.create(form);
      setDialogOpen(false);
      setForm(emptyForm);
      setSearch('');
      setPageNumber(0);
      if (!search && pageNumber === 0) {
        const result = await patientService.getPage('', 1, PAGE_SIZE);
        setPatientPage(result);
        setError('');
      }
      notify('Patient registered successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="Patient directory and registration"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Patients' }]}
        actions={
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {canEmergency && (
              <Button variant="contained" color="error" onClick={() => setEmergencyOpen(true)} sx={{ fontWeight: 700 }}>
                🚨 Emergency Registration
              </Button>
            )}
            <Button variant="contained" startIcon={<UserPlus size={18} />} onClick={() => setDialogOpen(true)}>
              Register patient
            </Button>
          </Box>
        }
      />

      <Box sx={{ mb: 2.5, display: 'flex', alignItems: 'baseline', gap: 1.25 }}>
        <Typography variant="h5" component="p" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          {patientPage?.totalCount ?? '—'}
        </Typography>
        <Typography variant="body2" color="text.secondary">registered patients</Typography>
      </Box>

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Patient directory</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search name, ID, phone or email"
            inputProps={{ 'aria-label': 'Search patients' }}
            sx={{ width: { xs: '100%', sm: 300 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start"><Search size={17} /></InputAdornment>
              ),
            }}
          />
        </Box>

        {error && !loading ? (
          <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>
        ) : (
          <TableContainer sx={{ minHeight: 280 }}>
            <Table aria-label="Patient directory">
              <TableHead>
                <TableRow>
                  <TableCell>Patient</TableCell>
                  <TableCell>Patient ID</TableCell>
                  <TableCell>Date of birth</TableCell>
                  <TableCell>Contact</TableCell>
                  <TableCell>Location</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ height: 220 }}><CircularProgress size={28} /></TableCell></TableRow>
                ) : patientPage?.items.length ? (
                  patientPage.items.map((patient: Patient) => (
                    <TableRow key={patient.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{patient.firstName} {patient.lastName}</Typography>
                        {patient.isEmergency && (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.25 }}>
                            <Chip size="small" color="error" label="Emergency" />
                            {patient.identification && patient.identification !== 'Identified' && (
                              <Chip size="small" color="warning" variant="outlined" label={patient.identification === 'Unidentified' ? 'Unidentified' : 'Details incomplete'} />
                            )}
                            <Typography component={RouterLink} to={`${ROUTES.emergency}/${patient.id}`} variant="caption" sx={{ color: 'error.main' }}>
                              Dashboard
                            </Typography>
                          </Box>
                        )}
                        <Typography variant="caption" color="text.secondary">{patient.gender === 'Unknown' ? 'Gender not set' : patient.gender}{patient.hasPortalAccount ? ' · Portal account' : ''}</Typography>
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{patient.patientNumber}</TableCell>
                      <TableCell>{formatDate(patient.dateOfBirth)}</TableCell>
                      <TableCell>
                        <Typography variant="body2">{patient.phone || 'No phone'}</Typography>
                        <Typography variant="caption" color="text.secondary">{patient.email || 'No email'}</Typography>
                      </TableCell>
                      <TableCell>{[patient.city, patient.state].filter(Boolean).join(', ') || '—'}</TableCell>
                      <TableCell><Chip size="small" label={patient.status} color={patient.status === 'Active' ? 'success' : 'default'} variant="outlined" /></TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ height: 220 }}>
                    <Typography color="text.secondary">{search ? 'No patients match this search.' : 'No patients registered yet.'}</Typography>
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <TablePagination
          component="div"
          count={patientPage?.totalCount ?? 0}
          page={pageNumber}
          onPageChange={(_, nextPage) => setPageNumber(nextPage)}
          rowsPerPage={PAGE_SIZE}
          rowsPerPageOptions={[PAGE_SIZE]}
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count}`}
        />
      </Paper>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="md">
        <Box component="form" onSubmit={handleCreate}>
          <DialogTitle>Register patient</DialogTitle>
          <DialogContent dividers>
            <Grid container spacing={2} sx={{ pt: 0.5 }}>
              <Grid item xs={12} sm={6}>
                <TextField label="First name" value={form.firstName} onChange={(event) => updateField('firstName', event.target.value)} required fullWidth autoFocus />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Last name" value={form.lastName} onChange={(event) => updateField('lastName', event.target.value)} required fullWidth />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Date of birth" type="date" value={form.dateOfBirth} onChange={(event) => updateField('dateOfBirth', event.target.value)} required fullWidth InputLabelProps={{ shrink: true }} inputProps={{ max: new Date().toISOString().slice(0, 10) }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField select label="Gender" value={form.gender} onChange={(event) => updateField('gender', event.target.value as PatientGender)} required fullWidth>
                  <MenuItem value="Female">Female</MenuItem><MenuItem value="Male">Male</MenuItem><MenuItem value="Other">Other</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Phone" value={form.phone} onChange={(event) => updateField('phone', event.target.value)} required fullWidth />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Email" type="email" value={form.email} onChange={(event) => updateField('email', event.target.value)} fullWidth />
              </Grid>
              <Grid item xs={12}>
                <TextField label="Street address" value={form.address} onChange={(event) => updateField('address', event.target.value)} required fullWidth />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="City" value={form.city} onChange={(event) => updateField('city', event.target.value)} required fullWidth />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="State / region" value={form.state} onChange={(event) => updateField('state', event.target.value)} required fullWidth />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Emergency contact name" value={form.emergencyContactName} onChange={(event) => updateField('emergencyContactName', event.target.value)} required fullWidth />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Emergency contact phone" value={form.emergencyContactPhone} onChange={(event) => updateField('emergencyContactPhone', event.target.value)} required fullWidth />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Registering…' : 'Register patient'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <EmergencyRegistrationDialog open={emergencyOpen} onClose={() => setEmergencyOpen(false)} />
    </>
  );
}
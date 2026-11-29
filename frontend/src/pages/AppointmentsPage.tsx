import { useEffect, useMemo, useState, type FormEvent } from 'react';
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
import { CalendarPlus, Search } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { appointmentService } from '../services/appointmentService';
import { setupService } from '../services/setupService';
import type { Appointment, AppointmentLookup, AppointmentPage, AppointmentType, CreateAppointmentRequest } from '../types/appointments';
import { formatSafeDate } from '../utils/formatters';
import { formatSafeTime } from '../utils/formatters';

const PAGE_SIZE = 10;

const todayString = new Date().toISOString().slice(0, 10);

const emptyForm: CreateAppointmentRequest = {
  patientId: '',
  doctorId: '',
  appointmentDate: todayString,
  startTime: '09:00',
  endTime: '09:30',
  type: 'Consultation',
  reason: '',
  notes: '',
};

function formatDisplayDate(value: string | null | undefined) {
  return formatSafeDate(value);
}

function formatDisplayTime(value: string | null | undefined) {
  return formatSafeTime(value);
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function getStatusColor(status: Appointment['status']) {
  switch (status) {
    case 'Completed':
      return 'success';
    case 'Cancelled':
      return 'error';
    case 'CheckedIn':
    case 'InConsultation':
      return 'info';
    case 'Confirmed':
      return 'warning';
    default:
      return 'default';
  }
}

export function AppointmentsPage() {
  const { notify } = useToast();
  const { user } = useAuth();
  const canManage = Boolean(user?.permissions?.includes('appointments.manage'));
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [appointmentPage, setAppointmentPage] = useState<AppointmentPage | null>(null);
  const [lookup, setLookup] = useState<AppointmentLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<CreateAppointmentRequest>(emptyForm);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      Promise.all([
        appointmentService.getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal),
        appointmentService.getLookup(controller.signal),
      ])
        .then(([page, options]) => {
          setAppointmentPage(page);
          setLookup(options);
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
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, pageNumber]);

  const updateField = (field: keyof CreateAppointmentRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const canSubmit = useMemo(
    () => Boolean(form.patientId && form.doctorId && form.appointmentDate && form.startTime && form.endTime),
    [form],
  );

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await appointmentService.cancel(cancelTarget.id, cancelReason);
      setCancelTarget(null);
      setCancelReason('');
      setAppointmentPage(await appointmentService.getPage(search, pageNumber + 1, PAGE_SIZE));
      notify('Appointment cancelled. The patient and doctor were notified.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleStatus = async (appointment: Appointment, status: 'Confirmed' | 'CheckedIn' | 'NoShow') => {
    try {
      await setupService.updateAppointmentStatus(appointment.id, status);
      setAppointmentPage(await appointmentService.getPage(search, pageNumber + 1, PAGE_SIZE));
      notify(`Appointment ${appointment.appointmentNumber} marked ${status === 'CheckedIn' ? 'checked in' : status === 'NoShow' ? 'no-show' : 'confirmed'}.`, 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    }
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      notify('Please select a patient, doctor, and appointment time.', 'error');
      return;
    }

    setSaving(true);
    try {
      await appointmentService.create(form);
      setDialogOpen(false);
      setForm(emptyForm);
      setSearch('');
      setPageNumber(0);
      const refreshedPage = await appointmentService.getPage('', 1, PAGE_SIZE);
      setAppointmentPage(refreshedPage);
      notify('Appointment booked successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle="Clinic scheduling and booking"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Appointments' }]}
        actions={
          <Button variant="contained" startIcon={<CalendarPlus size={18} />} onClick={() => setDialogOpen(true)}>
            Book appointment
          </Button>
        }
      />

      <Box sx={{ mb: 2.5, display: 'flex', alignItems: 'baseline', gap: 1.25 }}>
        <Typography variant="h5" component="p" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          {appointmentPage?.totalCount ?? '—'}
        </Typography>
        <Typography variant="body2" color="text.secondary">scheduled visits</Typography>
      </Box>

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Appointment list</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search patient, doctor or ID"
            inputProps={{ 'aria-label': 'Search appointments' }}
            sx={{ width: { xs: '100%', sm: 320 } }}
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
            <Table aria-label="Appointment list">
              <TableHead>
                <TableRow>
                  <TableCell>Appointment</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Doctor</TableCell>
                  <TableCell>Time</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ height: 220 }}>
                      <CircularProgress size={28} />
                    </TableCell>
                  </TableRow>
                ) : appointmentPage?.items.length ? (
                  appointmentPage.items.map((appointment: Appointment) => (
                    <TableRow key={appointment.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{appointment.appointmentNumber}</Typography>
                        <Typography variant="caption" color="text.secondary">{appointment.departmentName}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{appointment.patientName}</Typography>
                        {appointment.reason && <Typography variant="caption" color="text.secondary">{appointment.reason}</Typography>}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{appointment.doctorName}</Typography>
                        <Typography variant="caption" color="text.secondary">{appointment.departmentName}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{formatDisplayDate(appointment.appointmentDate)}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {formatDisplayTime(appointment.startTime)} – {formatDisplayTime(appointment.endTime)}
                        </Typography>
                      </TableCell>
                      <TableCell>{appointment.type}</TableCell>
                      <TableCell>
                        <Chip size="small" label={appointment.status} color={getStatusColor(appointment.status)} variant="outlined" />
                      </TableCell>
                      {canManage && (
                        <TableCell align="right">
                          {appointment.status === 'Scheduled' && (
                            <Button size="small" onClick={() => void handleStatus(appointment, 'Confirmed')}>Confirm</Button>
                          )}
                          {['Scheduled', 'Confirmed'].includes(appointment.status) && (
                            <Button size="small" onClick={() => void handleStatus(appointment, 'CheckedIn')}>Check in</Button>
                          )}
                          {['Scheduled', 'Confirmed', 'CheckedIn'].includes(appointment.status) && (
                            <Button size="small" color="warning" onClick={() => void handleStatus(appointment, 'NoShow')}>No-show</Button>
                          )}
                          {['Scheduled', 'Confirmed', 'CheckedIn'].includes(appointment.status) ? (
                            <Button size="small" color="error" onClick={() => { setCancelTarget(appointment); setCancelReason(''); }}>Cancel</Button>
                          ) : null}
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ height: 220 }}>
                      <Typography color="text.secondary">
                        {search ? 'No appointments match this search.' : 'No appointments scheduled yet.'}
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <TablePagination
          component="div"
          count={appointmentPage?.totalCount ?? 0}
          page={pageNumber}
          onPageChange={(_, nextPage) => setPageNumber(nextPage)}
          rowsPerPage={PAGE_SIZE}
          rowsPerPageOptions={[PAGE_SIZE]}
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count}`}
        />
      </Paper>

      <Dialog open={Boolean(cancelTarget)} onClose={() => !cancelling && setCancelTarget(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Cancel appointment {cancelTarget?.appointmentNumber}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" sx={{ mb: 2 }}>
            {cancelTarget?.patientName} with {cancelTarget?.doctorName} on {formatDisplayDate(cancelTarget?.appointmentDate)}. The patient and the doctor will be notified.
          </Typography>
          <TextField label="Reason (optional)" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} fullWidth multiline minRows={2} inputProps={{ maxLength: 500 }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelTarget(null)} disabled={cancelling}>Keep appointment</Button>
          <Button color="error" variant="contained" onClick={() => void handleCancel()} disabled={cancelling}>{cancelling ? 'Cancelling…' : 'Cancel appointment'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="md" fullWidth>
        <Box component="form" onSubmit={handleCreate}>
          <DialogTitle>Book appointment</DialogTitle>
          <DialogContent dividers>
            <Grid container spacing={2} sx={{ pt: 0.5 }}>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Patient"
                  value={form.patientId}
                  onChange={(event) => updateField('patientId', event.target.value)}
                  required
                  fullWidth
                >
                  {lookup?.patients.length ? (
                    lookup.patients.map((patient) => (
                      <MenuItem key={patient.id} value={patient.id}>{patient.fullName} · {patient.patientNumber}</MenuItem>
                    ))
                  ) : (
                    <MenuItem value="" disabled>No patients available</MenuItem>
                  )}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Doctor"
                  value={form.doctorId}
                  onChange={(event) => updateField('doctorId', event.target.value)}
                  required
                  fullWidth
                >
                  {lookup?.doctors.length ? (
                    lookup.doctors.map((doctor) => (
                      <MenuItem key={doctor.id} value={doctor.id}>{doctor.fullName} · {doctor.specialization}</MenuItem>
                    ))
                  ) : (
                    <MenuItem value="" disabled>No doctors available</MenuItem>
                  )}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Appointment date"
                  type="date"
                  value={form.appointmentDate}
                  onChange={(event) => updateField('appointmentDate', event.target.value)}
                  required
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField
                  label="Start time"
                  type="time"
                  value={form.startTime}
                  onChange={(event) => updateField('startTime', event.target.value)}
                  required
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField
                  label="End time"
                  type="time"
                  value={form.endTime}
                  onChange={(event) => updateField('endTime', event.target.value)}
                  required
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Visit type"
                  value={form.type}
                  onChange={(event) => updateField('type', event.target.value as AppointmentType)}
                  fullWidth
                >
                  <MenuItem value="Consultation">Consultation</MenuItem>
                  <MenuItem value="FollowUp">Follow up</MenuItem>
                  <MenuItem value="Emergency">Emergency</MenuItem>
                  <MenuItem value="Procedure">Procedure</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Reason" value={form.reason} onChange={(event) => updateField('reason', event.target.value)} fullWidth />
              </Grid>
              <Grid item xs={12}>
                <TextField label="Notes" value={form.notes} onChange={(event) => updateField('notes', event.target.value)} multiline minRows={3} fullWidth />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => !saving && setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!canSubmit || saving}>
              {saving ? 'Booking…' : 'Save appointment'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}

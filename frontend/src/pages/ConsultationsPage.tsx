import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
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
import { ClipboardList, Search, Stethoscope } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { consultationService } from '../services/consultationService';
import type { Consultation, ConsultationLookup, ConsultationPage, CreateConsultationRequest } from '../types/consultations';
import { formatSafeDate } from '../utils/formatters';
import { formatSafeTime } from '../utils/formatters';

const PAGE_SIZE = 10;

const emptyForm: CreateConsultationRequest = {
  appointmentId: '',
  chiefComplaint: '',
  symptoms: '',
  examination: '',
  diagnosis: '',
  treatmentPlan: '',
  doctorNotes: '',
  followUpDate: '',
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

export function ConsultationsPage() {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [consultationPage, setConsultationPage] = useState<ConsultationPage | null>(null);
  const [lookup, setLookup] = useState<ConsultationLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<CreateConsultationRequest>(emptyForm);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      Promise.all([
        consultationService.getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal),
        consultationService.getLookup(controller.signal),
      ])
        .then(([page, options]) => {
          setConsultationPage(page);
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

  const updateField = (field: keyof CreateConsultationRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const canSubmit = useMemo(() => Boolean(form.appointmentId), [form.appointmentId]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      notify('Please select an appointment before recording a consultation.', 'error');
      return;
    }

    setSaving(true);
    try {
      await consultationService.create(form);
      setDialogOpen(false);
      setForm(emptyForm);
      setSearch('');
      setPageNumber(0);
      const refreshedPage = await consultationService.getPage('', 1, PAGE_SIZE);
      setConsultationPage(refreshedPage);
      notify('Consultation recorded successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Consultations"
        subtitle="Clinical notes and treatment plans"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Consultations' }]}
        actions={
          <Button variant="contained" startIcon={<ClipboardList size={18} />} onClick={() => setDialogOpen(true)}>
            Record consultation
          </Button>
        }
      />

      <Box sx={{ mb: 2.5, display: 'flex', alignItems: 'baseline', gap: 1.25 }}>
        <Typography variant="h5" component="p" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          {consultationPage?.totalCount ?? '—'}
        </Typography>
        <Typography variant="body2" color="text.secondary">consultation notes</Typography>
      </Box>

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Consultation list</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search patient, doctor or diagnosis"
            inputProps={{ 'aria-label': 'Search consultations' }}
            sx={{ width: { xs: '100%', sm: 360 } }}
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
            <Table aria-label="Consultation list">
              <TableHead>
                <TableRow>
                  <TableCell>Appointment</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Doctor</TableCell>
                  <TableCell>Visit</TableCell>
                  <TableCell>Diagnosis</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ height: 220 }}>
                      <CircularProgress size={28} />
                    </TableCell>
                  </TableRow>
                ) : consultationPage?.items.length ? (
                  consultationPage.items.map((consultation: Consultation) => (
                    <TableRow key={consultation.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{consultation.appointmentNumber}</Typography>
                        <Typography variant="caption" color="text.secondary">{consultation.departmentName}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{consultation.patientName}</Typography>
                        {consultation.chiefComplaint && <Typography variant="caption" color="text.secondary">{consultation.chiefComplaint}</Typography>}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{consultation.doctorName}</Typography>
                        <Typography variant="caption" color="text.secondary">{consultation.departmentName}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{formatDisplayDate(consultation.appointmentDate)}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {formatDisplayTime(consultation.startTime)} – {formatDisplayTime(consultation.endTime)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{consultation.diagnosis || 'No diagnosis recorded'}</Typography>
                        {consultation.followUpDate && (
                          <Typography variant="caption" color="text.secondary">Follow-up: {formatDisplayDate(consultation.followUpDate)}</Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ height: 220 }}>
                      <Typography color="text.secondary">
                        {search ? 'No consultations match this search.' : 'No consultations recorded yet.'}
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
          count={consultationPage?.totalCount ?? 0}
          page={pageNumber}
          onPageChange={(_, nextPage) => setPageNumber(nextPage)}
          rowsPerPage={PAGE_SIZE}
          rowsPerPageOptions={[PAGE_SIZE]}
        />
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Record consultation</DialogTitle>
        <Box component="form" onSubmit={handleCreate}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <TextField
                  select
                  fullWidth
                  label="Appointment"
                  value={form.appointmentId}
                  onChange={(event) => updateField('appointmentId', event.target.value)}
                  required
                >
                  {lookup?.appointments.length ? (
                    lookup.appointments.map((appointment) => (
                      <MenuItem key={appointment.id} value={appointment.id}>
                        {appointment.appointmentNumber} · {appointment.patientName} · {appointment.doctorName}
                      </MenuItem>
                    ))
                  ) : (
                    <MenuItem value="" disabled>No appointments available</MenuItem>
                  )}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Follow-up date"
                  type="date"
                  value={form.followUpDate}
                  InputLabelProps={{ shrink: true }}
                  onChange={(event) => updateField('followUpDate', event.target.value)}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Chief complaint"
                  value={form.chiefComplaint}
                  onChange={(event) => updateField('chiefComplaint', event.target.value)}
                  placeholder="Patient's main concern"
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Symptoms"
                  multiline
                  minRows={3}
                  value={form.symptoms}
                  onChange={(event) => updateField('symptoms', event.target.value)}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Examination"
                  multiline
                  minRows={3}
                  value={form.examination}
                  onChange={(event) => updateField('examination', event.target.value)}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Diagnosis"
                  value={form.diagnosis}
                  onChange={(event) => updateField('diagnosis', event.target.value)}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Treatment plan"
                  multiline
                  minRows={3}
                  value={form.treatmentPlan}
                  onChange={(event) => updateField('treatmentPlan', event.target.value)}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Doctor notes"
                  multiline
                  minRows={3}
                  value={form.doctorNotes}
                  onChange={(event) => updateField('doctorNotes', event.target.value)}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!canSubmit || saving} startIcon={<Stethoscope size={18} />}>
              {saving ? 'Saving...' : 'Save consultation'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}

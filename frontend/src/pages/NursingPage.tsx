import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Grid,
  InputAdornment,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { NotebookPen, Search } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { nursingService } from '../services/nursingService';
import type { CreateNursingNoteRequest, CreateVitalSignRequest, NursingLookup, NursingPage } from '../types/nursing';
import { formatSafeDate } from '../utils/formatters';

const PAGE_SIZE = 10;

const createInitialVitalSign = (): CreateVitalSignRequest => ({
  patientId: '',
  admissionId: '',
  temperatureCelsius: null,
  systolicBp: null,
  diastolicBp: null,
  heartRate: null,
  respiratoryRate: null,
  oxygenSaturation: null,
  weightKg: null,
  heightCm: null,
});

const createInitialNote = (): CreateNursingNoteRequest => ({
  patientId: '',
  admissionId: '',
  note: '',
});

function formatDisplayDate(value: string | null | undefined) {
  return formatSafeDate(value, true);
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function NursingPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [page, setPage] = useState<NursingPage | null>(null);
  const [lookup, setLookup] = useState<NursingLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingVital, setSavingVital] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [error, setError] = useState('');
  const [vitalForm, setVitalForm] = useState<CreateVitalSignRequest>(createInitialVitalSign());
  const [noteForm, setNoteForm] = useState<CreateNursingNoteRequest>(createInitialNote());

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      Promise.all([
        nursingService.getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal),
        nursingService.getLookup(controller.signal),
      ])
        .then(([result, options]) => {
          setPage(result);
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
  }, [search, pageNumber, user]);

  const vitalCanSubmit = useMemo(() => Boolean(vitalForm.patientId), [vitalForm]);
  const noteCanSubmit = useMemo(() => Boolean(noteForm.patientId && noteForm.note.trim()), [noteForm]);

  const handleVitalSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!vitalCanSubmit) {
      notify('Please select a patient before recording vitals.', 'error');
      return;
    }

    setSavingVital(true);
    try {
      await nursingService.createVitalSign({
        ...vitalForm,
        admissionId: vitalForm.admissionId || null,
      });
      setVitalForm(createInitialVitalSign());
      const refreshedPage = await nursingService.getPage('', 1, PAGE_SIZE);
      setPage(refreshedPage);
      notify('Vital signs recorded.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSavingVital(false);
    }
  };

  const handleNoteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!noteCanSubmit) {
      notify('Please select a patient and add a nursing note.', 'error');
      return;
    }

    setSavingNote(true);
    try {
      await nursingService.createNursingNote({
        ...noteForm,
        admissionId: noteForm.admissionId || null,
      });
      setNoteForm(createInitialNote());
      const refreshedPage = await nursingService.getPage('', 1, PAGE_SIZE);
      setPage(refreshedPage);
      notify('Nursing note added.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Nursing"
        subtitle="Vital signs and inpatient observations"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Nursing' }]}
      />

      <Paper variant="outlined" sx={{ p: 2, mb: 3, borderRadius: 1 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Nursing overview</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search patient or nurse"
            inputProps={{ 'aria-label': 'Search nursing records' }}
            sx={{ width: { xs: '100%', sm: 360 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start"><Search size={17} /></InputAdornment>
              ),
            }}
          />
        </Box>

        {error && !loading ? (
          <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>
        ) : null}

        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }} component="form" onSubmit={handleVitalSubmit}>
              <Typography variant="h6" sx={{ mb: 2 }}><NotebookPen size={18} style={{ marginRight: 8, verticalAlign: 'middle' }} />Record vitals</Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <TextField
                    select
                    fullWidth
                    label="Patient"
                    value={vitalForm.patientId}
                    onChange={(event) => setVitalForm((current) => ({ ...current, patientId: event.target.value }))}
                  >
                    {lookup?.patients.length ? lookup.patients.map((patient) => (
                      <MenuItem key={patient.id} value={patient.id}>{patient.fullName} · {patient.patientNumber}</MenuItem>
                    )) : <MenuItem value="" disabled>No patients available</MenuItem>}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    select
                    fullWidth
                    label="Admission (optional)"
                    value={vitalForm.admissionId ?? ''}
                    onChange={(event) => setVitalForm((current) => ({ ...current, admissionId: event.target.value || '' }))}
                  >
                    <MenuItem value="">None</MenuItem>
                    {lookup?.admissions.length ? lookup.admissions.map((admission) => (
                      <MenuItem key={admission.id} value={admission.id}>{admission.admissionNumber} · {admission.patientName}</MenuItem>
                    )) : null}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={4}><TextField fullWidth type="number" label="Temperature °C" value={vitalForm.temperatureCelsius ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, temperatureCelsius: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12} md={4}><TextField fullWidth type="number" label="Systolic" value={vitalForm.systolicBp ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, systolicBp: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12} md={4}><TextField fullWidth type="number" label="Diastolic" value={vitalForm.diastolicBp ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, diastolicBp: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12} md={4}><TextField fullWidth type="number" label="Heart rate" value={vitalForm.heartRate ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, heartRate: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12} md={4}><TextField fullWidth type="number" label="Resp rate" value={vitalForm.respiratoryRate ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, respiratoryRate: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12} md={4}><TextField fullWidth type="number" label="O2 sat %" value={vitalForm.oxygenSaturation ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, oxygenSaturation: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12} md={6}><TextField fullWidth type="number" label="Weight kg" value={vitalForm.weightKg ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, weightKg: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12} md={6}><TextField fullWidth type="number" label="Height cm" value={vitalForm.heightCm ?? ''} onChange={(event) => setVitalForm((current) => ({ ...current, heightCm: event.target.value === '' ? null : Number(event.target.value) }))} /></Grid>
                <Grid item xs={12}><Button type="submit" variant="contained" disabled={!vitalCanSubmit || savingVital}>{savingVital ? 'Saving...' : 'Save vital signs'}</Button></Grid>
              </Grid>
            </Paper>
          </Grid>

          <Grid item xs={12} md={6}>
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }} component="form" onSubmit={handleNoteSubmit}>
              <Typography variant="h6" sx={{ mb: 2 }}>Write nursing note</Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <TextField
                    select
                    fullWidth
                    label="Patient"
                    value={noteForm.patientId}
                    onChange={(event) => setNoteForm((current) => ({ ...current, patientId: event.target.value }))}
                  >
                    {lookup?.patients.length ? lookup.patients.map((patient) => (
                      <MenuItem key={patient.id} value={patient.id}>{patient.fullName}</MenuItem>
                    )) : <MenuItem value="" disabled>No patients available</MenuItem>}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    select
                    fullWidth
                    label="Admission (optional)"
                    value={noteForm.admissionId ?? ''}
                    onChange={(event) => setNoteForm((current) => ({ ...current, admissionId: event.target.value || '' }))}
                  >
                    <MenuItem value="">None</MenuItem>
                    {lookup?.admissions.length ? lookup.admissions.map((admission) => (
                      <MenuItem key={admission.id} value={admission.id}>{admission.admissionNumber}</MenuItem>
                    )) : null}
                  </TextField>
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    minRows={6}
                    label="Nursing note"
                    value={noteForm.note}
                    onChange={(event) => setNoteForm((current) => ({ ...current, note: event.target.value }))}
                  />
                </Grid>
                <Grid item xs={12}><Button type="submit" variant="contained" disabled={!noteCanSubmit || savingNote}>{savingNote ? 'Saving...' : 'Save note'}</Button></Grid>
              </Grid>
            </Paper>
          </Grid>
        </Grid>
      </Paper>

      {loading ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
          <CircularProgress size={28} />
        </Paper>
      ) : (
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <Paper variant="outlined" sx={{ borderRadius: 1 }}>
              <Box sx={{ px: 2, py: 1.5 }}><Typography fontWeight={600}>Latest vital signs</Typography></Box>
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Patient</TableCell>
                      <TableCell>Recorded</TableCell>
                      <TableCell>BP</TableCell>
                      <TableCell>HR</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {page?.vitalSigns.length ? page.vitalSigns.map((vital) => (
                      <TableRow key={vital.id} hover>
                        <TableCell>{vital.patientName}</TableCell>
                        <TableCell>{formatDisplayDate(vital.recordedAt)}</TableCell>
                        <TableCell>{vital.systolicBp ?? '—'} / {vital.diastolicBp ?? '—'}</TableCell>
                        <TableCell>{vital.heartRate ?? '—'}</TableCell>
                      </TableRow>
                    )) : (
                      <TableRow><TableCell colSpan={4} align="center">No vital signs recorded yet.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Grid>

          <Grid item xs={12} md={6}>
            <Paper variant="outlined" sx={{ borderRadius: 1 }}>
              <Box sx={{ px: 2, py: 1.5 }}><Typography fontWeight={600}>Recent notes</Typography></Box>
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Patient</TableCell>
                      <TableCell>Time</TableCell>
                      <TableCell>Note</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {page?.notes.length ? page.notes.map((note) => (
                      <TableRow key={note.id} hover>
                        <TableCell>{note.patientName}</TableCell>
                        <TableCell>{formatDisplayDate(note.createdAt)}</TableCell>
                        <TableCell>{note.note}</TableCell>
                      </TableRow>
                    )) : (
                      <TableRow><TableCell colSpan={3} align="center">No nursing notes yet.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Grid>
        </Grid>
      )}
    </>
  );
}

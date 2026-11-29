import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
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
import { FlaskConical, Search } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { laboratoryService } from '../services/laboratoryService';
import type { CreateLabOrderRequest, LabOrderItem, LaboratoryLookup, LaboratoryPage, RecordLabResultRequest } from '../types/laboratory';
import { formatSafeDate } from '../utils/formatters';

const PAGE_SIZE = 10;

const emptyForm: CreateLabOrderRequest = {
  patientId: '',
  doctorId: '',
  consultationId: '',
  labTestId: '',
  priority: 'Routine',
  clinicalNotes: '',
};

function formatDisplayDate(value: string | null | undefined) {
  return formatSafeDate(value);
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function LaboratoryPage() {
  const { notify } = useToast();
  const { user } = useAuth();
  const canManage = Boolean(user?.permissions?.includes('laboratory.manage'));
  const canOrder = Boolean(user?.permissions?.includes('laboratory.order'));
  const [resultTarget, setResultTarget] = useState<LabOrderItem | null>(null);
  const [resultForm, setResultForm] = useState<RecordLabResultRequest>({ resultValue: '', unit: '', isAbnormal: false, remarks: '' });
  const [savingResult, setSavingResult] = useState(false);
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [page, setPage] = useState<LaboratoryPage | null>(null);
  const [lookup, setLookup] = useState<LaboratoryLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<CreateLabOrderRequest>(emptyForm);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      Promise.all([
        laboratoryService.getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal),
        laboratoryService.getLookup(controller.signal),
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
  }, [search, pageNumber]);

  const updateField = (field: keyof CreateLabOrderRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const canSubmit = useMemo(() => Boolean(form.patientId && form.doctorId && form.labTestId), [form]);

  const handleRecordResult = async () => {
    if (!resultTarget || !resultForm.resultValue.trim()) {
      notify('Enter the result value.', 'error');
      return;
    }
    setSavingResult(true);
    try {
      await laboratoryService.recordResult(resultTarget.id, resultForm);
      setResultTarget(null);
      setPage(await laboratoryService.getPage(search, pageNumber + 1, PAGE_SIZE));
      notify('Result recorded. The patient and ordering doctor were notified.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSavingResult(false);
    }
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      notify('Please select a patient, doctor, and test.', 'error');
      return;
    }

    setSaving(true);
    try {
      await laboratoryService.create(form);
      setDialogOpen(false);
      setForm(emptyForm);
      setSearch('');
      setPageNumber(0);
      const refreshedPage = await laboratoryService.getPage('', 1, PAGE_SIZE);
      setPage(refreshedPage);
      notify('Lab order created successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Laboratory"
        subtitle="Diagnostic testing and specimen tracking"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Laboratory' }]}
        actions={canOrder ? (
          <Button variant="contained" startIcon={<FlaskConical size={18} />} onClick={() => setDialogOpen(true)}>
            New lab order
          </Button>
        ) : undefined}
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Lab orders</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search patient, doctor or test"
            inputProps={{ 'aria-label': 'Search lab orders' }}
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
            <Table aria-label="Laboratory order list">
              <TableHead>
                <TableRow>
                  <TableCell>Order</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Doctor</TableCell>
                  <TableCell>Test</TableCell>
                  <TableCell>Priority</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Result</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ height: 220 }}>
                      <CircularProgress size={28} />
                    </TableCell>
                  </TableRow>
                ) : page?.items.length ? (
                  page.items.map((order) => (
                    <TableRow key={order.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{order.orderNumber}</Typography>
                        <Typography variant="caption" color="text.secondary">{formatDisplayDate(order.orderedAt)}</Typography>
                      </TableCell>
                      <TableCell>{order.patientName}</TableCell>
                      <TableCell>{order.doctorName}</TableCell>
                      <TableCell>{order.testName}</TableCell>
                      <TableCell>{order.priority}</TableCell>
                      <TableCell>{order.status}</TableCell>
                      {canManage && (
                        <TableCell align="right">
                          {order.status !== 'Completed' && order.status !== 'Cancelled' ? (
                            <Button size="small" onClick={() => { setResultTarget(order); setResultForm({ resultValue: '', unit: '', isAbnormal: false, remarks: '' }); }}>Record result</Button>
                          ) : null}
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ height: 220 }}>
                      <Typography color="text.secondary">
                        {search ? 'No lab orders match this search.' : 'No lab orders yet.'}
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
          count={page?.totalCount ?? 0}
          page={pageNumber}
          onPageChange={(_, nextPage) => setPageNumber(nextPage)}
          rowsPerPage={PAGE_SIZE}
          rowsPerPageOptions={[PAGE_SIZE]}
        />
      </Paper>

      <Dialog open={Boolean(resultTarget)} onClose={() => !savingResult && setResultTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>Record result {resultTarget?.orderNumber}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" sx={{ mb: 2 }}>{resultTarget?.testName} for {resultTarget?.patientName}. The patient and the ordering doctor will be notified.</Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={8}>
              <TextField label="Result value" value={resultForm.resultValue} onChange={(event) => setResultForm((c) => ({ ...c, resultValue: event.target.value }))} required fullWidth inputProps={{ maxLength: 500 }} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Unit" value={resultForm.unit} onChange={(event) => setResultForm((c) => ({ ...c, unit: event.target.value }))} fullWidth inputProps={{ maxLength: 50 }} />
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel control={<Checkbox checked={resultForm.isAbnormal} onChange={(event) => setResultForm((c) => ({ ...c, isAbnormal: event.target.checked }))} />} label="Result is outside the normal range" />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Remarks (optional)" value={resultForm.remarks} onChange={(event) => setResultForm((c) => ({ ...c, remarks: event.target.value }))} fullWidth multiline minRows={2} inputProps={{ maxLength: 1000 }} />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setResultTarget(null)} disabled={savingResult}>Cancel</Button>
          <Button variant="contained" onClick={() => void handleRecordResult()} disabled={savingResult}>{savingResult ? 'Saving…' : 'Save result'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Create lab order</DialogTitle>
        <Box component="form" onSubmit={handleCreate}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <TextField
                  select
                  fullWidth
                  label="Patient"
                  value={form.patientId}
                  onChange={(event) => updateField('patientId', event.target.value)}
                  required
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
                  label="Doctor"
                  value={form.doctorId}
                  onChange={(event) => updateField('doctorId', event.target.value)}
                  required
                >
                  {lookup?.doctors.length ? lookup.doctors.map((doctor) => (
                    <MenuItem key={doctor.id} value={doctor.id}>{doctor.fullName} · {doctor.specialization}</MenuItem>
                  )) : <MenuItem value="" disabled>No doctors available</MenuItem>}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  select
                  fullWidth
                  label="Test"
                  value={form.labTestId}
                  onChange={(event) => updateField('labTestId', event.target.value)}
                  required
                >
                  {lookup?.tests.length ? lookup.tests.map((test) => (
                    <MenuItem key={test.id} value={test.id}>{test.name} · {test.code}</MenuItem>
                  )) : <MenuItem value="" disabled>No tests available</MenuItem>}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  select
                  fullWidth
                  label="Priority"
                  value={form.priority}
                  onChange={(event) => updateField('priority', event.target.value)}
                >
                  <MenuItem value="Routine">Routine</MenuItem>
                  <MenuItem value="Urgent">Urgent</MenuItem>
                  <MenuItem value="Stat">Stat</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Clinical notes"
                  multiline
                  minRows={3}
                  value={form.clinicalNotes}
                  onChange={(event) => updateField('clinicalNotes', event.target.value)}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!canSubmit || saving} startIcon={<FlaskConical size={18} />}>
              {saving ? 'Saving...' : 'Save lab order'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}

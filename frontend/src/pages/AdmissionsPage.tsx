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
import { BedDouble, Search } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { admissionService } from '../services/admissionService';
import { setupService } from '../services/setupService';
import { DISCHARGE_TYPES, type DischargeType } from '../types/setup';
import type { AdmissionItem, AdmissionLookup, AdmissionPage, CreateAdmissionRequest } from '../types/admissions';
import { formatSafeDate } from '../utils/formatters';

const PAGE_SIZE = 10;

const emptyForm: CreateAdmissionRequest = {
  patientId: '',
  doctorId: '',
  departmentId: '',
  bedId: '',
  admittedAt: new Date().toISOString(),
  reason: '',
};

function formatDisplayDate(value: string | null | undefined) {
  return formatSafeDate(value);
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function AdmissionsPage() {
  const { notify } = useToast();
  const { user } = useAuth();
  const canManage = Boolean(user?.permissions?.includes('inpatient.manage'));
  const [refreshKey, setRefreshKey] = useState(0);
  const [dischargeTarget, setDischargeTarget] = useState<AdmissionItem | null>(null);
  const [dischargeForm, setDischargeForm] = useState<{ type: DischargeType; summary: string; conditionAtDischarge: string; followUpInstructions: string }>(
    { type: 'Recovered', summary: '', conditionAtDischarge: '', followUpInstructions: '' },
  );
  const [discharging, setDischarging] = useState(false);
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [page, setPage] = useState<AdmissionPage | null>(null);
  const [lookup, setLookup] = useState<AdmissionLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<CreateAdmissionRequest>(emptyForm);
  const items = page?.items ?? [];
  const patients = lookup?.patients ?? [];
  const doctors = lookup?.doctors ?? [];
  const departments = lookup?.departments ?? [];
  const beds = lookup?.beds ?? [];

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      Promise.all([
        admissionService.getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal),
        admissionService.getLookup(controller.signal),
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
  }, [search, pageNumber, refreshKey]);

  const canSubmit = useMemo(() => Boolean(form.patientId && form.doctorId && form.departmentId && form.bedId), [form]);

  const updateField = (field: keyof CreateAdmissionRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const openDischarge = (admission: AdmissionItem) => {
    setDischargeTarget(admission);
    setDischargeForm({ type: 'Recovered', summary: '', conditionAtDischarge: '', followUpInstructions: '' });
  };

  const handleDischarge = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dischargeTarget) return;
    setDischarging(true);
    try {
      const result = await setupService.dischargeAdmission(dischargeTarget.id, {
        type: dischargeForm.type,
        summary: dischargeForm.summary.trim(),
        conditionAtDischarge: dischargeForm.conditionAtDischarge.trim() || undefined,
        followUpInstructions: dischargeForm.followUpInstructions.trim() || undefined,
      });
      setDischargeTarget(null);
      setRefreshKey((key) => key + 1);
      notify(
        `${result.patientName} discharged after ${result.daysStayed} day(s). Room charges: ${result.roomCharges.toFixed(2)} — create the invoice in Billing. The bed is free again.`,
        'success',
      );
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setDischarging(false);
    }
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      notify('Please select a patient, doctor, department, and bed.', 'error');
      return;
    }

    setSaving(true);
    try {
      await admissionService.create(form);
      setDialogOpen(false);
      setForm(emptyForm);
      setSearch('');
      setPageNumber(0);
      const refreshedPage = await admissionService.getPage('', 1, PAGE_SIZE);
      setPage(refreshedPage);
      notify('Admission created successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Admissions"
        subtitle="Inpatient admissions and bed assignments"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Admissions' }]}
        actions={
          canManage ? (
            <Button variant="contained" startIcon={<BedDouble size={18} />} onClick={() => setDialogOpen(true)}>
              New admission
            </Button>
          ) : undefined
        }
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Admission list</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search patient or admission"
            inputProps={{ 'aria-label': 'Search admissions' }}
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
            <Table aria-label="Admission list">
              <TableHead>
                <TableRow>
                  <TableCell>Admission</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Doctor</TableCell>
                  <TableCell>Ward / Bed</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Admitted</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ height: 220 }}>
                      <CircularProgress size={28} />
                    </TableCell>
                  </TableRow>
                ) : items.length ? (
                  items.map((admission) => (
                    <TableRow key={admission.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{admission.admissionNumber}</Typography>
                        <Typography variant="caption" color="text.secondary">{admission.departmentName}</Typography>
                      </TableCell>
                      <TableCell>{admission.patientName}</TableCell>
                      <TableCell>{admission.doctorName}</TableCell>
                      <TableCell>
                        <Typography variant="body2">{admission.wardName}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {admission.roomNumber} · {admission.bedNumber}
                        </Typography>
                      </TableCell>
                      <TableCell>{admission.status}</TableCell>
                      <TableCell>{formatDisplayDate(admission.admittedAt)}</TableCell>
                      {canManage && (
                        <TableCell align="right">
                          {admission.status !== 'Discharged' && (
                            <Button size="small" onClick={() => openDischarge(admission)}>Discharge</Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ height: 220 }}>
                      <Typography color="text.secondary">
                        {search ? 'No admissions match this search.' : 'No admissions recorded yet.'}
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>New admission</DialogTitle>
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
                  {patients.length ? patients.map((patient) => (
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
                  {doctors.length ? doctors.map((doctor) => (
                    <MenuItem key={doctor.id} value={doctor.id}>{doctor.fullName} · {doctor.specialization}</MenuItem>
                  )) : <MenuItem value="" disabled>No doctors available</MenuItem>}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  select
                  fullWidth
                  label="Department"
                  value={form.departmentId}
                  onChange={(event) => updateField('departmentId', event.target.value)}
                  required
                >
                  {departments.length ? departments.map((department) => (
                    <MenuItem key={department.id} value={department.id}>{department.name} ({department.code})</MenuItem>
                  )) : <MenuItem value="" disabled>No departments available</MenuItem>}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  select
                  fullWidth
                  label="Available bed"
                  value={form.bedId}
                  onChange={(event) => updateField('bedId', event.target.value)}
                  required
                >
                  {beds.length ? beds.map((bed) => (
                    <MenuItem key={bed.id} value={bed.id}>{bed.wardName} · {bed.roomNumber} · {bed.bedNumber}</MenuItem>
                  )) : <MenuItem value="" disabled>No beds available — add beds under Wards &amp; Beds</MenuItem>}
                </TextField>
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Reason for admission"
                  multiline
                  minRows={3}
                  value={form.reason}
                  onChange={(event) => updateField('reason', event.target.value)}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!canSubmit || saving} startIcon={<BedDouble size={18} />}>
              {saving ? 'Saving...' : 'Create admission'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={Boolean(dischargeTarget)} onClose={() => !discharging && setDischargeTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>Discharge {dischargeTarget?.patientName}</DialogTitle>
        <Box component="form" onSubmit={handleDischarge}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <Typography variant="body2" color="text.secondary">
                  {dischargeTarget?.admissionNumber} · {dischargeTarget?.wardName} / {dischargeTarget?.bedNumber}. The bed becomes available again.
                </Typography>
              </Grid>
              <Grid item xs={12}>
                <TextField select fullWidth label="Discharge type" value={dischargeForm.type}
                  onChange={(event) => setDischargeForm((current) => ({ ...current, type: event.target.value as DischargeType }))}>
                  {DISCHARGE_TYPES.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth required multiline minRows={3} label="Discharge summary" value={dischargeForm.summary}
                  onChange={(event) => setDischargeForm((current) => ({ ...current, summary: event.target.value }))} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth label="Condition at discharge" value={dischargeForm.conditionAtDischarge}
                  onChange={(event) => setDischargeForm((current) => ({ ...current, conditionAtDischarge: event.target.value }))} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth multiline minRows={2} label="Follow-up instructions" value={dischargeForm.followUpInstructions}
                  onChange={(event) => setDischargeForm((current) => ({ ...current, followUpInstructions: event.target.value }))} />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDischargeTarget(null)} disabled={discharging}>Cancel</Button>
            <Button type="submit" variant="contained" color="primary" disabled={discharging || !dischargeForm.summary.trim()}>
              {discharging ? 'Discharging...' : 'Discharge patient'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}

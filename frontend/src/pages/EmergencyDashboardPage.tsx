import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Grid, MenuItem,
  Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { ClipboardCheck, Siren, UserCog } from 'lucide-react';
import { Link as RouterLink, useLocation, useParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { emergencyService } from '../services/emergencyService';
import { formatDateOnly, formatDateTime } from '../utils/formatters';
import { emergencyTypeLabel, identificationLabel, type EmergencyDashboard, type EmergencyLookup } from '../types/emergency';
import type { PatientGender } from '../types/patients';

const GENDERS: PatientGender[] = ['Unknown', 'Male', 'Female', 'Other'];

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body2" fontWeight={500}>{children || '—'}</Typography>
    </Box>
  );
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 1 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
        <Typography variant="subtitle1" fontWeight={600}>{title}</Typography>
        {action}
      </Stack>
      {children}
    </Paper>
  );
}

export function EmergencyDashboardPage() {
  const { patientId = '' } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const { notify } = useToast();
  const can = (code: string) => Boolean(user?.permissions?.includes(code));
  const canManage = can('emergency.manage');

  const [data, setData] = useState<EmergencyDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [warnings, setWarnings] = useState<string[]>(
    ((location.state as { warnings?: string[] } | null)?.warnings) ?? [],
  );

  const [assignOpen, setAssignOpen] = useState(false);
  const [lookup, setLookup] = useState<EmergencyLookup | null>(null);
  const [assignForm, setAssignForm] = useState({ doctorId: '', bedId: '' });

  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeForm, setCompleteForm] = useState({
    firstName: '', lastName: '', dateOfBirth: '', gender: 'Unknown' as PatientGender, phone: '', address: '', city: '', state: '',
    emergencyContactName: '', emergencyContactPhone: '',
  });

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setData(await emergencyService.getDashboard(patientId, signal));
      setError('');
    } catch (requestError) {
      if (!signal?.aborted) setError(getErrorMessage(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const openAssign = async () => {
    setAssignForm({ doctorId: '', bedId: '' });
    setAssignOpen(true);
    try {
      setLookup(await emergencyService.getLookup());
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    }
  };

  const submitAssign = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await emergencyService.assignCare(patientId, { doctorId: assignForm.doctorId || null, bedId: assignForm.bedId || null });
      setAssignOpen(false);
      setWarnings([]);
      notify('Assignment saved.', 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openComplete = () => {
    if (!data) return;
    const known = data.identificationStatus !== 'Unidentified' || data.patientName !== 'Unknown Patient';
    const [first = '', ...rest] = data.patientName.split(' ');
    setCompleteForm({
      firstName: known && first !== 'Unknown' ? first : '',
      lastName: known && first !== 'Unknown' ? rest.join(' ') : '',
      dateOfBirth: data.dateOfBirth ?? '',
      gender: data.gender,
      phone: data.phone,
      address: data.address,
      city: '',
      state: '',
      emergencyContactName: data.emergencyContactName,
      emergencyContactPhone: data.emergencyContactPhone,
    });
    setCompleteOpen(true);
  };

  const submitComplete = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await emergencyService.completeDetails(patientId, {
        firstName: completeForm.firstName.trim(),
        lastName: completeForm.lastName.trim(),
        dateOfBirth: completeForm.dateOfBirth || null,
        gender: completeForm.gender,
        phone: completeForm.phone.trim() || undefined,
        address: completeForm.address.trim() || undefined,
        city: completeForm.city.trim() || undefined,
        state: completeForm.state.trim() || undefined,
        emergencyContactName: completeForm.emergencyContactName.trim() || undefined,
        emergencyContactPhone: completeForm.emergencyContactPhone.trim() || undefined,
      });
      setCompleteOpen(false);
      notify('Patient details completed. The emergency ID and all history were kept.', 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const setC = (field: keyof typeof completeForm, value: string) => setCompleteForm((current) => ({ ...current, [field]: value }));

  if (loading) return <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>;
  if (error || !data) {
    return (
      <>
        <PageHeader title="Emergency patient" breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Patients', to: ROUTES.patients }, { label: 'Emergency patient' }]} />
        <Alert severity="error">{error || 'Emergency patient was not found.'}</Alert>
      </>
    );
  }

  const admission = data.admission;
  const active = admission && ['Admitted', 'UnderTreatment'].includes(admission.status);

  return (
    <>
      <PageHeader
        title={`Emergency patient ${data.patientNumber}`}
        subtitle={`${data.patientName} - registered ${formatDateTime(data.registeredAt)}`}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Patients', to: ROUTES.patients }, { label: data.patientNumber }]}
        actions={canManage ? (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button variant="outlined" startIcon={<UserCog size={18} />} onClick={() => void openAssign()}>Assign doctor / bed</Button>
            <Button variant="contained" color="error" startIcon={<ClipboardCheck size={18} />} onClick={openComplete}>Complete Patient Details</Button>
          </Stack>
        ) : undefined}
      />

      {warnings.map((warning) => <Alert key={warning} severity="warning" sx={{ mb: 1.5 }}>{warning}</Alert>)}
      {data.restrictedSections.length > 0 && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          Your role cannot view: {data.restrictedSections.join(', ')}.
        </Alert>
      )}

      <Grid container spacing={2.5}>
        <Grid item xs={12} md={6}>
          <Section title="Patient">
            <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
              <Chip color="error" size="small" icon={<Siren size={14} />} label={data.patientNumber} />
              <Chip size="small" variant="outlined" label={identificationLabel(data.identificationStatus)} color={data.identificationStatus === 'Identified' ? 'success' : 'warning'} />
              <Chip size="small" variant="outlined" label={emergencyTypeLabel(data.emergencyType)} />
            </Stack>
            <Grid container spacing={2}>
              <Grid item xs={6}><Field label="Name">{data.patientName}</Field></Grid>
              <Grid item xs={6}><Field label="Gender">{data.gender === 'Unknown' ? 'Unknown' : data.gender}</Field></Grid>
              <Grid item xs={6}><Field label="Age">{data.approximateAge != null ? `About ${data.approximateAge}` : undefined}</Field></Grid>
              <Grid item xs={6}><Field label="Date of birth">{data.dateOfBirth ? formatDateOnly(data.dateOfBirth) : undefined}</Field></Grid>
              <Grid item xs={6}><Field label="Registered at">{formatDateTime(data.registeredAt)}</Field></Grid>
              <Grid item xs={6}><Field label="Registered by">{data.registeredBy ?? undefined}</Field></Grid>
              <Grid item xs={6}><Field label="Phone">{data.phone || undefined}</Field></Grid>
              <Grid item xs={6}><Field label="Emergency contact">{[data.emergencyContactName, data.emergencyContactPhone].filter(Boolean).join(' - ') || undefined}</Field></Grid>
              <Grid item xs={12}><Field label="Emergency notes">{data.emergencyNotes ?? undefined}</Field></Grid>
            </Grid>
          </Section>
        </Grid>

        <Grid item xs={12} md={6}>
          <Section title="Admission and care team">
            {admission ? (
              <Grid container spacing={2}>
                <Grid item xs={6}><Field label="Admission">{admission.admissionNumber}</Field></Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">Status</Typography>
                  <Box><Chip size="small" label={admission.status} color={active ? 'primary' : 'default'} /></Box>
                </Grid>
                <Grid item xs={6}><Field label="Admitted">{formatDateTime(admission.admittedAt)}</Field></Grid>
                <Grid item xs={6}><Field label="Assigned doctor">{admission.doctorName ?? undefined}</Field></Grid>
                <Grid item xs={12}>
                  <Field label="Bed">
                    {admission.bedNumber ? `${admission.wardName} / Room ${admission.roomNumber} / ${admission.bedNumber}` : undefined}
                  </Field>
                </Grid>
                <Grid item xs={12}><Field label="Reason">{admission.reason}</Field></Grid>
                {active && (!admission.doctorName || !admission.bedNumber) && (
                  <Grid item xs={12}>
                    <Alert severity="warning">
                      {!admission.doctorName && 'No doctor assigned yet. '}
                      {!admission.bedNumber && 'No bed assigned yet.'}
                    </Alert>
                  </Grid>
                )}
              </Grid>
            ) : (
              <Typography color="text.secondary">No admission recorded.</Typography>
            )}
            <Divider sx={{ my: 2 }} />
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {can('prescriptions.read') && <Button size="small" component={RouterLink} to={ROUTES.prescriptions}>Prescriptions</Button>}
              {can('laboratory.read') && <Button size="small" component={RouterLink} to={ROUTES.laboratory}>Laboratory</Button>}
              {can('nursing.read') && <Button size="small" component={RouterLink} to={ROUTES.nursing}>Nursing</Button>}
              {can('inpatient.read') && <Button size="small" component={RouterLink} to={ROUTES.admissions}>Admissions</Button>}
            </Stack>
          </Section>
        </Grid>

        {data.prescriptions && (
          <Grid item xs={12} md={6}>
            <Section title={`Prescriptions (${data.prescriptions.length})`}>
              {data.prescriptions.length === 0 ? <Typography color="text.secondary">No prescriptions yet.</Typography> : (
                <TableContainer>
                  <Table size="small" aria-label="Prescriptions">
                    <TableHead><TableRow><TableCell>Number</TableCell><TableCell>Medicines</TableCell><TableCell>Doctor</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
                    <TableBody>
                      {data.prescriptions.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell>{item.prescriptionNumber}<br /><Typography variant="caption" color="text.secondary">{formatDateTime(item.prescribedAt)}</Typography></TableCell>
                          <TableCell>{item.medicines.join(', ') || '—'}</TableCell>
                          <TableCell>{item.doctorName}</TableCell>
                          <TableCell>{item.status}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Section>
          </Grid>
        )}

        {data.labOrders && (
          <Grid item xs={12} md={6}>
            <Section title={`Laboratory orders (${data.labOrders.length})`}>
              {data.labOrders.length === 0 ? <Typography color="text.secondary">No lab orders yet.</Typography> : (
                <TableContainer>
                  <Table size="small" aria-label="Laboratory orders">
                    <TableHead><TableRow><TableCell>Order</TableCell><TableCell>Test</TableCell><TableCell>Priority</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
                    <TableBody>
                      {data.labOrders.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell>{item.orderNumber}<br /><Typography variant="caption" color="text.secondary">{formatDateTime(item.orderedAt)}</Typography></TableCell>
                          <TableCell>{item.testName}</TableCell>
                          <TableCell>{item.priority}</TableCell>
                          <TableCell>{item.status}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Section>
          </Grid>
        )}

        <Grid item xs={12}>
          <Section title="Treatment history">
            {data.timeline && data.timeline.length > 0 ? (
              <Stack divider={<Divider flexItem />} spacing={1.25}>
                {data.timeline.map((item, index) => (
                  <Stack key={`${item.at}-${index}`} direction="row" spacing={2} alignItems="flex-start">
                    <Typography variant="caption" color="text.secondary" sx={{ minWidth: 170 }}>{formatDateTime(item.at)}</Typography>
                    <Chip size="small" variant="outlined" label={item.type} sx={{ minWidth: 110 }} />
                    <Box>
                      <Typography variant="body2" fontWeight={500}>{item.title}</Typography>
                      {item.detail && <Typography variant="caption" color="text.secondary">{item.detail}</Typography>}
                    </Box>
                  </Stack>
                ))}
              </Stack>
            ) : <Typography color="text.secondary">No history yet.</Typography>}
          </Section>
        </Grid>
      </Grid>

      <Dialog open={assignOpen} onClose={() => !saving && setAssignOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Assign doctor / bed</DialogTitle>
        <Box component="form" onSubmit={submitAssign}>
          <DialogContent dividers>
            <Stack spacing={2}>
              <TextField select fullWidth label="Doctor" value={assignForm.doctorId} onChange={(e) => setAssignForm({ ...assignForm, doctorId: e.target.value })}>
                <MenuItem value="">No change</MenuItem>
                {lookup?.doctors.map((doctor) => <MenuItem key={doctor.id} value={doctor.id}>{doctor.name} - {doctor.specialization}</MenuItem>)}
              </TextField>
              <TextField
                select fullWidth label="Available bed" value={assignForm.bedId} onChange={(e) => setAssignForm({ ...assignForm, bedId: e.target.value })}
                helperText={lookup && lookup.beds.length === 0 ? 'No beds are available right now.' : 'Choosing a new bed transfers the patient and frees the old bed.'}
              >
                <MenuItem value="">No change</MenuItem>
                {lookup?.beds.map((bed) => <MenuItem key={bed.id} value={bed.id}>{bed.label}{bed.wardType === 'Emergency' ? ' (Emergency ward)' : ''}</MenuItem>)}
              </TextField>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setAssignOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || (!assignForm.doctorId && !assignForm.bedId)}>{saving ? 'Saving...' : 'Save'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={completeOpen} onClose={() => !saving && setCompleteOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Complete patient details - {data.patientNumber}</DialogTitle>
        <Box component="form" onSubmit={submitComplete}>
          <DialogContent dividers>
            <Alert severity="info" sx={{ mb: 2 }}>
              The emergency ID {data.patientNumber} and all admission, prescription, laboratory and nursing history stay on this record.
            </Alert>
            <Grid container spacing={2}>
              <Grid item xs={12} md={4}><TextField fullWidth required label="First name" value={completeForm.firstName} onChange={(e) => setC('firstName', e.target.value)} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth required label="Last name" value={completeForm.lastName} onChange={(e) => setC('lastName', e.target.value)} /></Grid>
              <Grid item xs={6} md={2}>
                <TextField select fullWidth label="Gender" value={completeForm.gender} onChange={(e) => setC('gender', e.target.value)}>
                  {GENDERS.map((gender) => <MenuItem key={gender} value={gender}>{gender}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={6} md={2}>
                <TextField fullWidth type="date" label="Date of birth" InputLabelProps={{ shrink: true }} value={completeForm.dateOfBirth} onChange={(e) => setC('dateOfBirth', e.target.value)} />
              </Grid>
              <Grid item xs={12} md={4}><TextField fullWidth label="Phone" value={completeForm.phone} onChange={(e) => setC('phone', e.target.value)} /></Grid>
              <Grid item xs={12} md={8}><TextField fullWidth label="Address" value={completeForm.address} onChange={(e) => setC('address', e.target.value)} /></Grid>
              <Grid item xs={6} md={4}><TextField fullWidth label="City" value={completeForm.city} onChange={(e) => setC('city', e.target.value)} /></Grid>
              <Grid item xs={6} md={4}><TextField fullWidth label="State" value={completeForm.state} onChange={(e) => setC('state', e.target.value)} /></Grid>
              <Grid item xs={12} md={4} />
              <Grid item xs={12} md={6}><TextField fullWidth label="Emergency contact name" value={completeForm.emergencyContactName} onChange={(e) => setC('emergencyContactName', e.target.value)} /></Grid>
              <Grid item xs={12} md={6}><TextField fullWidth label="Emergency contact phone" value={completeForm.emergencyContactPhone} onChange={(e) => setC('emergencyContactPhone', e.target.value)} /></Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setCompleteOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" color="error" disabled={saving || !completeForm.firstName.trim() || !completeForm.lastName.trim()}>
              {saving ? 'Saving...' : 'Save and mark as identified'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}

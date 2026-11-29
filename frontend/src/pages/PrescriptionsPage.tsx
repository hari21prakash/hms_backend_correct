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
import { Pill, Search } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { prescriptionService } from '../services/prescriptionService';
import type { CreatePrescriptionRequest, PrescriptionLookup, PrescriptionPage } from '../types/prescriptions';
import { formatSafeDate } from '../utils/formatters';

const PAGE_SIZE = 10;

const emptyForm: CreatePrescriptionRequest = {
  patientId: '',
  doctorId: '',
  consultationId: null,
  instructions: '',
  items: [
    {
      medicineId: '',
      dosage: '500 mg',
      frequency: 'Once daily',
      route: 'Oral',
      durationDays: 7,
      quantity: 1,
      instructions: '',
    },
  ],
};

function formatDisplayDate(value: string | null | undefined) {
  return formatSafeDate(value);
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function PrescriptionsPage() {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [prescriptionPage, setPrescriptionPage] = useState<PrescriptionPage | null>(null);
  const [lookup, setLookup] = useState<PrescriptionLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<CreatePrescriptionRequest>(emptyForm);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      Promise.all([
        prescriptionService.getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal),
        prescriptionService.getLookup(controller.signal),
      ])
        .then(([page, options]) => {
          setPrescriptionPage(page);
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

  const canSubmit = useMemo(() => Boolean(form.patientId && form.doctorId && form.items.length), [form]);

  const updateField = (field: keyof CreatePrescriptionRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const updateItemField = (index: number, field: keyof CreatePrescriptionRequest['items'][number], value: string | number) => {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item),
    }));
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      notify('Please select a patient, doctor, and at least one medicine.', 'error');
      return;
    }

    setSaving(true);
    try {
      await prescriptionService.create(form);
      setDialogOpen(false);
      setForm(emptyForm);
      setSearch('');
      setPageNumber(0);
      const refreshedPage = await prescriptionService.getPage('', 1, PAGE_SIZE);
      setPrescriptionPage(refreshedPage);
      notify('Prescription created successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Prescriptions"
        subtitle="Medication orders and pharmacy coordination"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Prescriptions' }]}
        actions={
          <Button variant="contained" startIcon={<Pill size={18} />} onClick={() => setDialogOpen(true)}>
            New prescription
          </Button>
        }
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Prescription list</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search patient, doctor or prescription"
            inputProps={{ 'aria-label': 'Search prescriptions' }}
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
            <Table aria-label="Prescription list">
              <TableHead>
                <TableRow>
                  <TableCell>Prescription</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Doctor</TableCell>
                  <TableCell>Prescribed</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ height: 220 }}>
                      <CircularProgress size={28} />
                    </TableCell>
                  </TableRow>
                ) : prescriptionPage?.items.length ? (
                  prescriptionPage.items.map((prescription) => (
                    <TableRow key={prescription.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{prescription.prescriptionNumber}</Typography>
                        <Typography variant="caption" color="text.secondary">{prescription.itemCount} medications</Typography>
                      </TableCell>
                      <TableCell>{prescription.patientName}</TableCell>
                      <TableCell>{prescription.doctorName}</TableCell>
                      <TableCell>{formatDisplayDate(prescription.prescribedAt)}</TableCell>
                      <TableCell>{prescription.status}</TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ height: 220 }}>
                      <Typography color="text.secondary">
                        {search ? 'No prescriptions match this search.' : 'No prescriptions recorded yet.'}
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
          count={prescriptionPage?.totalCount ?? 0}
          page={pageNumber}
          onPageChange={(_, nextPage) => setPageNumber(nextPage)}
          rowsPerPage={PAGE_SIZE}
          rowsPerPageOptions={[PAGE_SIZE]}
        />
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="lg">
        <DialogTitle>Create prescription</DialogTitle>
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
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Prescription instructions"
                  value={form.instructions}
                  onChange={(event) => updateField('instructions', event.target.value)}
                />
              </Grid>

              {form.items.map((item, index) => (
                <Grid container item xs={12} spacing={2} key={index} sx={{ px: 2, pt: 1 }}>
                  <Grid item xs={12} md={3}>
                    <TextField
                      select
                      fullWidth
                      label="Medicine"
                      value={item.medicineId}
                      onChange={(event) => updateItemField(index, 'medicineId', event.target.value)}
                    >
                      {lookup?.medicines.length ? lookup.medicines.map((medicine) => (
                        <MenuItem key={medicine.id} value={medicine.id} disabled={medicine.quantityOnHand <= 0}>
                          {medicine.name} {medicine.strength} ({medicine.quantityOnHand > 0 ? `${medicine.quantityOnHand} in stock` : 'out of stock'})
                        </MenuItem>
                      )) : <MenuItem value="" disabled>No medicines yet — a pharmacist can add them under Pharmacy → Medicines</MenuItem>}
                    </TextField>
                  </Grid>
                  <Grid item xs={12} md={2}>
                    <TextField fullWidth label="Dosage" value={item.dosage} onChange={(event) => updateItemField(index, 'dosage', event.target.value)} />
                  </Grid>
                  <Grid item xs={12} md={2}>
                    <TextField fullWidth label="Frequency" value={item.frequency} onChange={(event) => updateItemField(index, 'frequency', event.target.value)} />
                  </Grid>
                  <Grid item xs={12} md={1}>
                    <TextField fullWidth label="Qty" type="number" value={item.quantity} onChange={(event) => updateItemField(index, 'quantity', Number(event.target.value) || 0)} />
                  </Grid>
                  <Grid item xs={12} md={2}>
                    <TextField fullWidth label="Duration (days)" type="number" value={item.durationDays} onChange={(event) => updateItemField(index, 'durationDays', Number(event.target.value) || 0)} />
                  </Grid>
                  <Grid item xs={12} md={2}>
                    <TextField fullWidth label="Route" value={item.route} onChange={(event) => updateItemField(index, 'route', event.target.value)} />
                  </Grid>
                </Grid>
              ))}

              <Grid item xs={12}>
                <Button
                  variant="outlined"
                  onClick={() => setForm((current) => ({
                    ...current,
                    items: [...current.items, {
                      medicineId: '',
                      dosage: '500 mg',
                      frequency: 'Once daily',
                      route: 'Oral',
                      durationDays: 7,
                      quantity: 1,
                      instructions: '',
                    }],
                  }))}
                >
                  Add medicine
                </Button>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!canSubmit || saving} startIcon={<Pill size={18} />}>
              {saving ? 'Saving...' : 'Save prescription'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}

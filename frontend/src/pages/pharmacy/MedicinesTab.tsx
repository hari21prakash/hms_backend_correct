import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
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
  Tooltip,
  Typography,
} from '@mui/material';
import { Ban, CheckCircle, Eye, Pencil, Plus, Search } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../hooks/useToast';
import { pharmacyService } from '../../services/pharmacyService';
import type { MedicineDetail, MedicineForm, MedicineListItem, MedicineRequest, MedicineStatus, Paged } from '../../types/pharmacy';
import { MEDICINE_FORMS, MEDICINE_STATUSES } from '../../types/pharmacy';
import { formatDateOnly } from '../../utils/formatters';
import { batchStatusColor, batchStatusLabel, getErrorMessage, medicineStatusColor, PAGE_SIZE } from './shared';

interface Props {
  canManage: boolean;
}

const emptyForm: MedicineRequest = {
  name: '',
  genericName: '',
  category: '',
  manufacturer: '',
  strength: '',
  form: 'Tablet',
  reorderLevel: 0,
};

export function MedicinesTab({ canManage }: Props) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState<MedicineStatus | ''>('');
  const [stock, setStock] = useState<'' | 'low' | 'out' | 'expired'>('');
  const [pageNumber, setPageNumber] = useState(0);
  const [data, setData] = useState<Paged<MedicineListItem> | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MedicineListItem | null>(null);
  const [form, setForm] = useState<MedicineRequest>(emptyForm);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState<MedicineDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [statusTarget, setStatusTarget] = useState<{ medicine: MedicineListItem; status: MedicineStatus } | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    pharmacyService
      .getMedicines({ search: debouncedSearch, status, stock, page: pageNumber + 1, pageSize: PAGE_SIZE }, controller.signal)
      .then((result) => {
        setData(result);
        setError('');
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debouncedSearch, status, stock, pageNumber, reloadKey]);

  useEffect(() => {
    pharmacyService.getLookup().then((lookup) => setCategories(lookup.categories)).catch(() => undefined);
  }, [reloadKey]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setSubmitted(false);
    setFormOpen(true);
  };

  const openEdit = (medicine: MedicineListItem) => {
    setEditing(medicine);
    setForm({
      name: medicine.name,
      genericName: medicine.genericName ?? '',
      category: medicine.category,
      manufacturer: medicine.manufacturer ?? '',
      strength: medicine.strength,
      form: medicine.form as MedicineForm,
      reorderLevel: medicine.reorderLevel,
    });
    setSubmitted(false);
    setFormOpen(true);
  };

  const openDetail = async (medicine: MedicineListItem) => {
    setDetail(null);
    setDetailLoading(true);
    try {
      setDetail(await pharmacyService.getMedicine(medicine.id));
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const nameError = !form.name.trim();
  const categoryError = !form.category.trim();
  const strengthError = !form.strength.trim();
  const reorderError = !Number.isInteger(form.reorderLevel) || form.reorderLevel < 0;
  const formInvalid = nameError || categoryError || strengthError || reorderError;

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (formInvalid) return;
    setSaving(true);
    try {
      if (editing) {
        await pharmacyService.updateMedicine(editing.id, form);
        notify('Medicine updated.', 'success');
      } else {
        await pharmacyService.createMedicine(form);
        notify('Medicine added. It is now available in the Prescription medicine list.', 'success');
      }
      setFormOpen(false);
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmStatus = async () => {
    if (!statusTarget) return;
    setStatusBusy(true);
    try {
      await pharmacyService.setMedicineStatus(statusTarget.medicine.id, statusTarget.status);
      notify(`${statusTarget.medicine.name} marked ${statusTarget.status}.`, 'success');
      setStatusTarget(null);
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 2, alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search name, generic name, manufacturer…"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPageNumber(0); }}
          sx={{ minWidth: 280 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
        />
        <TextField select size="small" label="Status" value={status} onChange={(event) => { setStatus(event.target.value as MedicineStatus | ''); setPageNumber(0); }} sx={{ minWidth: 140 }}>
          <MenuItem value="">All</MenuItem>
          {MEDICINE_STATUSES.map((item) => <MenuItem key={item} value={item}>{item}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Stock" value={stock} onChange={(event) => { setStock(event.target.value as typeof stock); setPageNumber(0); }} sx={{ minWidth: 160 }}>
          <MenuItem value="">All</MenuItem>
          <MenuItem value="low">Low stock</MenuItem>
          <MenuItem value="out">Out of stock</MenuItem>
          <MenuItem value="expired">Has expired stock</MenuItem>
        </TextField>
        <Box sx={{ flexGrow: 1 }} />
        {canManage && <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>Add medicine</Button>}
      </Box>

      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data ? <LoadingState label="Loading medicines…" /> : null}

      {!error && data && (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Medicine</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Form / strength</TableCell>
                  <TableCell align="right">Usable stock</TableCell>
                  <TableCell align="right">Reorder level</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((medicine) => (
                  <TableRow key={medicine.id} hover sx={{ opacity: loading ? 0.6 : 1 }}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{medicine.name}</Typography>
                      {medicine.genericName && <Typography variant="caption" color="text.secondary">{medicine.genericName}</Typography>}
                    </TableCell>
                    <TableCell>{medicine.category}</TableCell>
                    <TableCell>{medicine.form} · {medicine.strength}</TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight={600} color={medicine.usableStock === 0 ? 'error.main' : undefined}>{medicine.usableStock}</Typography>
                      {medicine.expiredStock > 0 && <Typography variant="caption" color="error.main">{medicine.expiredStock} expired</Typography>}
                      {medicine.isLowStock && medicine.usableStock > 0 && <Typography variant="caption" color="warning.main" display="block">Low stock</Typography>}
                    </TableCell>
                    <TableCell align="right">{medicine.reorderLevel}</TableCell>
                    <TableCell><Chip size="small" label={medicine.status} color={medicineStatusColor(medicine.status)} variant={medicine.status === 'Active' ? 'filled' : 'outlined'} /></TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="View details"><IconButton size="small" onClick={() => openDetail(medicine)}><Eye size={16} /></IconButton></Tooltip>
                      {canManage && (
                        <>
                          <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(medicine)}><Pencil size={16} /></IconButton></Tooltip>
                          {medicine.status === 'Active' ? (
                            <Tooltip title="Discontinue or deactivate">
                              <IconButton size="small" color="error" onClick={() => setStatusTarget({ medicine, status: 'Discontinued' })}><Ban size={16} /></IconButton>
                            </Tooltip>
                          ) : (
                            <Tooltip title="Reactivate">
                              <IconButton size="small" color="success" onClick={() => setStatusTarget({ medicine, status: 'Active' })}><CheckCircle size={16} /></IconButton>
                            </Tooltip>
                          )}
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {data.items.length === 0 && (
            <EmptyState
              title={search || status || stock ? 'No medicines match these filters' : 'No medicines yet'}
              description={search || status || stock ? 'Try clearing the search or filters.' : canManage ? 'Add your first medicine so it can be prescribed and stocked.' : 'A pharmacist or administrator needs to add medicines.'}
              action={canManage && !search && !status && !stock ? <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>Add medicine</Button> : undefined}
            />
          )}
          <TablePagination
            component="div"
            count={data.totalCount}
            page={pageNumber}
            onPageChange={(_event, next) => setPageNumber(next)}
            rowsPerPage={PAGE_SIZE}
            rowsPerPageOptions={[PAGE_SIZE]}
          />
        </Paper>
      )}

      {/* Add / edit */}
      <Dialog open={formOpen} onClose={saving ? undefined : () => setFormOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSave} noValidate>
          <DialogTitle>{editing ? 'Edit medicine' : 'Add medicine'}</DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ mt: 0 }}>
              <Grid item xs={12} sm={7}>
                <TextField fullWidth required label="Brand / name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} error={submitted && nameError} helperText={submitted && nameError ? 'Name is required.' : ' '} inputProps={{ maxLength: 150 }} />
              </Grid>
              <Grid item xs={12} sm={5}>
                <TextField fullWidth label="Generic name" value={form.genericName} onChange={(event) => setForm({ ...form, genericName: event.target.value })} inputProps={{ maxLength: 150 }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Autocomplete
                  freeSolo
                  options={categories}
                  inputValue={form.category}
                  onInputChange={(_event, value) => setForm((current) => ({ ...current, category: value }))}
                  renderInput={(params) => (
                    <TextField {...params} required label="Category" error={submitted && categoryError} helperText={submitted && categoryError ? 'Category is required.' : 'Pick an existing one or type a new one.'} inputProps={{ ...params.inputProps, maxLength: 100 }} />
                  )}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth label="Manufacturer" value={form.manufacturer} onChange={(event) => setForm({ ...form, manufacturer: event.target.value })} inputProps={{ maxLength: 150 }} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField select fullWidth required label="Form" value={form.form} onChange={(event) => setForm({ ...form, form: event.target.value as MedicineForm })}>
                  {MEDICINE_FORMS.map((item) => <MenuItem key={item} value={item}>{item}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth required label="Strength" placeholder="e.g. 500 mg" value={form.strength} onChange={(event) => setForm({ ...form, strength: event.target.value })} error={submitted && strengthError} helperText={submitted && strengthError ? 'Strength is required.' : ' '} inputProps={{ maxLength: 50 }} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth required type="number" label="Reorder level" value={form.reorderLevel} onChange={(event) => setForm({ ...form, reorderLevel: Number(event.target.value) })} error={submitted && reorderError} helperText={submitted && reorderError ? 'Whole number, 0 or more.' : 'Low-stock alert threshold'} inputProps={{ min: 0, step: 1 }} />
              </Grid>
            </Grid>
            {editing && <Typography variant="caption" color="text.secondary">Strength and form cannot be changed once a medicine has stock or prescriptions.</Typography>}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add medicine'}</Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Details */}
      <Dialog open={detailLoading || detail !== null} onClose={() => setDetail(null)} maxWidth="md" fullWidth>
        <DialogTitle>{detail ? `${detail.name} ${detail.strength}` : 'Medicine details'}</DialogTitle>
        <DialogContent>
          {detailLoading && <LoadingState label="Loading details…" />}
          {detail && (
            <Box>
              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Generic name</Typography><Typography>{detail.genericName ?? '—'}</Typography></Grid>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Category</Typography><Typography>{detail.category}</Typography></Grid>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Manufacturer</Typography><Typography>{detail.manufacturer ?? '—'}</Typography></Grid>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Form</Typography><Typography>{detail.form}</Typography></Grid>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Usable stock</Typography><Typography fontWeight={600}>{detail.usableStock}</Typography></Grid>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Expired stock (not usable)</Typography><Typography color={detail.expiredStock > 0 ? 'error.main' : undefined}>{detail.expiredStock}</Typography></Grid>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Reorder level</Typography><Typography>{detail.reorderLevel}</Typography></Grid>
                <Grid item xs={6} md={3}><Typography variant="caption" color="text.secondary">Status</Typography><Box><Chip size="small" label={detail.status} color={medicineStatusColor(detail.status)} /></Box></Grid>
              </Grid>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>Batches</Typography>
              {detail.batches.length === 0 ? (
                <EmptyState title="No batches received yet" description="Receive stock from the Stock & batches tab so this medicine can be dispensed." />
              ) : (
                <TableContainer component={Paper} variant="outlined">
                  <Table size="small">
                    <TableHead><TableRow><TableCell>Batch</TableCell><TableCell>Expiry</TableCell><TableCell align="right">On hand</TableCell><TableCell>Supplier</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
                    <TableBody>
                      {detail.batches.map((batch) => (
                        <TableRow key={batch.id}>
                          <TableCell>{batch.batchNumber}</TableCell>
                          <TableCell>{formatDateOnly(batch.expiryDate)}</TableCell>
                          <TableCell align="right">{batch.quantityOnHand}</TableCell>
                          <TableCell>{batch.supplierName ?? '—'}</TableCell>
                          <TableCell><Chip size="small" label={batchStatusLabel(batch.status)} color={batchStatusColor(batch.status)} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setDetail(null)}>Close</Button></DialogActions>
      </Dialog>

      <ConfirmDialog
        open={statusTarget !== null}
        title={statusTarget?.status === 'Active' ? 'Reactivate medicine?' : 'Discontinue medicine?'}
        message={
          statusTarget?.status === 'Active'
            ? `${statusTarget?.medicine.name} will appear in prescription lists again.`
            : `${statusTarget?.medicine.name} will no longer appear in the prescription list or be dispensed. Existing stock and history are kept, and you can reactivate it later.`
        }
        confirmLabel={statusTarget?.status === 'Active' ? 'Reactivate' : 'Discontinue'}
        destructive={statusTarget?.status !== 'Active'}
        busy={statusBusy}
        onConfirm={confirmStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </Box>
  );
}

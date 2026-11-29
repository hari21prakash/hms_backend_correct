import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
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
import { Ban, CheckCircle, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../hooks/useToast';
import { pharmacyService } from '../../services/pharmacyService';
import type { Paged, Supplier, SupplierRequest } from '../../types/pharmacy';
import { getErrorMessage, PAGE_SIZE } from './shared';

interface Props {
  canManage: boolean;
}

const emptyForm: SupplierRequest = { name: '', contactPerson: '', phone: '', email: '', address: '' };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type StatusFilter = '' | 'active' | 'inactive';

export function SuppliersTab({ canManage }: Props) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [pageNumber, setPageNumber] = useState(0);
  const [data, setData] = useState<Paged<Supplier> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState<SupplierRequest>(emptyForm);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const [statusTarget, setStatusTarget] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const isActive = statusFilter === '' ? undefined : statusFilter === 'active';
    pharmacyService
      .getSuppliers(debouncedSearch, isActive, pageNumber + 1, PAGE_SIZE, controller.signal)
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
  }, [debouncedSearch, statusFilter, pageNumber, reloadKey]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setSubmitted(false);
    setFormOpen(true);
  };

  const openEdit = (supplier: Supplier) => {
    setEditing(supplier);
    setForm({
      name: supplier.name,
      contactPerson: supplier.contactPerson ?? '',
      phone: supplier.phone ?? '',
      email: supplier.email ?? '',
      address: supplier.address ?? '',
    });
    setSubmitted(false);
    setFormOpen(true);
  };

  const nameError = !form.name.trim();
  const emailError = form.email.trim() !== '' && !EMAIL_PATTERN.test(form.email.trim());

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (nameError || emailError) return;
    setSaving(true);
    try {
      if (editing) {
        await pharmacyService.updateSupplier(editing.id, form);
        notify('Supplier updated.', 'success');
      } else {
        await pharmacyService.createSupplier(form);
        notify('Supplier added.', 'success');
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
    setBusy(true);
    try {
      await pharmacyService.setSupplierStatus(statusTarget.id, !statusTarget.isActive);
      notify(statusTarget.isActive ? 'Supplier deactivated.' : 'Supplier activated.', 'success');
      setStatusTarget(null);
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await pharmacyService.deleteSupplier(deleteTarget.id);
      notify('Supplier deleted.', 'success');
      setDeleteTarget(null);
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 2, alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search name, contact, phone, email…"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPageNumber(0); }}
          sx={{ minWidth: 280 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
        />
        <TextField select size="small" label="Status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as StatusFilter); setPageNumber(0); }} sx={{ minWidth: 140 }}>
          <MenuItem value="">All</MenuItem>
          <MenuItem value="active">Active</MenuItem>
          <MenuItem value="inactive">Inactive</MenuItem>
        </TextField>
        <Box sx={{ flexGrow: 1 }} />
        {canManage && <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>Add supplier</Button>}
      </Box>

      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data ? <LoadingState label="Loading suppliers…" /> : null}

      {!error && data && (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Supplier</TableCell>
                  <TableCell>Contact</TableCell>
                  <TableCell>Phone / email</TableCell>
                  <TableCell align="right">Batches supplied</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((supplier) => (
                  <TableRow key={supplier.id} hover sx={{ opacity: loading ? 0.6 : 1 }}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{supplier.name}</Typography>
                      {supplier.address && <Typography variant="caption" color="text.secondary">{supplier.address}</Typography>}
                    </TableCell>
                    <TableCell>{supplier.contactPerson ?? '—'}</TableCell>
                    <TableCell>{supplier.phone ?? '—'}{supplier.email ? ` · ${supplier.email}` : ''}</TableCell>
                    <TableCell align="right">{supplier.batchCount}</TableCell>
                    <TableCell><Chip size="small" label={supplier.isActive ? 'Active' : 'Inactive'} color={supplier.isActive ? 'success' : 'default'} variant={supplier.isActive ? 'filled' : 'outlined'} /></TableCell>
                    {canManage && (
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(supplier)}><Pencil size={16} /></IconButton></Tooltip>
                        <Tooltip title={supplier.isActive ? 'Deactivate' : 'Activate'}>
                          <IconButton size="small" color={supplier.isActive ? 'warning' : 'success'} onClick={() => setStatusTarget(supplier)}>
                            {supplier.isActive ? <Ban size={16} /> : <CheckCircle size={16} />}
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={supplier.batchCount > 0 ? 'Has supplied stock — deactivate instead' : 'Delete'}>
                          <span>
                            <IconButton size="small" color="error" disabled={supplier.batchCount > 0} onClick={() => setDeleteTarget(supplier)}><Trash2 size={16} /></IconButton>
                          </span>
                        </Tooltip>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {data.items.length === 0 && (
            <EmptyState
              title={search || statusFilter ? 'No suppliers match these filters' : 'No suppliers yet'}
              description={search || statusFilter ? 'Try clearing the search or filter.' : 'Suppliers are optional, but recording them makes stock traceable.'}
              action={canManage && !search && !statusFilter ? <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>Add supplier</Button> : undefined}
            />
          )}
          <TablePagination component="div" count={data.totalCount} page={pageNumber} onPageChange={(_event, next) => setPageNumber(next)} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[PAGE_SIZE]} />
        </Paper>
      )}

      <Dialog open={formOpen} onClose={saving ? undefined : () => setFormOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSave} noValidate>
          <DialogTitle>{editing ? 'Edit supplier' : 'Add supplier'}</DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ mt: 0 }}>
              <Grid item xs={12}>
                <TextField fullWidth required label="Supplier name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} error={submitted && nameError} helperText={submitted && nameError ? 'Name is required.' : ' '} inputProps={{ maxLength: 150 }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth label="Contact person" value={form.contactPerson} onChange={(event) => setForm({ ...form, contactPerson: event.target.value })} inputProps={{ maxLength: 100 }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth label="Phone" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} inputProps={{ maxLength: 30 }} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth label="Email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} error={submitted && emailError} helperText={submitted && emailError ? 'Enter a valid email address.' : ' '} inputProps={{ maxLength: 256 }} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth multiline minRows={2} label="Address" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} inputProps={{ maxLength: 500 }} />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add supplier'}</Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={statusTarget !== null}
        title={statusTarget?.isActive ? 'Deactivate supplier?' : 'Activate supplier?'}
        message={statusTarget?.isActive ? `${statusTarget?.name} will no longer be offered when receiving stock. Past batches keep their supplier.` : `${statusTarget?.name} will be offered when receiving stock again.`}
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        destructive={Boolean(statusTarget?.isActive)}
        busy={busy}
        onConfirm={confirmStatus}
        onCancel={() => setStatusTarget(null)}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete supplier?"
        message={`Delete ${deleteTarget?.name}? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Box>
  );
}

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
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
import { PackagePlus, Pencil, Plus, Scale, Search } from 'lucide-react';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../hooks/useToast';
import { pharmacyService } from '../../services/pharmacyService';
import type { AdjustStockRequest, Batch, Paged, PharmacyLookup, ReceiveStockRequest, UpdateBatchRequest } from '../../types/pharmacy';
import { formatDateOnly, formatMoney } from '../../utils/formatters';
import { batchStatusColor, batchStatusLabel, getErrorMessage, PAGE_SIZE, todayIso } from './shared';

interface Props {
  canManage: boolean;
  currency: string;
}

const emptyReceive = (): ReceiveStockRequest => ({
  medicineId: '',
  supplierId: null,
  batchNumber: '',
  expiryDate: '',
  receivedDate: todayIso(),
  purchasePrice: 0,
  sellingPrice: 0,
  quantity: 1,
  notes: '',
});

type AdjustMode = 'increase' | 'decrease' | 'writeoff';

export function BatchesTab({ canManage, currency }: Props) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [data, setData] = useState<Paged<Batch> | null>(null);
  const [lookup, setLookup] = useState<PharmacyLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receive, setReceive] = useState<ReceiveStockRequest>(emptyReceive());
  const [receiveSubmitted, setReceiveSubmitted] = useState(false);

  const [editing, setEditing] = useState<Batch | null>(null);
  const [edit, setEdit] = useState<UpdateBatchRequest>({ supplierId: null, batchNumber: '', expiryDate: '', purchasePrice: 0, sellingPrice: 0 });
  const [editSubmitted, setEditSubmitted] = useState(false);

  const [adjusting, setAdjusting] = useState<Batch | null>(null);
  const [mode, setMode] = useState<AdjustMode>('decrease');
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('');
  const [adjustSubmitted, setAdjustSubmitted] = useState(false);

  const [saving, setSaving] = useState(false);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    pharmacyService
      .getBatches({ search: debouncedSearch, status, page: pageNumber + 1, pageSize: PAGE_SIZE }, controller.signal)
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
  }, [debouncedSearch, status, pageNumber, reloadKey]);

  useEffect(() => {
    pharmacyService.getLookup().then(setLookup).catch(() => undefined);
  }, [reloadKey]);

  // ---- receive stock
  const today = todayIso();
  const receiveErrors = {
    medicine: !receive.medicineId,
    batch: !receive.batchNumber.trim(),
    expiry: !receive.expiryDate || receive.expiryDate < today,
    quantity: !Number.isInteger(receive.quantity) || receive.quantity < 1,
    prices: receive.purchasePrice < 0 || receive.sellingPrice < 0,
  };
  const receiveInvalid = Object.values(receiveErrors).some(Boolean);

  const handleReceive = async (event: FormEvent) => {
    event.preventDefault();
    setReceiveSubmitted(true);
    if (receiveInvalid) return;
    setSaving(true);
    try {
      const batch = await pharmacyService.receiveStock(receive);
      notify(`Received ${batch.quantityReceived} × ${batch.medicineName}. Stock is now available.`, 'success');
      setReceiveOpen(false);
      setReceive(emptyReceive());
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  // ---- edit batch details
  const openEdit = (batch: Batch) => {
    setEditing(batch);
    setEdit({
      supplierId: batch.supplierId,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      purchasePrice: batch.purchasePrice,
      sellingPrice: batch.sellingPrice,
    });
    setEditSubmitted(false);
  };

  const editInvalid = !edit.batchNumber.trim() || !edit.expiryDate || edit.purchasePrice < 0 || edit.sellingPrice < 0;

  const handleEdit = async (event: FormEvent) => {
    event.preventDefault();
    setEditSubmitted(true);
    if (!editing || editInvalid) return;
    setSaving(true);
    try {
      await pharmacyService.updateBatch(editing.id, edit);
      notify('Batch updated.', 'success');
      setEditing(null);
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  // ---- adjust / write off
  const openAdjust = (batch: Batch, initial: AdjustMode) => {
    setAdjusting(batch);
    setMode(initial);
    setQuantity(1);
    setReason('');
    setAdjustSubmitted(false);
  };

  const removesStock = mode !== 'increase';
  const quantityTooHigh = adjusting !== null && removesStock && quantity > adjusting.quantityOnHand;
  const adjustInvalid = !Number.isInteger(quantity) || quantity < 1 || quantityTooHigh || reason.trim().length < 3;

  const handleAdjust = async (event: FormEvent) => {
    event.preventDefault();
    setAdjustSubmitted(true);
    if (!adjusting || adjustInvalid) return;
    const request: AdjustStockRequest =
      mode === 'writeoff'
        ? { type: 'WriteOff', quantity, reason: reason.trim() }
        : { type: 'Adjustment', direction: mode === 'increase' ? 'Increase' : 'Decrease', quantity, reason: reason.trim() };
    setSaving(true);
    try {
      await pharmacyService.adjustStock(adjusting.id, request);
      notify(mode === 'writeoff' ? 'Stock written off.' : 'Stock adjusted.', 'success');
      setAdjusting(null);
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const supplierOptions = lookup?.suppliers ?? [];
  const medicineOptions = lookup?.medicines ?? [];
  const selectedMedicine = medicineOptions.find((medicine) => medicine.id === receive.medicineId) ?? null;

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 2, alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search medicine or batch number…"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPageNumber(0); }}
          sx={{ minWidth: 280 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
        />
        <TextField select size="small" label="Batch status" value={status} onChange={(event) => { setStatus(event.target.value); setPageNumber(0); }} sx={{ minWidth: 170 }}>
          <MenuItem value="">All</MenuItem>
          <MenuItem value="usable">Usable</MenuItem>
          <MenuItem value="expiring">Expiring soon (90 days)</MenuItem>
          <MenuItem value="expired">Expired (with stock)</MenuItem>
          <MenuItem value="depleted">Depleted</MenuItem>
        </TextField>
        <Box sx={{ flexGrow: 1 }} />
        {canManage && <Button variant="contained" startIcon={<PackagePlus size={18} />} onClick={() => { setReceive(emptyReceive()); setReceiveSubmitted(false); setReceiveOpen(true); }}>Receive stock</Button>}
      </Box>

      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data ? <LoadingState label="Loading stock…" /> : null}

      {!error && data && (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Medicine</TableCell>
                  <TableCell>Batch</TableCell>
                  <TableCell>Expiry</TableCell>
                  <TableCell align="right">On hand</TableCell>
                  <TableCell align="right">Purchase</TableCell>
                  <TableCell align="right">Selling</TableCell>
                  <TableCell>Supplier</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((batch) => (
                  <TableRow key={batch.id} hover sx={{ opacity: loading ? 0.6 : 1 }}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{batch.medicineName}</Typography>
                      <Typography variant="caption" color="text.secondary">{batch.form} · {batch.strength}</Typography>
                    </TableCell>
                    <TableCell>{batch.batchNumber}</TableCell>
                    <TableCell>{formatDateOnly(batch.expiryDate)}</TableCell>
                    <TableCell align="right">{batch.quantityOnHand} <Typography component="span" variant="caption" color="text.secondary">/ {batch.quantityReceived}</Typography></TableCell>
                    <TableCell align="right">{formatMoney(batch.purchasePrice, currency)}</TableCell>
                    <TableCell align="right">{formatMoney(batch.sellingPrice, currency)}</TableCell>
                    <TableCell>{batch.supplierName ?? '—'}</TableCell>
                    <TableCell><Chip size="small" label={batchStatusLabel(batch.status)} color={batchStatusColor(batch.status)} /></TableCell>
                    {canManage && (
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Tooltip title="Edit batch details"><IconButton size="small" onClick={() => openEdit(batch)}><Pencil size={16} /></IconButton></Tooltip>
                        <Tooltip title="Adjust or write off stock"><IconButton size="small" onClick={() => openAdjust(batch, batch.isExpired ? 'writeoff' : 'decrease')}><Scale size={16} /></IconButton></Tooltip>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {data.items.length === 0 && (
            <EmptyState
              title={search || status ? 'No batches match these filters' : 'No stock received yet'}
              description={search || status ? 'Try clearing the search or filter.' : canManage ? 'Receive stock for a medicine to make it available for prescriptions and dispensing.' : 'A pharmacist needs to receive stock.'}
              action={canManage && !search && !status ? <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => { setReceive(emptyReceive()); setReceiveSubmitted(false); setReceiveOpen(true); }}>Receive stock</Button> : undefined}
            />
          )}
          <TablePagination component="div" count={data.totalCount} page={pageNumber} onPageChange={(_event, next) => setPageNumber(next)} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[PAGE_SIZE]} />
        </Paper>
      )}

      {/* Receive stock */}
      <Dialog open={receiveOpen} onClose={saving ? undefined : () => setReceiveOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleReceive} noValidate>
          <DialogTitle>Receive stock</DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ mt: 0 }}>
              <Grid item xs={12}>
                <Autocomplete
                  options={medicineOptions}
                  value={selectedMedicine}
                  onChange={(_event, value) => setReceive({ ...receive, medicineId: value?.id ?? '' })}
                  getOptionLabel={(option) => `${option.name} · ${option.form} · ${option.strength}`}
                  isOptionEqualToValue={(option, value) => option.id === value.id}
                  noOptionsText="No active medicines. Add one on the Medicines tab first."
                  renderInput={(params) => <TextField {...params} required label="Medicine" error={receiveSubmitted && receiveErrors.medicine} helperText={receiveSubmitted && receiveErrors.medicine ? 'Select a medicine.' : ' '} />}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth required label="Batch number" value={receive.batchNumber} onChange={(event) => setReceive({ ...receive, batchNumber: event.target.value })} error={receiveSubmitted && receiveErrors.batch} helperText={receiveSubmitted && receiveErrors.batch ? 'Batch number is required.' : ' '} inputProps={{ maxLength: 50 }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField select fullWidth label="Supplier (optional)" value={receive.supplierId ?? ''} onChange={(event) => setReceive({ ...receive, supplierId: event.target.value || null })}>
                  <MenuItem value="">None</MenuItem>
                  {supplierOptions.map((supplier) => <MenuItem key={supplier.id} value={supplier.id}>{supplier.name}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth required type="date" label="Expiry date" InputLabelProps={{ shrink: true }} value={receive.expiryDate} onChange={(event) => setReceive({ ...receive, expiryDate: event.target.value })} inputProps={{ min: today }} error={receiveSubmitted && receiveErrors.expiry} helperText={receiveSubmitted && receiveErrors.expiry ? 'Enter a future expiry date. Expired stock cannot be received.' : ' '} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth type="date" label="Received date" InputLabelProps={{ shrink: true }} value={receive.receivedDate} onChange={(event) => setReceive({ ...receive, receivedDate: event.target.value })} inputProps={{ max: today }} helperText=" " />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth required type="number" label="Quantity" value={receive.quantity} onChange={(event) => setReceive({ ...receive, quantity: Number(event.target.value) })} error={receiveSubmitted && receiveErrors.quantity} helperText={receiveSubmitted && receiveErrors.quantity ? 'Whole number, 1 or more.' : ' '} inputProps={{ min: 1, step: 1 }} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth type="number" label="Purchase price" value={receive.purchasePrice} onChange={(event) => setReceive({ ...receive, purchasePrice: Number(event.target.value) })} error={receiveSubmitted && receiveErrors.prices} helperText="Per unit" inputProps={{ min: 0, step: '0.01' }} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth type="number" label="Selling price" value={receive.sellingPrice} onChange={(event) => setReceive({ ...receive, sellingPrice: Number(event.target.value) })} error={receiveSubmitted && receiveErrors.prices} helperText={receive.sellingPrice < receive.purchasePrice ? 'Below purchase price' : 'Per unit'} inputProps={{ min: 0, step: '0.01' }} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth label="Notes (optional)" value={receive.notes} onChange={(event) => setReceive({ ...receive, notes: event.target.value })} inputProps={{ maxLength: 400 }} />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setReceiveOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : 'Receive stock'}</Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Edit batch details */}
      <Dialog open={editing !== null} onClose={saving ? undefined : () => setEditing(null)} maxWidth="sm" fullWidth>
        <form onSubmit={handleEdit} noValidate>
          <DialogTitle>Edit batch — {editing?.medicineName}</DialogTitle>
          <DialogContent>
            <Alert severity="info" sx={{ mb: 2 }}>Quantity is not edited here. Use Adjust / write off so the stock ledger stays complete.</Alert>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth required label="Batch number" value={edit.batchNumber} onChange={(event) => setEdit({ ...edit, batchNumber: event.target.value })} error={editSubmitted && !edit.batchNumber.trim()} helperText={editSubmitted && !edit.batchNumber.trim() ? 'Required.' : ' '} inputProps={{ maxLength: 50 }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth required type="date" label="Expiry date" InputLabelProps={{ shrink: true }} value={edit.expiryDate} onChange={(event) => setEdit({ ...edit, expiryDate: event.target.value })} error={editSubmitted && !edit.expiryDate} helperText=" " />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth type="number" label="Purchase price" value={edit.purchasePrice} onChange={(event) => setEdit({ ...edit, purchasePrice: Number(event.target.value) })} inputProps={{ min: 0, step: '0.01' }} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth type="number" label="Selling price" value={edit.sellingPrice} onChange={(event) => setEdit({ ...edit, sellingPrice: Number(event.target.value) })} inputProps={{ min: 0, step: '0.01' }} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField select fullWidth label="Supplier" value={edit.supplierId ?? ''} onChange={(event) => setEdit({ ...edit, supplierId: event.target.value || null })}>
                  <MenuItem value="">None</MenuItem>
                  {supplierOptions.map((supplier) => <MenuItem key={supplier.id} value={supplier.id}>{supplier.name}</MenuItem>)}
                  {editing?.supplierId && !supplierOptions.some((supplier) => supplier.id === editing.supplierId) && (
                    <MenuItem value={editing.supplierId}>{editing.supplierName} (inactive)</MenuItem>
                  )}
                </TextField>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Adjust / write off */}
      <Dialog open={adjusting !== null} onClose={saving ? undefined : () => setAdjusting(null)} maxWidth="xs" fullWidth>
        <form onSubmit={handleAdjust} noValidate>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogContent>
            {adjusting && (
              <Typography variant="body2" sx={{ mb: 2 }}>
                {adjusting.medicineName} · batch {adjusting.batchNumber} · <strong>{adjusting.quantityOnHand}</strong> on hand
              </Typography>
            )}
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <TextField select fullWidth label="Action" value={mode} onChange={(event) => setMode(event.target.value as AdjustMode)}>
                  <MenuItem value="decrease">Adjust down (count correction)</MenuItem>
                  <MenuItem value="increase" disabled={adjusting?.isExpired}>Adjust up (count correction)</MenuItem>
                  <MenuItem value="writeoff">Write off (damaged, expired, lost)</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth required type="number" label="Quantity" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} error={adjustSubmitted && (quantity < 1 || !Number.isInteger(quantity) || quantityTooHigh)} helperText={quantityTooHigh ? `Only ${adjusting?.quantityOnHand} on hand — stock cannot go negative.` : adjustSubmitted && quantity < 1 ? 'Whole number, 1 or more.' : ' '} inputProps={{ min: 1, step: 1 }} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth required multiline minRows={2} label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} error={adjustSubmitted && reason.trim().length < 3} helperText={adjustSubmitted && reason.trim().length < 3 ? 'A reason of at least 3 characters is required.' : 'Recorded in the stock ledger with your name.'} inputProps={{ maxLength: 500 }} />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setAdjusting(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" color={mode === 'writeoff' ? 'error' : 'primary'} disabled={saving}>{saving ? 'Saving…' : mode === 'writeoff' ? 'Write off' : 'Apply adjustment'}</Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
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
import { Search } from 'lucide-react';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../hooks/useToast';
import { pharmacyService } from '../../services/pharmacyService';
import { prescriptionService } from '../../services/prescriptionService';
import type { PrescriptionPage } from '../../types/prescriptions';
import type { DispenseItem, DispenseRequest, DispenseWorksheet } from '../../types/pharmacy';
import { formatDateOnly, formatDateTime, formatMoney } from '../../utils/formatters';
import { getErrorMessage, type ChipColor, PAGE_SIZE } from './shared';

interface Props {
  canDispense: boolean;
  currency: string;
}

const STATUS_COLOR: Record<string, ChipColor> = {
  Active: 'info',
  PartiallyDispensed: 'warning',
  Dispensed: 'success',
  Cancelled: 'default',
};

const statusLabel = (status: string) => (status === 'PartiallyDispensed' ? 'Partially dispensed' : status);

type Allocation = Record<string, Record<string, number>>; // itemId -> batchId -> qty

/** Earliest-expiry-first suggestion. Batches arrive sorted by expiry from the API. */
function suggestAllocation(items: DispenseItem[]): Allocation {
  const result: Allocation = {};
  for (const item of items) {
    result[item.itemId] = {};
    if (item.medicineStatus !== 'Active') continue;
    let need = item.remaining;
    for (const batch of item.batches) {
      if (need <= 0) break;
      const take = Math.min(need, batch.quantityOnHand);
      if (take > 0) {
        result[item.itemId][batch.batchId] = take;
        need -= take;
      }
    }
  }
  return result;
}

export function DispensingTab({ canDispense, currency }: Props) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [pageNumber, setPageNumber] = useState(0);
  const [data, setData] = useState<PrescriptionPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const [worksheet, setWorksheet] = useState<DispenseWorksheet | null>(null);
  const [worksheetLoading, setWorksheetLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [allocation, setAllocation] = useState<Allocation>({});
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    prescriptionService
      .getPage(debouncedSearch, pageNumber + 1, PAGE_SIZE, controller.signal)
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
  }, [debouncedSearch, pageNumber, reloadKey]);

  const openWorksheet = async (prescriptionId: string) => {
    setOpen(true);
    setWorksheet(null);
    setNotes('');
    setWorksheetLoading(true);
    try {
      const result = await pharmacyService.getDispenseWorksheet(prescriptionId);
      setWorksheet(result);
      setAllocation(suggestAllocation(result.items));
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
      setOpen(false);
    } finally {
      setWorksheetLoading(false);
    }
  };

  const setQuantity = (itemId: string, batchId: string, value: number) => {
    setAllocation((current) => ({
      ...current,
      [itemId]: { ...current[itemId], [batchId]: Number.isFinite(value) && value > 0 ? Math.floor(value) : 0 },
    }));
  };

  const canEdit = canDispense && worksheet !== null && (worksheet.status === 'Active' || worksheet.status === 'PartiallyDispensed');

  /** Per-item validation message (null when fine). */
  const itemProblems = useMemo(() => {
    const problems: Record<string, string | null> = {};
    if (!worksheet) return problems;
    for (const item of worksheet.items) {
      const rows = allocation[item.itemId] ?? {};
      const total = Object.values(rows).reduce((sum, qty) => sum + qty, 0);
      let problem: string | null = null;
      if (total > item.remaining) problem = `Only ${item.remaining} remaining to dispense.`;
      for (const batch of item.batches) {
        if ((rows[batch.batchId] ?? 0) > batch.quantityOnHand) problem = `Batch ${batch.batchNumber} has only ${batch.quantityOnHand} available.`;
      }
      problems[item.itemId] = problem;
    }
    return problems;
  }, [worksheet, allocation]);

  const totalToDispense = worksheet
    ? worksheet.items.reduce((sum, item) => sum + Object.values(allocation[item.itemId] ?? {}).reduce((inner, qty) => inner + qty, 0), 0)
    : 0;
  const hasProblem = Object.values(itemProblems).some(Boolean);

  const handleDispense = async () => {
    if (!worksheet || totalToDispense <= 0 || hasProblem) return;
    const request: DispenseRequest = {
      prescriptionId: worksheet.prescriptionId,
      notes: notes.trim(),
      items: worksheet.items
        .map((item) => ({
          prescriptionItemId: item.itemId,
          allocations: Object.entries(allocation[item.itemId] ?? {})
            .filter(([, quantity]) => quantity > 0)
            .map(([batchId, quantity]) => ({ batchId, quantity })),
        }))
        .filter((item) => item.allocations.length > 0),
    };
    setSaving(true);
    try {
      const updated = await pharmacyService.dispense(request);
      setWorksheet(updated);
      setAllocation(suggestAllocation(updated.items));
      notify(updated.status === 'Dispensed' ? 'Prescription fully dispensed.' : 'Medicines dispensed. The prescription is partially dispensed.', 'success');
      reload();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
      // Stock may have changed under us: refresh the worksheet so the numbers on screen are true.
      try {
        const refreshed = await pharmacyService.getDispenseWorksheet(worksheet.prescriptionId);
        setWorksheet(refreshed);
        setAllocation(suggestAllocation(refreshed.items));
      } catch {
        /* keep the current view */
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 2 }}>
        <TextField
          size="small"
          placeholder="Search prescription number or patient…"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPageNumber(0); }}
          sx={{ minWidth: 300 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
        />
      </Box>

      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data ? <LoadingState label="Loading prescriptions…" /> : null}

      {!error && data && (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Prescription</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Doctor</TableCell>
                  <TableCell>Prescribed</TableCell>
                  <TableCell align="right">Items</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((row) => {
                  const dispensable = row.status === 'Active' || row.status === 'PartiallyDispensed';
                  return (
                    <TableRow key={row.id} hover sx={{ opacity: loading ? 0.6 : 1 }}>
                      <TableCell>{row.prescriptionNumber}</TableCell>
                      <TableCell>{row.patientName}</TableCell>
                      <TableCell>{row.doctorName}</TableCell>
                      <TableCell>{formatDateTime(row.prescribedAt)}</TableCell>
                      <TableCell align="right">{row.itemCount}</TableCell>
                      <TableCell><Chip size="small" label={statusLabel(row.status)} color={STATUS_COLOR[row.status] ?? 'default'} /></TableCell>
                      <TableCell align="right">
                        <Button size="small" variant={dispensable && canDispense ? 'contained' : 'outlined'} onClick={() => openWorksheet(row.id)} disabled={!canDispense}>
                          {dispensable ? 'Dispense' : 'View'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
          {data.items.length === 0 && <EmptyState title={search ? 'No prescriptions match this search' : 'No prescriptions yet'} description="Prescriptions created by doctors appear here for dispensing." />}
          <TablePagination component="div" count={data.totalCount} page={pageNumber} onPageChange={(_event, next) => setPageNumber(next)} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[PAGE_SIZE]} />
        </Paper>
      )}

      <Dialog open={open} onClose={saving ? undefined : () => setOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{worksheet ? `Dispense ${worksheet.prescriptionNumber}` : 'Dispense prescription'}</DialogTitle>
        <DialogContent>
          {worksheetLoading && <LoadingState label="Loading prescription…" />}
          {worksheet && (
            <Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3, mb: 2 }}>
                <Box><Typography variant="caption" color="text.secondary">Patient</Typography><Typography>{worksheet.patientName}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Doctor</Typography><Typography>{worksheet.doctorName}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Status</Typography><Box><Chip size="small" label={statusLabel(worksheet.status)} color={STATUS_COLOR[worksheet.status] ?? 'default'} /></Box></Box>
              </Box>
              {worksheet.instructions && <Alert severity="info" sx={{ mb: 2 }}>{worksheet.instructions}</Alert>}
              {!canEdit && <Alert severity="info" sx={{ mb: 2 }}>{worksheet.status === 'Cancelled' ? 'This prescription is cancelled.' : worksheet.status === 'Dispensed' ? 'This prescription has been fully dispensed.' : 'You do not have permission to dispense.'}</Alert>}

              {worksheet.items.map((item) => {
                const rows = allocation[item.itemId] ?? {};
                const subtotal = Object.values(rows).reduce((sum, qty) => sum + qty, 0);
                const done = item.remaining === 0;
                const inactive = item.medicineStatus !== 'Active';
                return (
                  <Paper key={item.itemId} variant="outlined" sx={{ p: 2, mb: 2 }}>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 1, mb: 1 }}>
                      <Box>
                        <Typography variant="subtitle2">{item.medicineName} · {item.form} · {item.strength}</Typography>
                        <Typography variant="caption" color="text.secondary">{item.dosage} · {item.frequency}</Typography>
                      </Box>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography variant="body2">Prescribed {item.quantity} · dispensed {item.quantityDispensed} · <strong>remaining {item.remaining}</strong></Typography>
                        <Typography variant="caption" color={item.usableStock < item.remaining ? 'error.main' : 'text.secondary'}>Usable stock {item.usableStock}</Typography>
                      </Box>
                    </Box>

                    {done && <Typography variant="body2" color="success.main">Fully dispensed.</Typography>}
                    {inactive && !done && <Alert severity="warning">This medicine is {item.medicineStatus.toLowerCase()} and cannot be dispensed. Reactivate it on the Medicines tab first.</Alert>}
                    {!done && !inactive && item.batches.length === 0 && <Alert severity="warning">No usable (non-expired) stock. Receive stock on the Stock &amp; batches tab.</Alert>}
                    {!done && !inactive && item.batches.length > 0 && (
                      <>
                        <Table size="small">
                          <TableHead>
                            <TableRow><TableCell>Batch</TableCell><TableCell>Expiry</TableCell><TableCell align="right">Available</TableCell><TableCell align="right">Price</TableCell><TableCell align="right" sx={{ width: 120 }}>Dispense</TableCell></TableRow>
                          </TableHead>
                          <TableBody>
                            {item.batches.map((batch) => (
                              <TableRow key={batch.batchId}>
                                <TableCell>{batch.batchNumber}</TableCell>
                                <TableCell>{formatDateOnly(batch.expiryDate)}</TableCell>
                                <TableCell align="right">{batch.quantityOnHand}</TableCell>
                                <TableCell align="right">{formatMoney(batch.sellingPrice, currency)}</TableCell>
                                <TableCell align="right">
                                  <TextField size="small" type="number" disabled={!canEdit || saving} value={rows[batch.batchId] ?? 0} onChange={(event) => setQuantity(item.itemId, batch.batchId, Number(event.target.value))} inputProps={{ min: 0, max: batch.quantityOnHand, step: 1, 'aria-label': `Quantity from batch ${batch.batchNumber}` }} sx={{ width: 90 }} />
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                        <Typography variant="caption" color={itemProblems[item.itemId] ? 'error.main' : 'text.secondary'} sx={{ display: 'block', mt: 0.5 }}>
                          {itemProblems[item.itemId] ?? `Dispensing ${subtotal} of ${item.remaining} remaining. Earliest expiry is suggested first.`}
                        </Typography>
                      </>
                    )}
                  </Paper>
                );
              })}

              {canEdit && <TextField fullWidth label="Notes (optional)" value={notes} onChange={(event) => setNotes(event.target.value)} inputProps={{ maxLength: 400 }} />}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={saving}>Close</Button>
          {canEdit && (
            <Button variant="contained" onClick={handleDispense} disabled={saving || totalToDispense <= 0 || hasProblem}>
              {saving ? 'Dispensing…' : `Dispense ${totalToDispense} unit${totalToDispense === 1 ? '' : 's'}`}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  );
}

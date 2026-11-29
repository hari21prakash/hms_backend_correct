import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Chip,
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
import { Search } from 'lucide-react';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { pharmacyService } from '../../services/pharmacyService';
import type { Paged, PharmacyTransaction, PharmacyTransactionType } from '../../types/pharmacy';
import { formatDateTime } from '../../utils/formatters';
import { getErrorMessage, type ChipColor, PAGE_SIZE } from './shared';

const TYPE_LABEL: Record<PharmacyTransactionType, string> = {
  Purchase: 'Received',
  Dispense: 'Dispensed',
  Adjustment: 'Adjustment',
  WriteOff: 'Write-off',
};

const TYPE_COLOR: Record<PharmacyTransactionType, ChipColor> = {
  Purchase: 'success',
  Dispense: 'info',
  Adjustment: 'warning',
  WriteOff: 'error',
};

export function LedgerTab() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [type, setType] = useState<PharmacyTransactionType | ''>('');
  const [pageNumber, setPageNumber] = useState(0);
  const [data, setData] = useState<Paged<PharmacyTransaction> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    pharmacyService
      .getTransactions({ search: debouncedSearch, type, page: pageNumber + 1, pageSize: PAGE_SIZE }, controller.signal)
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
  }, [debouncedSearch, type, pageNumber, reloadKey]);

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 2 }}>
        <TextField
          size="small"
          placeholder="Search medicine, batch or note…"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPageNumber(0); }}
          sx={{ minWidth: 280 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
        />
        <TextField select size="small" label="Type" value={type} onChange={(event) => { setType(event.target.value as PharmacyTransactionType | ''); setPageNumber(0); }} sx={{ minWidth: 160 }}>
          <MenuItem value="">All</MenuItem>
          {(Object.keys(TYPE_LABEL) as PharmacyTransactionType[]).map((key) => <MenuItem key={key} value={key}>{TYPE_LABEL[key]}</MenuItem>)}
        </TextField>
      </Box>

      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data ? <LoadingState label="Loading ledger…" /> : null}

      {!error && data && (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>When</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Medicine / batch</TableCell>
                  <TableCell align="right">Change</TableCell>
                  <TableCell>By</TableCell>
                  <TableCell>Prescription</TableCell>
                  <TableCell>Note</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((row) => (
                  <TableRow key={row.id} hover sx={{ opacity: loading ? 0.6 : 1 }}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.transactionDate)}</TableCell>
                    <TableCell><Chip size="small" label={TYPE_LABEL[row.type] ?? row.type} color={TYPE_COLOR[row.type] ?? 'default'} /></TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{row.medicineName}</Typography>
                      <Typography variant="caption" color="text.secondary">Batch {row.batchNumber}</Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight={600} color={row.quantityChange > 0 ? 'success.main' : 'error.main'}>
                        {row.quantityChange > 0 ? `+${row.quantityChange}` : row.quantityChange}
                      </Typography>
                    </TableCell>
                    <TableCell>{row.performedBy}</TableCell>
                    <TableCell>{row.prescriptionNumber ?? '—'}</TableCell>
                    <TableCell sx={{ maxWidth: 260 }}>{row.notes ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {data.items.length === 0 && (
            <EmptyState title={search || type ? 'No entries match these filters' : 'No stock movements yet'} description="Receiving, dispensing, adjusting and writing off stock all appear here." />
          )}
          <TablePagination component="div" count={data.totalCount} page={pageNumber} onPageChange={(_event, next) => setPageNumber(next)} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[PAGE_SIZE]} />
        </Paper>
      )}
    </Box>
  );
}

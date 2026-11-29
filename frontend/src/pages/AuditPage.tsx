import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  CircularProgress,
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
import { Activity } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ApiError } from '../services/apiClient';
import { notificationsService } from '../services/notificationsService';
import type { AuditLogPage } from '../types/notifications';
import { formatSafeDate } from '../utils/formatters';

const PAGE_SIZE = 10;

const formatDate = (value: string | null | undefined) => formatSafeDate(value, true);
const getErrorMessage = (error: unknown) => {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
};

export function AuditPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState<AuditLogPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    notificationsService.getAuditPage(1, PAGE_SIZE, search, '', controller.signal)
      .then((result) => {
        setPage(result);
        setError('');
      })
      .catch((requestError: unknown) => {
        setError(getErrorMessage(requestError));
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [search]);

  return (
    <>
      <PageHeader title="Audit log" subtitle="Who changed what and when" breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Audit log' }]} />

      <Paper variant="outlined" sx={{ p: 2, mb: 3, borderRadius: 1 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <Typography variant="subtitle1" fontWeight={600}><Activity size={18} style={{ marginRight: 8, verticalAlign: 'middle' }} />Recent activity</Typography>
          <TextField size="small" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search action, entity, or user" />
        </Box>
        {error ? <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert> : null}
      </Paper>

      {loading ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
          <CircularProgress size={28} />
        </Paper>
      ) : (
        <Paper variant="outlined" sx={{ borderRadius: 1 }}>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Timestamp</TableCell>
                  <TableCell>Action</TableCell>
                  <TableCell>Entity</TableCell>
                  <TableCell>User</TableCell>
                  <TableCell>Description</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {page?.logs.length ? page.logs.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell>{formatDate(item.timestamp)}</TableCell>
                    <TableCell>{item.action}</TableCell>
                    <TableCell>{item.entityName}</TableCell>
                    <TableCell>{item.userEmail || 'System'}</TableCell>
                    <TableCell>{item.description}</TableCell>
                  </TableRow>
                )) : (
                  <TableRow><TableCell colSpan={5} align="center">No audit entries found.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </>
  );
}

import type { ReactNode } from 'react';
import { Button, Card, Chip, Table, TableBody, TableCell, TableRow } from '@mui/material';
import { RefreshCw } from 'lucide-react';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { PageHeader } from '../components/PageHeader';
import { env } from '../constants/env';
import { ROUTES } from '../constants/routes';
import { useHealth } from '../hooks/useHealth';
import { useToast } from '../hooks/useToast';
import { formatDateTime } from '../utils/formatters';

export function SystemStatusPage() {
  const { data, loading, error, refresh } = useHealth();
  const { notify } = useToast();

  const handleRefresh = async () => {
    const ok = await refresh();
    if (ok) notify('Status refreshed.', 'success');
    else notify('Could not refresh the system status.', 'error');
  };

  const pending = data?.database.pendingMigrations;

  const rows: { label: string; value: ReactNode }[] = data
    ? [
        { label: 'Application', value: data.application },
        { label: 'Version', value: data.version },
        { label: 'Environment', value: data.environment },
        { label: 'Server time (UTC)', value: formatDateTime(data.timestampUtc) },
        { label: 'API URL (frontend config)', value: env.apiUrl },
        { label: 'Database provider', value: data.database.provider },
        {
          label: 'Database connection',
          value: (
            <Chip
              size="small"
              label={data.database.connected ? 'Connected' : 'Unreachable'}
              color={data.database.connected ? 'success' : 'error'}
            />
          ),
        },
        {
          label: 'Database latency',
          value: data.database.latencyMs !== null ? `${data.database.latencyMs} ms` : '—',
        },
        {
          label: 'Migrations',
          value:
            pending === null || pending === undefined ? (
              '—'
            ) : pending === 0 ? (
              <Chip size="small" color="success" label="Up to date" />
            ) : (
              <Chip size="small" color="warning" label={`${pending} pending`} />
            ),
        },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="System Status"
        subtitle="Live information from the backend health-check endpoint."
        breadcrumbs={[{ label: 'Home', to: ROUTES.dashboard }, { label: 'System Status' }]}
        actions={
          <Button
            variant="outlined"
            startIcon={<RefreshCw size={16} />}
            onClick={handleRefresh}
            disabled={loading}
          >
            Refresh
          </Button>
        }
      />

      {loading && <LoadingState label="Checking system status…" />}

      {!loading && error && (
        <ErrorState title="API unavailable" message={error.message} details={error.errors} onRetry={refresh} />
      )}

      {!loading && data && (
        <Card>
          <Table>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.label}>
                  <TableCell sx={{ fontWeight: 600, width: { xs: '45%', sm: '30%' } }}>{row.label}</TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>{row.value}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}

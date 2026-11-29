import { Alert, Button, Chip, Grid, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { Activity, Database, FolderKanban, ReceiptText, Server, Tag, Users } from 'lucide-react';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';
import { useHealth } from '../hooks/useHealth';
import { dashboardService } from '../services/dashboardService';
import { patientService } from '../services/patientService';
import { useAuth } from '../contexts/AuthContext';
import type { DashboardSummary } from '../types/dashboard';
import type { Patient } from '../types/patients';
import { useEffect, useState } from 'react';
import { formatMoney } from '../utils/formatters';

const money = { format: (value: number) => formatMoney(value) };

export function DashboardPage() {
  const { data, loading, error, refresh } = useHealth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [myRecord, setMyRecord] = useState<Patient | null>(null);
  const { user } = useAuth();
  const isPatient = user?.role === 'Patient';

  useEffect(() => {
    const controller = new AbortController();
    // Hospital-wide metrics are staff-only; patient accounts only ever load their own record.
    const request = isPatient
      ? patientService.getMine(controller.signal).then((result) => setMyRecord(result))
      : dashboardService.getSummary(controller.signal).then((result) => setSummary(result));
    request.catch((requestError) => {
      if (controller.signal.aborted) return;
      void requestError;
      setSummaryError(isPatient ? 'Your patient record could not be loaded.' : 'Operational metrics could not be loaded.');
    });

    return () => controller.abort();
  }, [isPatient]);

  return (
    <>
      <PageHeader
        title="Hospital overview"
        subtitle="Live health and operational metrics of the hospital management platform."
        breadcrumbs={[{ label: 'Home' }]}
      />

      {loading && <LoadingState label="Contacting the API…" />}

      {!loading && error && (
        <ErrorState title="API unavailable" message={error.message} details={error.errors} onRetry={refresh} />
      )}

      {!loading && data && (
        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6} md={4}>
            <StatCard
              label="API status"
              icon={<Server size={22} />}
              value={<Chip size="small" label={data.status} color={data.status === 'Healthy' ? 'success' : 'error'} />}
              caption={`Environment: ${data.environment}`}
            />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <StatCard
              label="Database"
              icon={<Database size={22} />}
              value={<Chip size="small" label={data.database.connected ? 'Connected' : 'Unreachable'} color={data.database.connected ? 'success' : 'error'} />}
              caption={data.database.latencyMs !== null ? `${data.database.latencyMs} ms` : undefined}
            />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <StatCard label="API version" icon={<Tag size={22} />} value={data.version} caption={data.application} />
          </Grid>
        </Grid>
      )}

      {summaryError ? <Alert severity="error" sx={{ mb: 3 }}>{summaryError}</Alert> : null}

      {myRecord && (
        <>
          {(!myRecord.dateOfBirth || !myRecord.address || !myRecord.emergencyContactName) && (
            <Alert
              severity="info"
              sx={{ mb: 3 }}
              action={<Button color="inherit" size="small" component={RouterLink} to={ROUTES.profile}>Complete profile</Button>}
            >
              Welcome, {myRecord.firstName}. Your profile is missing some details (date of birth, address or emergency contact).
            </Alert>
          )}
          <Grid container spacing={3} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={6} md={4}>
              <StatCard label="My patient number" icon={<Users size={22} />} value={myRecord.patientNumber} caption={`${myRecord.firstName} ${myRecord.lastName}`} />
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <StatCard label="Contact" icon={<Activity size={22} />} value={myRecord.phone || '—'} caption={myRecord.email ?? undefined} />
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <StatCard label="Date of birth" icon={<Tag size={22} />} value={myRecord.dateOfBirth ?? '—'} caption={myRecord.gender === 'Unknown' ? 'Gender not specified' : myRecord.gender} />
            </Grid>
          </Grid>
        </>
      )}

      {summary && (
        <>
          <Typography variant="h6" sx={{ mb: 2 }}>Operations summary</Typography>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Patients" icon={<Users size={22} />} value={summary.totalPatients.toString()} caption={`${summary.activePatients} active`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Appointments" icon={<Activity size={22} />} value={summary.totalAppointments.toString()} caption={`${summary.appointmentsToday} today`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Admissions" icon={<FolderKanban size={22} />} value={summary.totalAdmissions.toString()} caption={`${summary.activeAdmissions} active`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Invoices" icon={<ReceiptText size={22} />} value={summary.totalInvoices.toString()} caption={`${summary.pendingInvoices} pending`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Revenue" icon={<ReceiptText size={22} />} value={money.format(summary.totalRevenue)} caption="All invoices" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Lab orders" icon={<FolderKanban size={22} />} value={summary.totalLabOrders.toString()} caption={`${summary.openLabOrders} open`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Notifications" icon={<Activity size={22} />} value={summary.totalNotifications.toString()} caption={`${summary.unreadNotifications} unread`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Users" icon={<Users size={22} />} value={summary.totalUsers.toString()} caption="System accounts" />
            </Grid>
          </Grid>
        </>
      )}
    </>
  );
}

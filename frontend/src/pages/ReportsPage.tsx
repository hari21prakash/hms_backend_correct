import { Alert, Grid, Typography } from '@mui/material';
import { Activity, DollarSign, FileText, FlaskConical, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';
import { reportService } from '../services/reportService';
import type { ReportsSummary } from '../types/report';
import { formatSafeDate, formatMoney } from '../utils/formatters';

const money = { format: (value: number) => formatMoney(value) };

export function ReportsPage() {
  const [summary, setSummary] = useState<ReportsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    reportService
      .getSummary(controller.signal)
      .then((result) => {
        setSummary(result);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load report summary.');
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, []);

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Operational metrics and financial overview across the hospital."
        breadcrumbs={[{ label: 'Home' }, { label: 'Reports' }]}
      />

      {loading && <LoadingState label="Loading reports…" />}
      {!loading && error && <ErrorState title="Reports unavailable" message={error} onRetry={() => window.location.reload()} />}

      {summary && (
        <>
          <Alert severity="info" sx={{ mb: 3 }}>
            Generated {formatSafeDate(summary.generatedAtUtc, true)} UTC
          </Alert>

          <Grid container spacing={3}>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Total revenue" icon={<DollarSign size={22} />} value={money.format(summary.totalRevenue)} caption="All invoices" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Average invoice" icon={<FileText size={22} />} value={money.format(summary.averageInvoiceValue)} caption="Per invoice" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Paid invoices" icon={<DollarSign size={22} />} value={summary.paidInvoices.toString()} caption={`${summary.partiallyPaidInvoices} partially paid`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Pending invoices" icon={<FileText size={22} />} value={summary.pendingInvoices.toString()} caption="Awaiting settlement" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Patients" icon={<Users size={22} />} value={summary.totalPatients.toString()} caption={`${summary.activePatients} active`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Appointments" icon={<Activity size={22} />} value={summary.totalAppointments.toString()} caption={`${summary.appointmentsToday} today`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Admissions" icon={<FileText size={22} />} value={summary.totalAdmissions.toString()} caption="Current record" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Open lab orders" icon={<FlaskConical size={22} />} value={summary.openLabOrders.toString()} caption={`${summary.unreadNotifications} unread notifications`} />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Staff accounts" icon={<Users size={22} />} value={summary.totalUsers.toString()} caption="Authenticated users" />
            </Grid>
          </Grid>

          <Typography variant="h6" sx={{ mt: 4, mb: 2 }}>Reporting notes</Typography>
          <Alert severity="success" sx={{ maxWidth: 680 }}>
            Revenue and operational metrics are generated from live billing, patient, scheduling, lab, notification, and user data.
          </Alert>
        </>
      )}
    </>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Grid,
  InputAdornment,
  MenuItem,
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
import { ReceiptText, Search } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { billingService } from '../services/billingService';
import type { BillingLookup, BillingPage as BillingPageData, CreateInvoiceRequest, CreatePaymentRequest, InvoiceItemType, PaymentMethod } from '../types/billing';
import { formatSafeDate, formatMoney } from '../utils/formatters';

const PAGE_SIZE = 10;


const formatDate = (value: string | null | undefined) => formatSafeDate(value);

const getErrorMessage = (error: unknown) => {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
};

const emptyInvoiceForm = () => ({
  patientId: '',
  admissionId: '',
  appointmentId: '',
  notes: '',
  discountAmount: 0,
  taxAmount: 0,
  itemType: 'Consultation' as InvoiceItemType,
  description: 'Consultation fee',
  quantity: 1,
  unitPrice: 0,
});

const emptyPaymentForm = () => ({
  invoiceId: '',
  amount: 0,
  method: 'Cash' as PaymentMethod,
  transactionReference: '',
  notes: '',
});

export function BillingPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [page, setPage] = useState<BillingPageData | null>(null);
  const [lookup, setLookup] = useState<BillingLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState(emptyInvoiceForm());
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm());

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      Promise.all([
        billingService.getPage(search, pageNumber + 1, PAGE_SIZE, controller.signal),
        billingService.getLookup(controller.signal),
      ])
        .then(([result, options]) => {
          setPage(result);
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
  }, [search, pageNumber, user]);

  const invoiceCanSubmit = useMemo(() => Boolean(invoiceForm.patientId && invoiceForm.description.trim()), [invoiceForm]);
  const paymentCanSubmit = useMemo(() => Boolean(paymentForm.invoiceId && Number(paymentForm.amount) > 0), [paymentForm]);

  const handleInvoiceSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!invoiceCanSubmit) {
      notify('Select a patient and enter an invoice item before saving.', 'error');
      return;
    }

    setSavingInvoice(true);
    try {
      const request: CreateInvoiceRequest = {
        patientId: invoiceForm.patientId,
        appointmentId: invoiceForm.appointmentId || null,
        admissionId: invoiceForm.admissionId || null,
        discountAmount: Number(invoiceForm.discountAmount ?? 0),
        taxAmount: Number(invoiceForm.taxAmount ?? 0),
        notes: invoiceForm.notes || null,
        items: [{
          itemType: invoiceForm.itemType,
          description: invoiceForm.description.trim(),
          quantity: Number(invoiceForm.quantity) || 1,
          unitPrice: Number(invoiceForm.unitPrice) || 0,
        }],
      };

      await billingService.createInvoice(request);
      setInvoiceForm(emptyInvoiceForm());
      const refreshedPage = await billingService.getPage('', 1, PAGE_SIZE);
      setPage(refreshedPage);
      notify('Invoice created successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSavingInvoice(false);
    }
  };

  const handlePaymentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!paymentCanSubmit) {
      notify('Select an invoice and enter a valid payment amount.', 'error');
      return;
    }

    setSavingPayment(true);
    try {
      const request: CreatePaymentRequest = {
        invoiceId: paymentForm.invoiceId,
        amount: Number(paymentForm.amount),
        method: paymentForm.method,
        transactionReference: paymentForm.transactionReference || null,
        notes: paymentForm.notes || null,
      };

      await billingService.recordPayment(request);
      setPaymentForm(emptyPaymentForm());
      const refreshedPage = await billingService.getPage('', 1, PAGE_SIZE);
      setPage(refreshedPage);
      notify('Payment recorded successfully.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSavingPayment(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Billing"
        subtitle="Invoices, payments, and account balances"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Billing' }]}
      />

      <Paper variant="outlined" sx={{ p: 2, mb: 3, borderRadius: 1 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>Invoice overview</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPageNumber(0);
            }}
            placeholder="Search invoice or patient"
            inputProps={{ 'aria-label': 'Search billing records' }}
            sx={{ width: { xs: '100%', sm: 360 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start"><Search size={17} /></InputAdornment>
              ),
            }}
          />
        </Box>

        {error && !loading ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <Paper variant="outlined" component="form" onSubmit={handleInvoiceSubmit} sx={{ p: 2, borderRadius: 2 }}>
              <Typography variant="h6" sx={{ mb: 2 }}><ReceiptText size={18} style={{ marginRight: 8, verticalAlign: 'middle' }} />Create invoice</Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <TextField select fullWidth label="Patient" value={invoiceForm.patientId} onChange={(event) => setInvoiceForm((current) => ({ ...current, patientId: event.target.value }))}>
                    {lookup?.patients.length ? lookup.patients.map((patient) => (
                      <MenuItem key={patient.id} value={patient.id}>{patient.fullName} · {patient.patientNumber}</MenuItem>
                    )) : <MenuItem value="" disabled>No patients available</MenuItem>}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField select fullWidth label="Admission (optional)" value={invoiceForm.admissionId} onChange={(event) => setInvoiceForm((current) => ({ ...current, admissionId: event.target.value }))}>
                    <MenuItem value="">None</MenuItem>
                    {lookup?.admissions.length ? lookup.admissions.map((admission) => (
                      <MenuItem key={admission.id} value={admission.id}>{admission.admissionNumber} · {admission.patientName}</MenuItem>
                    )) : null}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField select fullWidth label="Item type" value={invoiceForm.itemType} onChange={(event) => setInvoiceForm((current) => ({ ...current, itemType: event.target.value as InvoiceItemType }))}>
                    {['Consultation', 'LabTest', 'Medicine', 'RoomCharge', 'Procedure', 'Other'].map((type) => (
                      <MenuItem key={type} value={type}>{type}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField fullWidth label="Description" value={invoiceForm.description} onChange={(event) => setInvoiceForm((current) => ({ ...current, description: event.target.value }))} />
                </Grid>
                <Grid item xs={12} md={4}>
                  <TextField fullWidth type="number" label="Quantity" value={invoiceForm.quantity} onChange={(event) => setInvoiceForm((current) => ({ ...current, quantity: Number(event.target.value || 1) }))} />
                </Grid>
                <Grid item xs={12} md={4}>
                  <TextField fullWidth type="number" label="Unit price" value={invoiceForm.unitPrice} onChange={(event) => setInvoiceForm((current) => ({ ...current, unitPrice: Number(event.target.value || 0) }))} />
                </Grid>
                <Grid item xs={12} md={4}>
                  <TextField fullWidth type="number" label="Tax" value={invoiceForm.taxAmount} onChange={(event) => setInvoiceForm((current) => ({ ...current, taxAmount: Number(event.target.value || 0) }))} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField fullWidth type="number" label="Discount" value={invoiceForm.discountAmount} onChange={(event) => setInvoiceForm((current) => ({ ...current, discountAmount: Number(event.target.value || 0) }))} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField fullWidth label="Notes" value={invoiceForm.notes} onChange={(event) => setInvoiceForm((current) => ({ ...current, notes: event.target.value }))} />
                </Grid>
                <Grid item xs={12}><Button type="submit" variant="contained" disabled={!invoiceCanSubmit || savingInvoice}>{savingInvoice ? 'Saving...' : 'Save invoice'}</Button></Grid>
              </Grid>
            </Paper>
          </Grid>

          <Grid item xs={12} md={6}>
            <Paper variant="outlined" component="form" onSubmit={handlePaymentSubmit} sx={{ p: 2, borderRadius: 2 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Record payment</Typography>
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <TextField select fullWidth label="Invoice" value={paymentForm.invoiceId} onChange={(event) => setPaymentForm((current) => ({ ...current, invoiceId: event.target.value }))}>
                    {page?.invoices.length ? page.invoices.map((invoice) => (
                      <MenuItem key={invoice.id} value={invoice.id}>{invoice.invoiceNumber} · {invoice.patientName}</MenuItem>
                    )) : <MenuItem value="" disabled>No invoices available</MenuItem>}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField fullWidth type="number" label="Amount" value={paymentForm.amount} onChange={(event) => setPaymentForm((current) => ({ ...current, amount: Number(event.target.value || 0) }))} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField select fullWidth label="Method" value={paymentForm.method} onChange={(event) => setPaymentForm((current) => ({ ...current, method: event.target.value as PaymentMethod }))}>
                    {['Cash', 'Card', 'Upi', 'BankTransfer'].map((method) => (
                      <MenuItem key={method} value={method}>{method}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid item xs={12}>
                  <TextField fullWidth label="Transaction reference" value={paymentForm.transactionReference} onChange={(event) => setPaymentForm((current) => ({ ...current, transactionReference: event.target.value }))} />
                </Grid>
                <Grid item xs={12}>
                  <TextField fullWidth label="Payment notes" value={paymentForm.notes} onChange={(event) => setPaymentForm((current) => ({ ...current, notes: event.target.value }))} />
                </Grid>
                <Grid item xs={12}><Button type="submit" variant="contained" disabled={!paymentCanSubmit || savingPayment}>{savingPayment ? 'Saving...' : 'Record payment'}</Button></Grid>
              </Grid>
            </Paper>
          </Grid>
        </Grid>
      </Paper>

      {loading ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
          <CircularProgress size={28} />
        </Paper>
      ) : (
        <Paper variant="outlined" sx={{ borderRadius: 1 }}>
          <Box sx={{ px: 2, py: 1.5 }}><Typography fontWeight={600}>Invoices</Typography></Box>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Invoice</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Total</TableCell>
                  <TableCell>Balance</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {page?.invoices.length ? page.invoices.map((invoice) => (
                  <TableRow key={invoice.id} hover>
                    <TableCell>{invoice.invoiceNumber}</TableCell>
                    <TableCell>{invoice.patientName}</TableCell>
                    <TableCell>{formatDate(invoice.invoiceDate)}</TableCell>
                    <TableCell>{invoice.status}</TableCell>
                    <TableCell>{formatMoney(invoice.totalAmount)}</TableCell>
                    <TableCell>{formatMoney(invoice.balanceAmount)}</TableCell>
                  </TableRow>
                )) : (
                  <TableRow><TableCell colSpan={6} align="center">No invoices found.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </>
  );
}

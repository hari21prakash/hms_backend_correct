import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Grid, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Building2, Plus } from 'lucide-react';
import { AmbulanceStatusChip, ProviderStatusChip, ambulanceErrorMessage } from '../components/AmbulanceStatusChip';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ambulanceService } from '../services/ambulanceService';
import { ambulanceTypeLabel, type Ambulance, type DriverOption, type Provider, type ProviderDecision } from '../types/ambulance';

const emptyForm = {
  name: '', contactPerson: '', email: '', phone: '', address: '', licenseNumber: '', notes: '',
  adminFirstName: '', adminLastName: '', adminEmail: '', adminPassword: '',
};
const emptyDriver = { firstName: '', lastName: '', email: '', phone: '', password: '' };

/**
 * External ambulance providers. Hospital administrators register providers and approve / reject / suspend them.
 * A provider administrator sees only their own organisation and can never approve it.
 */
export function AmbulanceProvidersPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canDecide = Boolean(user?.permissions?.includes('ambulances.providers.manage'));

  const [items, setItems] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<Provider | 'new' | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [decision, setDecision] = useState<{ provider: Provider; decision: ProviderDecision } | null>(null);
  const [reason, setReason] = useState('');

  const [details, setDetails] = useState<Provider | null>(null);
  const [vehicles, setVehicles] = useState<Ambulance[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [newDriver, setNewDriver] = useState(emptyDriver);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setItems(await ambulanceService.listProviders(signal));
      setError('');
    } catch (requestError) {
      if (!signal?.aborted) setError(ambulanceErrorMessage(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const openEdit = (target: Provider | 'new') => {
    setEditing(target);
    setForm(target === 'new' ? emptyForm : {
      ...emptyForm, name: target.name, contactPerson: target.contactPerson, email: target.email, phone: target.phone,
      address: target.address, licenseNumber: target.licenseNumber, notes: target.notes ?? '',
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const request = {
        name: form.name.trim(), contactPerson: form.contactPerson.trim(), email: form.email.trim(), phone: form.phone.trim(),
        address: form.address.trim(), licenseNumber: form.licenseNumber.trim(), notes: form.notes.trim() || undefined,
        ...(editing === 'new' && form.adminEmail.trim() ? {
          adminFirstName: form.adminFirstName.trim(), adminLastName: form.adminLastName.trim(),
          adminEmail: form.adminEmail.trim(), adminPassword: form.adminPassword,
        } : {}),
      };
      if (editing === 'new') await ambulanceService.createProvider(request);
      else if (editing) await ambulanceService.updateProvider(editing.id, request);
      setEditing(null);
      notify(editing === 'new' ? 'Provider registered. It must be approved before its ambulances can be dispatched.' : 'Provider updated.', 'success');
      await load();
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const needsReason = (value: ProviderDecision) => value === 'Reject' || value === 'Suspend';

  const applyDecision = async (provider: Provider, value: ProviderDecision, text?: string) => {
    if (saving) return;
    setSaving(true);
    try {
      await ambulanceService.decideProvider(provider.id, value, text);
      setDecision(null);
      setReason('');
      notify(`${provider.name}: ${value.toLowerCase()} done.`, 'success');
      await load();
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const choose = (provider: Provider, value: ProviderDecision) => {
    if (needsReason(value)) { setDecision({ provider, decision: value }); setReason(''); }
    else void applyDecision(provider, value);
  };

  const openDetails = async (provider: Provider) => {
    setDetails(provider);
    setNewDriver(emptyDriver);
    setVehicles([]);
    setDrivers([]);
    const [vehicleResult, driverResult] = await Promise.allSettled([
      ambulanceService.listAmbulances({ providerId: provider.id }),
      ambulanceService.listProviderDrivers(provider.id),
    ]);
    if (vehicleResult.status === 'fulfilled') setVehicles(vehicleResult.value);
    if (driverResult.status === 'fulfilled') setDrivers(driverResult.value);
  };

  const addDriver = async () => {
    if (!details || saving) return;
    setSaving(true);
    try {
      const created = await ambulanceService.createProviderDriver(details.id, {
        firstName: newDriver.firstName.trim(), lastName: newDriver.lastName.trim(), email: newDriver.email.trim(),
        phone: newDriver.phone.trim() || undefined, password: newDriver.password,
      });
      setDrivers((current) => [...current, created]);
      setNewDriver(emptyDriver);
      notify(`Driver account created for ${created.fullName}.`, 'success');
      await load();
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const formValid = form.name.trim() && form.contactPerson.trim() && form.email.trim() && form.phone.trim() && form.address.trim() && form.licenseNumber.trim();
  const driverValid = newDriver.firstName.trim() && newDriver.lastName.trim() && newDriver.email.trim() && newDriver.password.length >= 8;

  return (
    <>
      <PageHeader
        title="Ambulance providers"
        subtitle={canDecide ? 'External ambulance organisations. Only approved providers can receive dispatch assignments.' : 'Your organisation'}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Ambulance providers' }]}
        actions={canDecide ? <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openEdit('new')}>Register provider</Button> : undefined}
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        {error ? <Alert severity="error" sx={{ m: 2 }}>{error}</Alert> : (
          <TableContainer sx={{ minHeight: 220 }}>
            <Table aria-label="Provider list">
              <TableHead>
                <TableRow>
                  <TableCell>Provider</TableCell><TableCell>Licence</TableCell><TableCell>Status</TableCell>
                  <TableCell align="right">Ambulances</TableCell><TableCell align="right">Available</TableCell><TableCell align="right">Drivers</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={7} align="center" sx={{ height: 180 }}><CircularProgress size={28} /></TableCell></TableRow>
                ) : items.length ? items.map((p) => (
                  <TableRow key={p.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{p.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{p.contactPerson} - {p.phone}</Typography>
                    </TableCell>
                    <TableCell>{p.licenseNumber}</TableCell>
                    <TableCell>
                      <ProviderStatusChip status={p.status} />
                      {p.statusReason && <Typography variant="caption" display="block" color="text.secondary">{p.statusReason}</Typography>}
                    </TableCell>
                    <TableCell align="right">{p.ambulanceCount}</TableCell>
                    <TableCell align="right">{p.availableAmbulanceCount}</TableCell>
                    <TableCell align="right">{p.driverCount}</TableCell>
                    <TableCell align="right">
                      <Button size="small" onClick={() => void openDetails(p)}>Details</Button>
                      <Button size="small" onClick={() => openEdit(p)}>Edit</Button>
                      {canDecide && p.status === 'Pending' && <Button size="small" color="success" onClick={() => choose(p, 'Approve')}>Approve</Button>}
                      {canDecide && p.status === 'Pending' && <Button size="small" color="error" onClick={() => choose(p, 'Reject')}>Reject</Button>}
                      {canDecide && p.status === 'Approved' && <Button size="small" color="warning" onClick={() => choose(p, 'Suspend')}>Suspend</Button>}
                      {canDecide && p.status === 'Suspended' && <Button size="small" color="success" onClick={() => choose(p, 'Reinstate')}>Reinstate</Button>}
                    </TableCell>
                  </TableRow>
                )) : (
                  <TableRow><TableCell colSpan={7} align="center" sx={{ height: 180 }}><Typography color="text.secondary">No providers registered yet.</Typography></TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={editing !== null} onClose={() => !saving && setEditing(null)} fullWidth maxWidth="md">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Building2 size={20} />{editing === 'new' ? 'Register provider' : 'Edit provider'}</DialogTitle>
        <Box component="form" onSubmit={submit}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}><TextField fullWidth required label="Organisation name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Grid>
              <Grid item xs={12} md={6}><TextField fullWidth required label="Licence / registration number" value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth required label="Contact person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth required type="email" label="Contact email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth required label="Contact phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Grid>
              <Grid item xs={12}><TextField fullWidth required label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Grid>
              <Grid item xs={12}><TextField fullWidth multiline minRows={2} label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Grid>
              {editing === 'new' && (
                <>
                  <Grid item xs={12}><Divider /><Typography variant="subtitle2" sx={{ mt: 1.5 }}>Provider administrator login (optional - can be done later)</Typography></Grid>
                  <Grid item xs={6} md={3}><TextField fullWidth size="small" label="First name" value={form.adminFirstName} onChange={(e) => setForm({ ...form, adminFirstName: e.target.value })} /></Grid>
                  <Grid item xs={6} md={3}><TextField fullWidth size="small" label="Last name" value={form.adminLastName} onChange={(e) => setForm({ ...form, adminLastName: e.target.value })} /></Grid>
                  <Grid item xs={12} md={3}><TextField fullWidth size="small" type="email" label="Login email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} /></Grid>
                  <Grid item xs={12} md={3}><TextField fullWidth size="small" type="password" label="Temporary password" value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} /></Grid>
                </>
              )}
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !formValid}>{saving ? 'Saving...' : 'Save'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={decision !== null} onClose={() => !saving && setDecision(null)} fullWidth maxWidth="sm">
        <DialogTitle>{decision?.decision} {decision?.provider.name}</DialogTitle>
        <DialogContent dividers>
          <TextField fullWidth required multiline minRows={2} label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} helperText="Recorded in the audit trail and shown to the provider." />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setDecision(null)} disabled={saving}>Cancel</Button>
          <Button variant="contained" color="error" disabled={saving || !reason.trim()} onClick={() => decision && void applyDecision(decision.provider, decision.decision, reason.trim())}>
            {saving ? 'Saving...' : `Confirm ${decision?.decision.toLowerCase()}`}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={details !== null} onClose={() => setDetails(null)} fullWidth maxWidth="md">
        <DialogTitle>{details?.name}</DialogTitle>
        <DialogContent dividers>
          {details && (
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center"><ProviderStatusChip status={details.status} /><Typography variant="body2" color="text.secondary">{details.address} - {details.email}</Typography></Stack>
              {details.status !== 'Approved' && <Alert severity="warning">This provider is {details.status.toLowerCase()}: its ambulances cannot be dispatched.</Alert>}
              <Typography variant="subtitle2">Vehicles ({vehicles.length})</Typography>
              {vehicles.length === 0 ? <Typography variant="body2" color="text.secondary">No vehicles registered.</Typography> : (
                <Table size="small" aria-label="Provider vehicles"><TableBody>
                  {vehicles.map((v) => (
                    <TableRow key={v.id}><TableCell>{v.vehicleNumber}</TableCell><TableCell>{ambulanceTypeLabel(v.type)}</TableCell><TableCell><AmbulanceStatusChip status={v.status} /></TableCell><TableCell>{v.driverName ?? 'No driver'}</TableCell></TableRow>
                  ))}
                </TableBody></Table>
              )}
              <Typography variant="subtitle2">Drivers ({drivers.length})</Typography>
              {drivers.length === 0 ? <Typography variant="body2" color="text.secondary">No drivers yet.</Typography> : (
                <Table size="small" aria-label="Provider drivers"><TableBody>
                  {drivers.map((d) => <TableRow key={d.userId}><TableCell>{d.fullName}</TableCell><TableCell>{d.email}</TableCell><TableCell>{d.vehicleNumber ?? 'Not assigned'}</TableCell></TableRow>)}
                </TableBody></Table>
              )}
              <Divider />
              <Typography variant="subtitle2">Add a driver login</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={6} md={3}><TextField size="small" fullWidth label="First name" value={newDriver.firstName} onChange={(e) => setNewDriver({ ...newDriver, firstName: e.target.value })} /></Grid>
                <Grid item xs={6} md={3}><TextField size="small" fullWidth label="Last name" value={newDriver.lastName} onChange={(e) => setNewDriver({ ...newDriver, lastName: e.target.value })} /></Grid>
                <Grid item xs={12} md={3}><TextField size="small" fullWidth type="email" label="Email (login)" value={newDriver.email} onChange={(e) => setNewDriver({ ...newDriver, email: e.target.value })} /></Grid>
                <Grid item xs={12} md={3}><TextField size="small" fullWidth type="password" label="Temporary password" value={newDriver.password} onChange={(e) => setNewDriver({ ...newDriver, password: e.target.value })} /></Grid>
                <Grid item xs={12}><Button size="small" variant="outlined" disabled={!driverValid || saving} onClick={() => void addDriver()}>Create driver</Button></Grid>
              </Grid>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}><Button onClick={() => setDetails(null)}>Close</Button></DialogActions>
      </Dialog>
    </>
  );
}

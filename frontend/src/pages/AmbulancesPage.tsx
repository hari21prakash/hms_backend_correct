import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, MenuItem,
  Paper, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Plus, Truck } from 'lucide-react';
import { AmbulanceMap } from '../components/AmbulanceMap';
import type { MapMarker } from '../components/AmbulanceMarker';
import { AmbulanceStatusChip, ambulanceErrorMessage } from '../components/AmbulanceStatusChip';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ambulanceService } from '../services/ambulanceService';
import { formatAgo, useNow } from '../utils/time';
import {
  AMBULANCE_TYPES, ambulanceTypeLabel, type Ambulance, type AmbulanceOwnerType, type AmbulanceStatus, type AmbulanceType, type DriverOption,
} from '../types/ambulance';

const STATUS_OPTIONS: AmbulanceStatus[] = ['Available', 'Reserved', 'Dispatched', 'OnTrip', 'OutOfService'];
const STALE_MS = 30_000;
const emptyForm = { vehicleNumber: '', type: 'BasicLifeSupport' as AmbulanceType, make: '', model: '', year: '', capacity: '2', notes: '', isActive: true };
const emptyDriver = { firstName: '', lastName: '', email: '', phone: '', password: '' };

/** Fleet management. Provider administrators see and manage only their own provider's vehicles (enforced by the API). */
export function AmbulancesPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const can = (code: string) => Boolean(user?.permissions?.includes(code));
  const canManage = can('ambulances.manage');
  const canSeeGps = can('ambulances.tracking.read');
  const now = useNow(1000);

  const [items, setItems] = useState<Ambulance[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<AmbulanceStatus | ''>('');
  const [type, setType] = useState<AmbulanceType | ''>('');
  const [owner, setOwner] = useState<AmbulanceOwnerType | ''>('');
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<Ambulance | 'new' | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [driverFor, setDriverFor] = useState<Ambulance | null>(null);
  const [driverChoice, setDriverChoice] = useState('');
  const [newDriver, setNewDriver] = useState(emptyDriver);
  const [creatingDriver, setCreatingDriver] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setItems(await ambulanceService.listAmbulances({
        status: status || undefined, type: type || undefined, ownerType: owner || undefined,
      }, signal));
      setError('');
    } catch (requestError) {
      if (!signal?.aborted) setError(ambulanceErrorMessage(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [status, type, owner]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void load(controller.signal);
    const timer = window.setInterval(() => void load(), 15_000);   // keeps GPS positions and statuses fresh
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load]);

  const openEdit = (target: Ambulance | 'new') => {
    setEditing(target);
    setForm(target === 'new' ? emptyForm : {
      vehicleNumber: target.vehicleNumber, type: target.type, make: target.make ?? '', model: target.model ?? '',
      year: target.year ? String(target.year) : '', capacity: String(target.capacity), notes: target.notes ?? '', isActive: target.isActive,
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const request = {
        vehicleNumber: form.vehicleNumber.trim(), type: form.type, make: form.make.trim() || undefined, model: form.model.trim() || undefined,
        year: form.year ? Number(form.year) : null, capacity: Number(form.capacity || 1), notes: form.notes.trim() || undefined, isActive: form.isActive,
      };
      if (editing === 'new') await ambulanceService.createAmbulance(request);
      else if (editing) await ambulanceService.updateAmbulance(editing.id, request);
      setEditing(null);
      notify(editing === 'new' ? 'Ambulance registered.' : 'Ambulance updated.', 'success');
      await load();
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (ambulance: Ambulance) => {
    try {
      await ambulanceService.setAvailability(ambulance.id, ambulance.status === 'OutOfService' ? 'Available' : 'OutOfService');
      notify(`${ambulance.vehicleNumber} updated.`, 'success');
      await load();
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    }
  };

  const openDrivers = async (ambulance: Ambulance) => {
    setDriverFor(ambulance);
    setDriverChoice(ambulance.driverUserId ?? '');
    setNewDriver(emptyDriver);
    try {
      setDrivers(await ambulanceService.listDrivers());
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    }
  };

  const saveDriver = async () => {
    if (!driverFor || saving) return;
    setSaving(true);
    try {
      await ambulanceService.setDriver(driverFor.id, driverChoice || null);
      setDriverFor(null);
      notify('Driver updated.', 'success');
      await load();
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const createDriver = async () => {
    if (creatingDriver) return;
    setCreatingDriver(true);
    try {
      const created = await ambulanceService.createHospitalDriver({
        firstName: newDriver.firstName.trim(), lastName: newDriver.lastName.trim(), email: newDriver.email.trim(),
        phone: newDriver.phone.trim() || undefined, password: newDriver.password,
      });
      setDrivers((current) => [...current, created]);
      setDriverChoice(created.userId);
      setNewDriver(emptyDriver);
      notify(`Driver account created for ${created.fullName}.`, 'success');
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    } finally {
      setCreatingDriver(false);
    }
  };

  const markers: MapMarker[] = useMemo(() => items
    .filter((a) => a.location)
    .map((a) => ({
      id: a.id, kind: 'ambulance' as const, position: [a.location!.latitude, a.location!.longitude] as [number, number],
      label: a.vehicleNumber, detail: `${a.status}${a.activeRequestNumber ? ` - ${a.activeRequestNumber}` : ''}`,
      stale: now - Date.parse(a.location!.updatedAt) > STALE_MS,
    })), [items, now]);

  const selectableDrivers = drivers.filter((d) => !d.ambulanceId || d.ambulanceId === driverFor?.id);
  const driverFormValid = newDriver.firstName.trim() && newDriver.lastName.trim() && newDriver.email.trim() && newDriver.password.length >= 8;

  return (
    <>
      <PageHeader
        title="Ambulances"
        subtitle="Vehicles, drivers, availability and live GPS positions"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Ambulances' }]}
        actions={canManage ? <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openEdit('new')}>Register ambulance</Button> : undefined}
      />

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField select size="small" label="Status" value={status} onChange={(e) => setStatus(e.target.value as AmbulanceStatus | '')} sx={{ minWidth: 170 }}>
          <MenuItem value="">All statuses</MenuItem>
          {STATUS_OPTIONS.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Type" value={type} onChange={(e) => setType(e.target.value as AmbulanceType | '')} sx={{ minWidth: 230 }}>
          <MenuItem value="">All types</MenuItem>
          {AMBULANCE_TYPES.map((t) => <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Owner" value={owner} onChange={(e) => setOwner(e.target.value as AmbulanceOwnerType | '')} sx={{ minWidth: 170 }}>
          <MenuItem value="">Hospital and external</MenuItem>
          <MenuItem value="Hospital">Hospital-owned</MenuItem>
          <MenuItem value="External">External provider</MenuItem>
        </TextField>
      </Stack>

      {canSeeGps && (
        <Box sx={{ mb: 2 }}>
          <AmbulanceMap markers={markers} fitToMarkers height={300} ariaLabel="Ambulance positions" />
          <Typography variant="caption" color="text.secondary">
            {markers.length === 0 ? 'No ambulance is sharing a GPS position right now.' : `${markers.length} ambulance(s) with a GPS position. Greyed markers have not updated in over 30 seconds.`}
          </Typography>
        </Box>
      )}

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        {error ? <Alert severity="error" sx={{ m: 2 }}>{error}</Alert> : (
          <TableContainer sx={{ minHeight: 220 }}>
            <Table aria-label="Ambulance list">
              <TableHead>
                <TableRow>
                  <TableCell>Vehicle</TableCell><TableCell>Type</TableCell><TableCell>Owner</TableCell><TableCell>Status</TableCell>
                  <TableCell>Driver</TableCell>{canSeeGps && <TableCell>Last GPS</TableCell>}<TableCell>Active request</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={8} align="center" sx={{ height: 180 }}><CircularProgress size={28} /></TableCell></TableRow>
                ) : items.length ? items.map((a) => {
                  const busy = ['Reserved', 'Dispatched', 'OnTrip'].includes(a.status);
                  const age = a.location ? now - Date.parse(a.location.updatedAt) : null;
                  return (
                    <TableRow key={a.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{a.vehicleNumber}</Typography>
                        {!a.isActive && <Chip size="small" label="Inactive" />}
                      </TableCell>
                      <TableCell>{ambulanceTypeLabel(a.type)}</TableCell>
                      <TableCell>{a.ownerType === 'Hospital' ? 'Hospital' : a.providerName ?? 'External'}</TableCell>
                      <TableCell><AmbulanceStatusChip status={a.status} /></TableCell>
                      <TableCell>{a.driverName ?? <Typography variant="body2" color="warning.main">No driver</Typography>}{a.driverPhone && <Typography variant="caption" display="block" color="text.secondary">{a.driverPhone}</Typography>}</TableCell>
                      {canSeeGps && (
                        <TableCell>
                          {a.location ? <Typography variant="body2" color={age! > STALE_MS ? 'warning.main' : 'text.primary'}>{formatAgo(age!)}{age! > STALE_MS ? ' (stale)' : ''}</Typography> : '-'}
                        </TableCell>
                      )}
                      <TableCell>{a.activeRequestNumber ?? '-'}</TableCell>
                      {canManage && (
                        <TableCell align="right">
                          <Button size="small" onClick={() => openEdit(a)}>Edit</Button>
                          <Button size="small" onClick={() => void openDrivers(a)} disabled={busy}>Driver</Button>
                          <Button size="small" color={a.status === 'OutOfService' ? 'success' : 'warning'} onClick={() => void toggleAvailability(a)} disabled={busy}>
                            {a.status === 'OutOfService' ? 'Put in service' : 'Take out of service'}
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                }) : (
                  <TableRow><TableCell colSpan={8} align="center" sx={{ height: 180 }}><Typography color="text.secondary">No ambulances match. {canManage && 'Register the first ambulance.'}</Typography></TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={editing !== null} onClose={() => !saving && setEditing(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Truck size={20} />{editing === 'new' ? 'Register ambulance' : 'Edit ambulance'}</DialogTitle>
        <Box component="form" onSubmit={submit}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={7}><TextField fullWidth required label="Vehicle registration number" value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })} helperText="Must be unique, e.g. TN 67 AB 1234" /></Grid>
              <Grid item xs={12} sm={5}><TextField fullWidth type="number" label="Crew capacity" inputProps={{ min: 1, max: 20 }} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></Grid>
              <Grid item xs={12}>
                <TextField select fullWidth label="Ambulance type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AmbulanceType })}>
                  {AMBULANCE_TYPES.map((t) => <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={6}><TextField fullWidth label="Make" value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} /></Grid>
              <Grid item xs={6}><TextField fullWidth label="Model" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></Grid>
              <Grid item xs={12} sm={4}><TextField fullWidth type="number" label="Year" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} /></Grid>
              <Grid item xs={12} sm={8}><TextField fullWidth label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Grid>
              <Grid item xs={12}><FormControlLabel control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />} label="Active (inactive vehicles are never dispatched)" /></Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !form.vehicleNumber.trim()}>{saving ? 'Saving...' : 'Save'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={driverFor !== null} onClose={() => !saving && setDriverFor(null)} fullWidth maxWidth="sm">
        <DialogTitle>Driver for {driverFor?.vehicleNumber}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <TextField select fullWidth label="Assigned driver" value={driverChoice} onChange={(e) => setDriverChoice(e.target.value)}
              helperText="An ambulance needs a driver before it can be dispatched. A driver can drive one ambulance.">
              <MenuItem value="">No driver</MenuItem>
              {selectableDrivers.map((d) => <MenuItem key={d.userId} value={d.userId}>{d.fullName} ({d.email})</MenuItem>)}
            </TextField>
            {!driverFor?.providerId && (
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>Or create a new driver login</Typography>
                <Grid container spacing={1.5}>
                  <Grid item xs={6}><TextField size="small" fullWidth label="First name" value={newDriver.firstName} onChange={(e) => setNewDriver({ ...newDriver, firstName: e.target.value })} /></Grid>
                  <Grid item xs={6}><TextField size="small" fullWidth label="Last name" value={newDriver.lastName} onChange={(e) => setNewDriver({ ...newDriver, lastName: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={7}><TextField size="small" fullWidth label="Email (login)" type="email" value={newDriver.email} onChange={(e) => setNewDriver({ ...newDriver, email: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={5}><TextField size="small" fullWidth label="Phone" value={newDriver.phone} onChange={(e) => setNewDriver({ ...newDriver, phone: e.target.value })} /></Grid>
                  <Grid item xs={12}><TextField size="small" fullWidth label="Temporary password (min 8)" type="password" value={newDriver.password} onChange={(e) => setNewDriver({ ...newDriver, password: e.target.value })} /></Grid>
                  <Grid item xs={12}><Button size="small" variant="outlined" disabled={!driverFormValid || creatingDriver} onClick={() => void createDriver()}>{creatingDriver ? 'Creating...' : 'Create driver'}</Button></Grid>
                </Grid>
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setDriverFor(null)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={() => void saveDriver()} disabled={saving}>{saving ? 'Saving...' : 'Save driver'}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

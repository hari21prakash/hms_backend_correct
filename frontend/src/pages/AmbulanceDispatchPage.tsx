import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
  Grid, List, ListItem, ListItemText, Stack, TextField, Typography,
} from '@mui/material';
import { Link2, UserPlus } from 'lucide-react';
import { AmbulanceMap } from '../components/AmbulanceMap';
import type { MapMarker } from '../components/AmbulanceMarker';
import { AmbulanceStatusChip, AssignmentStatusChip, RequestStatusChip, ambulanceErrorMessage } from '../components/AmbulanceStatusChip';
import { EmergencyRegistrationDialog } from '../components/EmergencyRegistrationDialog';
import { PageHeader } from '../components/PageHeader';
import { RequestStatusTimeline } from '../components/RequestStatusTimeline';
import { TripProgress } from '../components/TripProgress';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ambulanceService } from '../services/ambulanceService';
import { startDispatchRealtime, type RealtimeState } from '../services/ambulanceRealtime';
import { patientService } from '../services/patientService';
import { formatAgo, useNow } from '../utils/time';
import { buildTripTimeline, factsFromDispatch } from '../utils/tripTimeline';
import {
  ambulanceTypeLabel, emergencyTypeText, isOpenRequest, REQUEST_FLOW, type Ambulance, type AmbulanceLocationEvent, type DispatchAssignment,
  type DispatchRequest,
} from '../types/ambulance';
import type { Patient } from '../types/patients';

const STALE_MS = 30_000;
const POLL_MS = 20_000;

type ReasonDialog = { kind: 'cancel' | 'reject'; request: DispatchRequest } | null;

/** Hospital dispatch desk: incoming requests, nearest available ambulances, assignment, live map. */
export function AmbulanceDispatchPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const can = (code: string) => Boolean(user?.permissions?.includes(code));
  const canAssign = can('ambulances.dispatch');
  const canManageRequests = can('ambulances.requests.manage');
  const canSeeGps = can('ambulances.tracking.read');
  const canRegisterEmergency = can('emergency.manage');
  const canSearchPatients = can('patients.read');
  const now = useNow(1000);

  const [requests, setRequests] = useState<DispatchRequest[]>([]);
  const [fleet, setFleet] = useState<Ambulance[]>([]);
  const [active, setActive] = useState<DispatchAssignment[]>([]);
  const [available, setAvailable] = useState<Ambulance[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DispatchRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [realtime, setRealtime] = useState<RealtimeState>('disconnected');

  const [reasonDialog, setReasonDialog] = useState<ReasonDialog>(null);
  const [reason, setReason] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');
  const [patientResults, setPatientResults] = useState<Patient[]>([]);
  const [searching, setSearching] = useState(false);

  const selected = useMemo(() => requests.find((r) => r.id === selectedId) ?? null, [requests, selectedId]);
  const pending = useMemo(() => requests.filter((r) => r.activeAssignment?.pendingConfirmation), [requests]);
  const needsAmbulance = selected?.status === 'Requested' || selected?.status === 'Accepted';

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    const [requestResult, fleetResult, activeResult] = await Promise.allSettled([
      ambulanceService.listRequests(true, signal),
      canAssign ? ambulanceService.getFleet(signal) : Promise.resolve([] as Ambulance[]),
      canAssign ? ambulanceService.getActiveAssignments(signal) : Promise.resolve([] as DispatchAssignment[]),
    ]);
    if (signal?.aborted) return;
    if (requestResult.status === 'fulfilled') { setRequests(requestResult.value); setError(''); }
    else setError(ambulanceErrorMessage(requestResult.reason));
    if (fleetResult.status === 'fulfilled') setFleet(fleetResult.value);
    if (activeResult.status === 'fulfilled') setActive(activeResult.value);
    setLoading(false);
  }, [canAssign]);

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    const timer = window.setInterval(() => void loadAll(), POLL_MS);       // fallback if the live connection is blocked
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [loadAll]);

  // ---- live updates over SignalR
  useEffect(() => {
    const upsert = (incoming: DispatchRequest) => setRequests((current) => {
      const without = current.filter((r) => r.id !== incoming.id);
      return isOpenRequest(incoming.status) ? [incoming, ...without] : without;
    });
    const handle = startDispatchRealtime({
      onRequestCreated: (request) => { upsert(request); notify(`New ambulance request ${request.requestNumber}`, 'warning'); },
      onRequestUpdated: upsert,
      onAssignmentUpdated: (assignment) => setActive((current) => {
        const without = current.filter((a) => a.id !== assignment.id);
        return assignment.isActive ? [...without, assignment] : without;
      }),
      onLocation: (event: AmbulanceLocationEvent) => {
        setFleet((current) => current.map((a) => (a.id === event.ambulanceId ? { ...a, location: event.location } : a)));
        setActive((current) => current.map((a) => (a.ambulanceId === event.ambulanceId ? { ...a, location: event.location } : a)));
      },
      onAvailability: (event) => setFleet((current) => current.map((a) => (a.id === event.ambulanceId ? { ...a, status: event.status, isActive: event.isActive } : a))),
      onStateChange: setRealtime,
    });
    return () => { void handle.stop(); };
  }, [notify]);

  // ---- details + candidate ambulances for the selected request. Reloaded when anything that matters on it changes, including a
  // confirmation made by the driver or by another dispatcher, so the open card never shows a stale "waiting for confirmation".
  const detailKey = [
    selected?.status, selected?.patientId, selected?.activeAssignment?.status, selected?.activeAssignment?.pendingConfirmation,
    selected?.activeAssignment?.arrivalMethod, selected?.trip?.handoverSource,
  ].join('|');
  useEffect(() => {
    if (!selectedId) { setDetail(null); setAvailable([]); return undefined; }
    const controller = new AbortController();
    void ambulanceService.getRequest(selectedId, controller.signal).then(setDetail).catch(() => undefined);
    return () => controller.abort();
  }, [selectedId, detailKey]);

  useEffect(() => {
    if (!selectedId || !needsAmbulance || !canAssign) { setAvailable([]); return undefined; }
    const controller = new AbortController();
    void ambulanceService.getAvailable(selectedId, controller.signal).then(setAvailable).catch(() => setAvailable([]));
    return () => controller.abort();
  }, [selectedId, needsAmbulance, canAssign, fleet.length, requests.length]);

  const run = async (action: () => Promise<DispatchRequest>, success: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await action();
      setRequests((current) => {
        const without = current.filter((r) => r.id !== updated.id);
        return isOpenRequest(updated.status) ? [updated, ...without] : without;
      });
      setDetail(updated);
      notify(success, 'success');
      await loadAll();
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
      await loadAll();                         // another dispatcher may have changed things: show the truth
    } finally {
      setBusy(false);
    }
  };

  const submitReason = async () => {
    if (!reasonDialog) return;
    const { kind, request } = reasonDialog;
    const text = reason.trim();
    setReasonDialog(null);
    setReason('');
    await run(() => (kind === 'cancel' ? ambulanceService.cancelRequest(request.id, text) : ambulanceService.rejectRequest(request.id, text)),
      kind === 'cancel' ? 'Request cancelled.' : 'Request rejected.');
  };

  const linkPatient = async (patientId: string) => {
    if (!selected) return;
    setLinkOpen(false);
    await run(() => ambulanceService.linkPatient(selected.id, patientId), 'Patient linked to the ambulance request.');
  };

  const searchPatients = async () => {
    setSearching(true);
    try {
      setPatientResults((await patientService.getPage(patientSearch.trim(), 1, 8)).items);
    } catch (requestError) {
      notify(ambulanceErrorMessage(requestError), 'error');
    } finally {
      setSearching(false);
    }
  };

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = requests.map((r) => ({
      id: `req-${r.id}`, kind: 'incident', position: [r.latitude, r.longitude], label: r.requestNumber,
      detail: `${emergencyTypeText(r.emergencyType)} - ${r.address}`, highlighted: r.id === selectedId,
    }));
    if (canSeeGps) {
      fleet.filter((a) => a.location).forEach((a) => list.push({
        id: `amb-${a.id}`, kind: 'ambulance', position: [a.location!.latitude, a.location!.longitude], label: a.vehicleNumber,
        detail: `${a.status}${a.activeRequestNumber ? ` - ${a.activeRequestNumber}` : ''}`, stale: now - Date.parse(a.location!.updatedAt) > STALE_MS,
      }));
    }
    return list;
  }, [requests, fleet, selectedId, canSeeGps, now]);

  const view = detail ?? selected;
  const assignment = view?.activeAssignment ?? null;
  const fleetEligible = fleet.filter((a) => a.dispatchEligible);
  const hospitalAvailable = available.filter((a) => a.ownerType === 'Hospital');
  const externalAvailable = available.filter((a) => a.ownerType === 'External');

  const ambulanceRow = (a: Ambulance) => (
    <ListItem key={a.id} divider disableGutters secondaryAction={canAssign && view ? (
      <Button size="small" variant="contained" disabled={busy} onClick={() => void run(() => ambulanceService.assignAmbulance(view.id, a.id), `${a.vehicleNumber} assigned.`)}>Assign</Button>
    ) : undefined}>
      <ListItemText
        primary={<Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap><strong>{a.vehicleNumber}</strong><Chip size="small" variant="outlined" label={ambulanceTypeLabel(a.type)} />
          {a.distanceKm !== null && <Chip size="small" color="primary" label={`${a.distanceKm.toFixed(1)} km away`} />}</Stack>}
        secondary={`${a.ownerType === 'External' ? a.providerName : 'Hospital'}${a.driverName ? ` - Driver: ${a.driverName}${a.driverPhone ? ` (${a.driverPhone})` : ''}` : ''}`}
      />
    </ListItem>
  );

  return (
    <>
      <PageHeader
        title="Ambulance dispatch"
        subtitle="Incoming emergency requests, available ambulances and live positions"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Ambulance dispatch' }]}
        actions={<Chip size="small" color={realtime === 'connected' ? 'success' : 'default'} label={realtime === 'connected' ? 'Live updates on' : realtime === 'reconnecting' ? 'Reconnecting...' : `Refreshing every ${POLL_MS / 1000} s`} />}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading ? <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box> : (
        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            {pending.length > 0 && (
              <Card variant="outlined" sx={{ mb: 2, borderColor: 'warning.main', borderWidth: 2 }} data-testid="pending-confirmations">
                <CardContent sx={{ pb: '12px !important' }}>
                  <Typography variant="subtitle1" fontWeight={600}>Waiting for confirmation ({pending.length})</Typography>
                  <List dense disablePadding>
                    {pending.map((r) => (
                      <ListItem key={r.id} disableGutters disablePadding divider>
                        <CardActionArea onClick={() => setSelectedId(r.id)} aria-label={`Open ${r.requestNumber} to confirm`} sx={{ py: 0.75 }}>
                          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                            <strong>{r.requestNumber}</strong>
                            <span>{r.activeAssignment?.vehicleNumber}</span>
                            <Chip size="small" color="warning" label={r.activeAssignment?.pendingConfirmation === 'Pickup' ? 'Patient on board?' : 'Patient handed over?'} />
                          </Stack>
                        </CardActionArea>
                      </ListItem>
                    ))}
                  </List>
                </CardContent>
              </Card>
            )}
            <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>Incoming requests ({requests.length})</Typography>
            <Stack spacing={1.25}>
              {requests.length === 0 && <Alert severity="success">No open ambulance requests.</Alert>}
              {requests.map((r) => (
                <Card key={r.id} variant="outlined" sx={{ borderColor: r.id === selectedId ? 'primary.main' : undefined, borderWidth: r.id === selectedId ? 2 : 1 }}>
                  <CardActionArea onClick={() => setSelectedId(r.id)} aria-label={`Open request ${r.requestNumber}`}>
                    <CardContent sx={{ py: 1.5 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography fontWeight={700}>{r.requestNumber}</Typography>
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          {r.activeAssignment?.pendingConfirmation && (
                            <Chip size="small" color="warning" label={r.activeAssignment.pendingConfirmation === 'Pickup' ? 'Confirm pick-up' : 'Confirm handover'} />
                          )}
                          <RequestStatusChip status={r.status} />
                        </Stack>
                      </Stack>
                      <Typography variant="body2" noWrap>{r.address}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {emergencyTypeText(r.emergencyType)} - {r.injuredCount} injured - {formatAgo(now - Date.parse(r.createdAt))}
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              ))}
            </Stack>
          </Grid>

          <Grid item xs={12} md={8}>
            <AmbulanceMap markers={markers} fitToMarkers height={320} ariaLabel="Dispatch map" />
            <Typography variant="caption" color="text.secondary">
              {canSeeGps ? 'Red = accident, blue = ambulance with a live GPS position (grey = out of date).' : 'Live ambulance positions need the "view live GPS" permission.'}
            </Typography>

            {!view ? (
              <Alert severity="info" sx={{ mt: 2 }}>Select a request to see its details and assign an ambulance.</Alert>
            ) : (
              <Card variant="outlined" sx={{ mt: 2 }}>
                <CardContent>
                  <Stack spacing={1.5}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography variant="h6">{view.requestNumber}</Typography>
                      <RequestStatusChip status={view.status} />
                      <Typography variant="caption" color="text.secondary">Requested {formatAgo(now - Date.parse(view.createdAt))}</Typography>
                    </Stack>
                    <Grid container spacing={1.5}>
                      <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Location</Typography><Typography variant="body2">{view.address}</Typography><Typography variant="caption" color="text.secondary">{view.latitude.toFixed(5)}, {view.longitude.toFixed(5)}</Typography></Grid>
                      <Grid item xs={6} sm={3}><Typography variant="caption" color="text.secondary">Emergency</Typography><Typography variant="body2">{emergencyTypeText(view.emergencyType)}</Typography></Grid>
                      <Grid item xs={6} sm={3}><Typography variant="caption" color="text.secondary">Injured</Typography><Typography variant="body2">{view.injuredCount}</Typography></Grid>
                      <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Reported by</Typography><Typography variant="body2">{view.requesterName ?? 'Anonymous'}{view.contactPhone ? ` - ${view.contactPhone}` : ''}</Typography></Grid>
                      {view.description && <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Details</Typography><Typography variant="body2">{view.description}</Typography></Grid>}
                    </Grid>

                    {canManageRequests && (
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        {view.status === 'Requested' && <Button size="small" variant="outlined" disabled={busy} onClick={() => void run(() => ambulanceService.acceptRequest(view.id), 'Request accepted.')}>Accept</Button>}
                        {needsAmbulance && <Button size="small" color="error" disabled={busy} onClick={() => { setReasonDialog({ kind: 'reject', request: view }); setReason(''); }}>Reject</Button>}
                        {['Requested', 'Accepted', 'Assigned', 'Dispatched', 'Arrived'].includes(view.status) && (
                          <Button size="small" color="warning" disabled={busy} onClick={() => { setReasonDialog({ kind: 'cancel', request: view }); setReason(''); }}>Cancel request</Button>
                        )}
                        {view.status === 'AtHospital' && <Button size="small" variant="contained" disabled={busy} onClick={() => void run(() => ambulanceService.completeRequest(view.id), 'Request completed.')}>Mark completed</Button>}
                      </Stack>
                    )}

                    {assignment && (
                      <Alert severity="info" icon={false}>
                        <Stack spacing={0.5}>
                          <Stack direction="row" spacing={1} alignItems="center"><strong>{assignment.vehicleNumber}</strong><AssignmentStatusChip status={assignment.status} /><Chip size="small" variant="outlined" label={assignment.ownerType === 'External' ? assignment.providerName ?? 'External' : 'Hospital'} /></Stack>
                          {assignment.driverName && <Typography variant="body2">Driver: {assignment.driverName}{assignment.driverPhone ? ` (${assignment.driverPhone})` : ''}</Typography>}
                          {assignment.location && <Typography variant="body2" color={now - Date.parse(assignment.location.updatedAt) > STALE_MS ? 'warning.main' : 'text.primary'}>
                            GPS {formatAgo(now - Date.parse(assignment.location.updatedAt))}{assignment.distanceKm !== null ? ` - ${assignment.distanceKm.toFixed(1)} km from the accident` : ''}
                            {now - Date.parse(assignment.location.updatedAt) > STALE_MS ? ' (out of date)' : ''}
                          </Typography>}
                        </Stack>
                      </Alert>
                    )}

                    {assignment?.pendingConfirmation && (
                      <Alert severity="warning" data-testid="confirmation-needed"
                        action={canManageRequests ? (
                          <Button color="inherit" variant="outlined" size="small" disabled={busy}
                            onClick={() => void run(
                              () => (assignment.pendingConfirmation === 'Pickup' ? ambulanceService.confirmPickup(view.id) : ambulanceService.confirmHandover(view.id)),
                              assignment.pendingConfirmation === 'Pickup' ? 'Patient pick-up confirmed.' : 'Patient handover confirmed. Trip completed.',
                            )}>
                            {assignment.pendingConfirmation === 'Pickup' ? 'Confirm patient picked up' : 'Confirm patient handover'}
                          </Button>
                        ) : undefined}>
                        {assignment.pendingConfirmation === 'Pickup'
                          ? 'The ambulance is at the patient. Waiting for confirmation that the patient is on board (the driver can confirm too; the first confirmation counts).'
                          : 'The ambulance is at the hospital. Waiting for confirmation that the patient was handed over (the driver can confirm too; the first confirmation counts).'}
                        {!canManageRequests ? ' You do not have permission to confirm.' : ''}
                      </Alert>
                    )}

                    {(assignment || view.trip) && (
                      <Box>
                        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Trip progress</Typography>
                        <TripProgress steps={buildTripTimeline(factsFromDispatch(view))} dense />
                      </Box>
                    )}

                    {['PatientPickedUp', 'AtHospital', 'Completed'].includes(view.status) && (
                      <Alert severity={view.patientId ? 'success' : 'warning'} icon={<Link2 size={18} />}
                        action={canManageRequests && !view.patientId ? <Button color="inherit" size="small" onClick={() => { setLinkOpen(true); setPatientResults([]); setPatientSearch(''); }}>Link patient</Button> : undefined}>
                        {view.patientId ? `Linked to patient ${view.patientNumber} (${view.patientName})` : 'No patient is linked to this request yet.'}
                      </Alert>
                    )}

                    {needsAmbulance && canAssign && (
                      <Box>
                        <Divider sx={{ mb: 1.5 }} />
                        <Typography variant="subtitle2">Available ambulances (nearest first)</Typography>
                        {available.length === 0 ? (
                          <Alert severity="warning" sx={{ mt: 1 }}>No ambulance can be dispatched right now ({fleetEligible.length} ready in the fleet). Check drivers, availability and provider approval.</Alert>
                        ) : (
                          <>
                            {hospitalAvailable.length > 0 && <><Typography variant="caption" color="text.secondary">Hospital ambulances</Typography><List dense>{hospitalAvailable.map(ambulanceRow)}</List></>}
                            {externalAvailable.length > 0 && <><Typography variant="caption" color="text.secondary">External providers (approved)</Typography><List dense>{externalAvailable.map(ambulanceRow)}</List></>}
                          </>
                        )}
                      </Box>
                    )}

                    {detail?.history && (<><Divider /><Typography variant="subtitle2">History</Typography>
                      <RequestStatusTimeline status={view.status} events={detail.history.filter((h) => REQUEST_FLOW.includes(h.toStatus as never) || h.toStatus === 'Cancelled' || h.toStatus === 'Rejected').map((h) => ({ status: h.toStatus as DispatchRequest['status'], at: h.changedAt }))} /></>)}
                  </Stack>
                </CardContent>
              </Card>
            )}

            {canAssign && active.length > 0 && (
              <Card variant="outlined" sx={{ mt: 2 }}><CardContent>
                <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>Active assignments ({active.length})</Typography>
                <List dense>
                  {active.map((a) => (
                    <ListItem key={a.id} divider disableGutters>
                      <ListItemText
                        primary={<Stack direction="row" spacing={1} alignItems="center"><strong>{a.vehicleNumber}</strong><span>{a.requestNumber}</span><AssignmentStatusChip status={a.status} />{a.pendingConfirmation && <Chip size="small" color="warning" label={a.pendingConfirmation === 'Pickup' ? 'Confirm pick-up' : 'Confirm handover'} />}</Stack>}
                        secondary={`${a.driverName ?? ''}${a.location ? ` - GPS ${formatAgo(now - Date.parse(a.location.updatedAt))}` : ''}${a.arrivalMethod === 'Auto' ? ' - arrival detected by GPS' : a.arrivalMethod === 'Manual' ? ' - arrival marked by the driver' : ''}`}
                      />
                    </ListItem>
                  ))}
                </List>
              </CardContent></Card>
            )}
            {canAssign && fleet.length > 0 && (
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                {fleet.map((a) => <Chip key={a.id} size="small" variant="outlined" label={`${a.vehicleNumber}: ${a.status}`} icon={<span style={{ marginLeft: 6 }}><AmbulanceStatusChipDot status={a.status} /></span>} />)}
              </Stack>
            )}
          </Grid>
        </Grid>
      )}

      <Dialog open={reasonDialog !== null} onClose={() => setReasonDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>{reasonDialog?.kind === 'cancel' ? 'Cancel' : 'Reject'} request {reasonDialog?.request.requestNumber}</DialogTitle>
        <DialogContent dividers>
          {reasonDialog?.kind === 'cancel' && reasonDialog.request.activeAssignment && <Alert severity="warning" sx={{ mb: 2 }}>The assigned ambulance will be freed and its driver will stop tracking.</Alert>}
          <TextField fullWidth required multiline minRows={2} label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setReasonDialog(null)}>Back</Button>
          <Button variant="contained" color="error" disabled={!reason.trim()} onClick={() => void submitReason()}>Confirm</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={linkOpen} onClose={() => setLinkOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Link a patient to {selected?.requestNumber}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            {canRegisterEmergency && (
              <Box>
                <Button variant="contained" color="error" startIcon={<UserPlus size={18} />} onClick={() => setEmergencyOpen(true)}>Register new emergency patient</Button>
                <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 0.5 }}>Uses the normal emergency registration, then links the new patient here.</Typography>
              </Box>
            )}
            {canSearchPatients ? (
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>Or link an existing patient (avoids duplicate records)</Typography>
                <Stack direction="row" spacing={1}>
                  <TextField size="small" fullWidth label="Search name, patient ID or phone" value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void searchPatients(); }} />
                  <Button variant="outlined" onClick={() => void searchPatients()} disabled={searching || !patientSearch.trim()}>Search</Button>
                </Stack>
                <List dense aria-label="Patient search results">
                  {patientResults.map((p) => (
                    <ListItem key={p.id} divider disableGutters secondaryAction={<Button size="small" variant="contained" onClick={() => void linkPatient(p.id)}>Link</Button>}>
                      <ListItemText primary={`${p.firstName} ${p.lastName}`} secondary={p.patientNumber} />
                    </ListItem>
                  ))}
                </List>
              </Box>
            ) : <Alert severity="info">Searching existing patients needs the patient-read permission.</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}><Button onClick={() => setLinkOpen(false)}>Close</Button></DialogActions>
      </Dialog>

      <EmergencyRegistrationDialog
        open={emergencyOpen}
        onClose={() => setEmergencyOpen(false)}
        initialNotes={selected ? `Arrived by ambulance ${selected.requestNumber}` : undefined}
        onRegistered={(result) => { setEmergencyOpen(false); void linkPatient(result.patientId); }}
      />
    </>
  );
}

function AmbulanceStatusChipDot({ status }: { status: Ambulance['status'] }) {
  const color = { Available: '#2e7d32', Reserved: '#0288d1', Dispatched: '#1565c0', OnTrip: '#ed6c02', OutOfService: '#9e9e9e' }[status];
  return <span aria-hidden style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: color }} />;
}
// keep the status chip import used for consumers that render it elsewhere
export { AmbulanceStatusChip };

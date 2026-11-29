import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, AppBar, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack,
  TextField, Toolbar, Typography,
} from '@mui/material';
import { LogOut, Navigation, Phone } from 'lucide-react';
import { AmbulanceMap } from '../components/AmbulanceMap';
import type { MapMarker } from '../components/AmbulanceMarker';
import { AssignmentStatusChip, ambulanceErrorMessage } from '../components/AmbulanceStatusChip';
import { GpsStatusIndicator } from '../components/GpsStatusIndicator';
import { TripProgress } from '../components/TripProgress';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { useAmbulanceGps } from '../hooks/useAmbulanceGps';
import { ambulanceService } from '../services/ambulanceService';
import { ambulanceTypeLabel, emergencyTypeText, type DriverAssignment, type DriverLocationResult, type GpsFix } from '../types/ambulance';
import { deriveDriverStage, isAccuracyPoor, manualArrivalReason, type DriverStage } from '../utils/driverWorkflow';
import { buildTripTimeline, factsFromDriver } from '../utils/tripTimeline';

const POLL_MS = 8_000;
const DEFAULT_MAX_ACCURACY_METERS = 50;
/** The manual arrival button is switched off above this speed: nobody should be tapping a phone while the ambulance is moving. */
const MOVING_KMH = 10;

/** What is happening now, in the driver's words. */
const STAGE_TEXT: Record<DriverStage, { title: string; hint: string } | null> = {
  none: null,
  accept: { title: 'New emergency assignment', hint: 'Accept to start the trip. GPS tracking starts automatically.' },
  start: { title: 'Assignment accepted', hint: 'Start the trip to begin GPS tracking.' },
  'to-pickup': { title: 'Heading to the patient', hint: 'Your arrival is detected automatically from GPS. Nothing to press.' },
  'confirm-pickup': { title: 'You are at the patient', hint: 'Load the patient, then confirm. Dispatch can also confirm for you.' },
  'to-hospital': { title: 'Heading to the hospital', hint: 'Your arrival is detected automatically from GPS. Nothing to press.' },
  'confirm-handover': { title: 'You are at the hospital', hint: 'Hand the patient over to the hospital staff, then confirm. The hospital can also confirm for you.' },
};

/** The driver's mobile website. Works only on the signed-in driver's OWN assignment (the server decides; no id is ever sent). */
export function AmbulanceDriverPage() {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const [assignment, setAssignment] = useState<DriverAssignment | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [endedMessage, setEndedMessage] = useState('');
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);
  const hadAssignment = useRef(false);        // did we show an assignment that has now disappeared?
  const endExpected = useRef(false);          // set when the driver themself finishes or declines

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await ambulanceService.getMyAssignment(signal);
      if (signal?.aborted) return;
      if (next === null && hadAssignment.current && !endExpected.current) {
        setEndedMessage('This assignment is no longer active. The dispatcher may have cancelled or changed it.');
      }
      if (next !== null) { setEndedMessage(''); endExpected.current = false; }
      hadAssignment.current = next !== null;
      setAssignment(next);
      setLoadError('');
    } catch (requestError) {
      if (!signal?.aborted) setLoadError(ambulanceErrorMessage(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load]);

  const trackingActive = Boolean(assignment?.trackingRequired);

  const gps = useAmbulanceGps({
    active: trackingActive,
    send: async (fix: GpsFix): Promise<DriverLocationResult> => {
      const result = await ambulanceService.sendLocation({
        latitude: fix.latitude, longitude: fix.longitude, accuracyMeters: fix.accuracyMeters, speedKmh: fix.speedKmh, heading: fix.heading,
        clientTimestamp: new Date(fix.timestamp).toISOString(),
      });
      // The SERVER decided that the ambulance has arrived: refresh once so the right button appears immediately.
      if (result.arrivalEvent) {
        notify(result.arrivalEvent === 'ArrivedAtPickup'
          ? 'Arrival at the patient detected. Confirm when the patient is on board.'
          : 'Arrival at the hospital detected. Confirm when the patient is handed over.', 'success');
        void load();
      }
      return result;
    },
  });

  // Ask the screen to stay on while tracking (the browser may pause GPS when the screen sleeps). Best effort only.
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (!trackingActive || !nav.wakeLock) return undefined;
    let cancelled = false;
    nav.wakeLock.request('screen').then((lock) => { if (cancelled) void lock.release(); else wakeLock.current = lock; }).catch(() => undefined);
    return () => { cancelled = true; void wakeLock.current?.release(); wakeLock.current = null; };
  }, [trackingActive]);

  const act = async (action: () => Promise<DriverAssignment | null>, success: string, endsAssignment = false) => {
    if (busy) return;
    setBusy(true);
    if (endsAssignment) endExpected.current = true;
    try {
      const next = await action();
      hadAssignment.current = next !== null;
      setAssignment(next);
      notify(success, 'success');
    } catch (requestError) {
      endExpected.current = false;
      notify(ambulanceErrorMessage(requestError), 'error');
      await load();                              // the dispatcher may have cancelled: show the real state
    } finally {
      setBusy(false);
    }
  };

  const stage = deriveDriverStage(assignment);
  const maxAccuracy = assignment?.maxAccuracyMeters ?? DEFAULT_MAX_ACCURACY_METERS;
  const hospital = assignment && assignment.hospitalLatitude != null && assignment.hospitalLongitude != null
    ? { latitude: assignment.hospitalLatitude, longitude: assignment.hospitalLongitude, name: assignment.hospitalName || 'Hospital' }
    : null;
  const toHospital = stage === 'to-hospital' || stage === 'confirm-handover';
  const target = assignment ? (toHospital ? hospital : { latitude: assignment.latitude, longitude: assignment.longitude }) : null;

  const markers: MapMarker[] = [];
  if (assignment) {
    markers.push({ id: 'scene', kind: 'incident', position: [assignment.latitude, assignment.longitude], label: assignment.requestNumber, detail: assignment.address });
    if (hospital) markers.push({ id: 'hospital', kind: 'hospital', position: [hospital.latitude, hospital.longitude], label: hospital.name });
    if (gps.lastFix) markers.push({ id: 'me', kind: 'ambulance', position: [gps.lastFix.latitude, gps.lastFix.longitude], label: 'You', stale: gps.state === 'stale' });
  }
  const navigationUrl = target ? `https://www.google.com/maps/dir/?api=1&destination=${target.latitude},${target.longitude}&travelmode=driving` : '';

  const autoDetect = stage === 'to-hospital' ? Boolean(assignment?.autoHospitalArrival) : assignment?.autoPickupArrival !== false;
  const manualReason = manualArrivalReason({
    stage, trackingState: gps.state, fix: gps.lastFix, target, autoDetect, maxAccuracyMeters: maxAccuracy,
  });
  const poorAccuracy = trackingActive && isAccuracyPoor(gps.lastFix, maxAccuracy);

  const big = { minHeight: 64, fontSize: '1.15rem', fontWeight: 600 } as const;
  const action = () => {
    switch (stage) {
      case 'accept':
        return (
          <Stack spacing={1.5}>
            <Button size="large" variant="contained" color="success" sx={big} disabled={busy} onClick={() => void act(() => ambulanceService.acceptAssignment(), 'Assignment accepted. GPS tracking started.')}>Accept assignment</Button>
            <Button size="large" variant="outlined" color="error" sx={{ minHeight: 48 }} disabled={busy} onClick={() => setDeclineOpen(true)}>Decline</Button>
          </Stack>
        );
      case 'start':
        return (
          <Stack spacing={1.5}>
            <Button size="large" variant="contained" sx={big} disabled={busy} onClick={() => void act(() => ambulanceService.startTrip(), 'Trip started. Keep this page open.')}>Start trip</Button>
            <Button size="small" color="error" disabled={busy} onClick={() => setDeclineOpen(true)}>Cannot go - decline</Button>
          </Stack>
        );
      case 'confirm-pickup':
        return <Button size="large" variant="contained" sx={big} disabled={busy} onClick={() => void act(() => ambulanceService.markPatientPickedUp(), 'Patient pick-up confirmed.')}>Confirm patient picked up</Button>;
      case 'confirm-handover':
        return <Button size="large" variant="contained" color="success" sx={big} disabled={busy} onClick={() => void act(() => ambulanceService.completeTrip(), 'Patient handed over. Trip completed.', true)}>Confirm patient handover</Button>;
      default:
        return null;
    }
  };

  const travelling = stage === 'to-pickup' || stage === 'to-hospital';
  const moving = (gps.lastFix?.speedKmh ?? 0) > MOVING_KMH;
  const manualArrival = () => {
    const atHospital = stage === 'to-hospital';
    return (
      <Button color={manualReason ? 'inherit' : 'primary'} size="small" disabled={busy || moving} sx={{ minHeight: 40, whiteSpace: 'nowrap' }}
        onClick={() => void act(() => (atHospital ? ambulanceService.markHospitalArrived() : ambulanceService.markArrived()), atHospital ? 'Arrival at the hospital recorded.' : 'Arrival at the patient recorded.')}>
        {atHospital ? 'I am at the hospital' : 'I am at the patient'}
      </Button>
    );
  };

  /** The manual fallback: GPS normally records the arrival, so the button is quiet unless GPS cannot do it, and never usable while moving. */
  const fallback = () => {
    if (!travelling) return null;
    if (manualReason) {
      return <Alert severity="warning" action={manualArrival()}>{manualReason}{moving ? ' Stop the vehicle to use the button.' : ''}</Alert>;
    }
    return (
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="caption" color="text.secondary">
          GPS records your arrival automatically. Use this only if it does not.{moving ? ' (Available when you stop.)' : ''}
        </Typography>
        {manualArrival()}
      </Stack>
    );
  };

  const stageText = STAGE_TEXT[stage];

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="static" color="primary" elevation={0}>
        <Toolbar sx={{ gap: 1 }}>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>Ambulance driver</Typography>
          <Typography variant="body2" sx={{ display: { xs: 'none', sm: 'block' } }}>{user?.firstName} {user?.lastName}</Typography>
          <Button color="inherit" size="small" startIcon={<LogOut size={16} />} onClick={() => void logout()}>Sign out</Button>
        </Toolbar>
      </AppBar>

      <Box sx={{ maxWidth: 560, mx: 'auto', p: 2 }}>
        {loading ? <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box> : (
          <Stack spacing={2}>
            {loadError && <Alert severity="error">{loadError}</Alert>}
            {endedMessage && <Alert severity="info">{endedMessage}</Alert>}
            {!assignment ? (
              <Card variant="outlined"><CardContent>
                <Typography variant="h6">No active assignment</Typography>
                <Typography color="text.secondary">Keep this page open. A new assignment appears here automatically.</Typography>
              </CardContent></Card>
            ) : (
              <>
                {stageText && (
                  <Card variant="outlined" sx={{ borderColor: 'primary.main', borderWidth: 2 }}><CardContent>
                    <Typography variant="h5" component="p" data-testid="driver-stage">{stageText.title}</Typography>
                    <Typography color="text.secondary">{stageText.hint}</Typography>
                  </CardContent></Card>
                )}

                {action()}
                {fallback()}

                <Card variant="outlined"><CardContent>
                  <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Trip progress</Typography>
                  <TripProgress steps={buildTripTimeline(factsFromDriver(assignment))} dense />
                </CardContent></Card>

                <Card variant="outlined"><CardContent>
                  <Stack spacing={1.25}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography variant="h6" component="h2" data-testid="driver-request">{assignment.requestNumber}</Typography>
                      <AssignmentStatusChip status={assignment.status} />
                      <Chip size="small" variant="outlined" label={`${assignment.vehicleNumber} - ${ambulanceTypeLabel(assignment.ambulanceType)}`} />
                    </Stack>
                    <Typography variant="body1"><strong>{emergencyTypeText(assignment.emergencyType)}</strong> - {assignment.injuredCount} injured</Typography>
                    <Box>
                      <Typography variant="caption" color="text.secondary">Pickup</Typography>
                      <Typography variant="body2" data-testid="driver-pickup">{assignment.address}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary">Destination hospital</Typography>
                      <Typography variant="body2" data-testid="driver-hospital">{assignment.hospitalName || (hospital ? 'Hospital' : 'Not set up - confirm arrival manually')}</Typography>
                    </Box>
                    {assignment.description && <Typography variant="body2" color="text.secondary">{assignment.description}</Typography>}
                    {(assignment.requesterName || assignment.contactPhone) && (
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Phone size={16} />
                        <Typography variant="body2">{assignment.requesterName ?? 'Caller'}</Typography>
                        {assignment.contactPhone && <Link href={`tel:${assignment.contactPhone}`}>{assignment.contactPhone}</Link>}
                      </Stack>
                    )}
                    {navigationUrl && (
                      <Button variant="outlined" startIcon={<Navigation size={18} />} component="a" href={navigationUrl} target="_blank" rel="noopener noreferrer" sx={{ minHeight: 48 }}>
                        {toHospital ? 'Navigate to the hospital' : 'Navigate to the accident'}
                      </Button>
                    )}
                  </Stack>
                </CardContent></Card>

                <Card variant="outlined"><CardContent>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>GPS tracking</Typography>
                  {trackingActive ? (
                    <Stack spacing={1.5}>
                      <GpsStatusIndicator state={gps.state} lastUpdate={gps.lastFixAt} online={gps.online} backgrounded={gps.backgrounded} message={gps.message} />
                      {!gps.online && (
                        <Alert severity="warning">
                          No internet connection. Dispatch cannot see your position and automatic arrival cannot be recorded. Tracking resumes when you are back online.
                        </Alert>
                      )}
                      {poorAccuracy && (
                        <Alert severity="warning">
                          GPS accuracy is low{gps.lastFix?.accuracyMeters != null ? ` (about ${Math.round(gps.lastFix.accuracyMeters)} m)` : ''}. Automatic arrival needs {maxAccuracy} m or better. Move to open sky or wait a moment.
                        </Alert>
                      )}
                      <Alert severity="info">Keep this page open and the screen on until the trip is completed. Tracking may stop if the browser is in the background.</Alert>
                    </Stack>
                  ) : (
                    <Typography variant="body2" color="text.secondary">Tracking starts when you accept the assignment and stops when the trip ends.</Typography>
                  )}
                </CardContent></Card>

                <AmbulanceMap markers={markers} fitToMarkers height={240} ariaLabel="Route map" />
              </>
            )}
          </Stack>
        )}
      </Box>

      <Dialog open={declineOpen} onClose={() => setDeclineOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Decline this assignment?</DialogTitle>
        <DialogContent dividers>
          <TextField fullWidth multiline minRows={2} label="Reason (optional)" value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setDeclineOpen(false)}>Back</Button>
          <Button color="error" variant="contained" disabled={busy}
            onClick={() => { setDeclineOpen(false); void act(() => ambulanceService.declineAssignment(declineReason.trim() || undefined), 'Assignment declined.', true); setDeclineReason(''); }}>
            Decline
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

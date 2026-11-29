import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Grid, Stack, TextField, Typography } from '@mui/material';
import { useLocation, useParams } from 'react-router-dom';
import { AmbulanceMap, type LatLng } from '../components/AmbulanceMap';
import type { MapMarker } from '../components/AmbulanceMarker';
import { GpsStatusIndicator } from '../components/GpsStatusIndicator';
import { PublicShell } from '../components/PublicShell';
import { RequestStatusTimeline } from '../components/RequestStatusTimeline';
import { ApiError } from '../services/apiClient';
import { ambulanceService } from '../services/ambulanceService';
import { startTrackingRealtime, type RealtimeState } from '../services/ambulanceRealtime';
import { useNow } from '../utils/time';
import { ambulanceTypeLabel, type PublicLocationUpdate, type PublicTracking, type TrackingState } from '../types/ambulance';

/** A position older than this is shown as out of date. */
const STALE_AFTER_MS = 30_000;
const POLL_MS = 15_000;
const FINAL: PublicTracking['status'][] = ['Completed', 'Cancelled', 'Rejected'];

/** The token lives in the URL fragment (#t=...): it is never sent to the server by the browser, so it is not logged. */
export function readTokenFromHash(hash: string): string {
  const match = /(?:^#|&)t=([^&]+)/.exec(hash);
  return match ? decodeURIComponent(match[1]) : '';
}

type LoadError = 'not-found' | 'rate-limited' | 'network' | null;

/** Public tracking: needs the request number AND the secret token from the tracking link. */
export function PublicAmbulanceTrackingPage() {
  const { requestNumber = '' } = useParams();
  const location = useLocation();
  const [token, setToken] = useState(() => readTokenFromHash(location.hash));
  const [manualToken, setManualToken] = useState('');
  const [data, setData] = useState<PublicTracking | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [error, setError] = useState<LoadError>(null);
  const [loading, setLoading] = useState(true);
  const [realtime, setRealtime] = useState<RealtimeState>('disconnected');
  const [arrivedBanner, setArrivedBanner] = useState(false);
  const closed = useRef(false);
  const now = useNow(1000);

  const apply = useCallback((view: PublicTracking) => {
    setData(view);
    setReceivedAt(Date.now());
    setError(null);
    closed.current = FINAL.includes(view.status);
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!token) return;
    try {
      apply(await ambulanceService.getPublicTracking(requestNumber, token, signal));
    } catch (requestError) {
      if (signal?.aborted) return;
      if (requestError instanceof ApiError && requestError.status === 404) setError('not-found');
      else if (requestError instanceof ApiError && requestError.status === 429) setError('rate-limited');
      else setError('network');
    } finally {
      setLoading(false);
    }
  }, [apply, requestNumber, token]);

  // initial load + fallback polling (also keeps working if SignalR is blocked by a proxy)
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    void load(controller.signal);
    const timer = window.setInterval(() => { if (!closed.current) void load(); }, POLL_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load, token]);

  // live updates
  useEffect(() => {
    if (!token) return undefined;
    const handle = startTrackingRealtime(requestNumber, token, {
      onTracking: apply,
      onLocation: (update: PublicLocationUpdate) => {
        setData((current) => current && {
          ...current,
          location: update.location,
          distanceKm: update.distanceKm,
          etaMinutes: update.etaMinutes,
          serverTime: update.serverTime,
          isTrackingActive: true,
        });
        setReceivedAt(Date.now());
      },
      onArrived: () => setArrivedBanner(true),
      onStateChange: setRealtime,
      onRefused: () => setRealtime('disconnected'),     // polling continues; a wrong token already shows "not found" via the REST call
    });
    return () => { void handle.stop(); };
  }, [apply, requestNumber, token]);

  // Skew-safe age: how old the position was when the server sent it, plus the time since we received it.
  const locationAgeMs = useMemo(() => {
    if (!data?.location) return null;
    return (Date.parse(data.serverTime) - Date.parse(data.location.updatedAt)) + (now - receivedAt);
  }, [data, now, receivedAt]);

  const trackingState: TrackingState = !data?.isTrackingActive || locationAgeMs === null
    ? 'inactive'
    : locationAgeMs > STALE_AFTER_MS ? 'stale' : 'live';
  const lastUpdateLocal = locationAgeMs === null ? null : now - locationAgeMs;

  const markers: MapMarker[] = [];
  if (data) {
    markers.push({ id: 'incident', kind: 'incident', position: [data.destination.latitude, data.destination.longitude], label: 'Accident location', detail: data.destination.address ?? undefined });
    if (data.location) {
      markers.push({
        id: 'ambulance', kind: 'ambulance', position: [data.location.latitude, data.location.longitude],
        label: data.vehicleNumber ?? 'Ambulance', detail: ambulanceTypeLabel(data.ambulanceType), stale: trackingState === 'stale',
      });
    }
  }
  const trail: LatLng[] = data?.trail.map((p) => [p.latitude, p.longitude]) ?? [];

  // ---- states without data
  if (!token) {
    return (
      <PublicShell title="Track your ambulance">
        <Card variant="outlined"><CardContent>
          <Stack spacing={2}>
            <Typography variant="h6">Open the tracking link you were given</Typography>
            <Alert severity="info">
              Tracking {requestNumber ? <strong>{requestNumber}</strong> : 'a request'} needs the secret tracking code that is part of your tracking link. The request number alone cannot open it.
            </Alert>
            <TextField label="Tracking code (from your link, after #t=)" value={manualToken} onChange={(e) => setManualToken(e.target.value)} fullWidth />
            <Button variant="contained" disabled={manualToken.trim().length < 20} onClick={() => setToken(manualToken.trim())}>Track</Button>
          </Stack>
        </CardContent></Card>
      </PublicShell>
    );
  }
  if (loading && !data) {
    return <PublicShell title="Track your ambulance"><Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box></PublicShell>;
  }
  if (!data) {
    return (
      <PublicShell title="Track your ambulance">
        <Alert severity={error === 'not-found' ? 'error' : 'warning'} role="alert">
          {error === 'not-found' && 'We could not find this request. Check that you opened the full tracking link you were given.'}
          {error === 'rate-limited' && 'Too many attempts. Please wait a minute and reload this page.'}
          {error === 'network' && 'We could not reach the server. Retrying automatically...'}
        </Alert>
      </PublicShell>
    );
  }

  return (
    <PublicShell title={`Ambulance ${data.requestNumber}`}>
      <Stack spacing={2.5}>
        {arrivedBanner && data.status === 'Arrived' && <Alert severity="success">The ambulance has arrived at the accident location.</Alert>}
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="h5" component="h2" data-testid="status-label">{data.statusLabel}</Typography>
                <Chip size="small" variant="outlined" label={realtime === 'connected' ? 'Live updates on' : realtime === 'reconnecting' ? 'Reconnecting...' : `Refreshing every ${POLL_MS / 1000} s`}
                  color={realtime === 'connected' ? 'success' : 'default'} />
              </Stack>
              {error === 'network' && <Alert severity="warning">Connection problem - showing the last information we received.</Alert>}
              <Grid container spacing={2}>
                <Grid item xs={6} sm={3}><Typography variant="caption" color="text.secondary">Request</Typography><Typography fontWeight={600}>{data.requestNumber}</Typography></Grid>
                <Grid item xs={6} sm={3}><Typography variant="caption" color="text.secondary">Ambulance</Typography><Typography fontWeight={600} data-testid="vehicle">{data.vehicleNumber ?? 'Not assigned yet'}</Typography></Grid>
                <Grid item xs={6} sm={3}><Typography variant="caption" color="text.secondary">Type</Typography><Typography fontWeight={600}>{data.ambulanceType ? ambulanceTypeLabel(data.ambulanceType) : '-'}</Typography></Grid>
                <Grid item xs={6} sm={3}><Typography variant="caption" color="text.secondary">Assignment</Typography><Typography fontWeight={600}>{data.assignmentStatusLabel ?? '-'}</Typography></Grid>
              </Grid>
              {data.etaMinutes !== null && data.distanceKm !== null && trackingState !== 'stale' && (
                <Alert severity="info" icon={false}>
                  About <strong>{data.etaMinutes} min</strong> away ({data.distanceKm.toFixed(1)} km in a straight line). This is only an estimate.
                </Alert>
              )}
              <GpsStatusIndicator state={trackingState} lastUpdate={lastUpdateLocal} variant="public" />
            </Stack>
          </CardContent>
        </Card>

        <AmbulanceMap
          markers={markers}
          trail={trail}
          fitToMarkers
          center={[data.destination.latitude, data.destination.longitude]}
          zoom={15}
          height={360}
          ariaLabel="Ambulance tracking map"
        />
        <Typography variant="caption" color="text.secondary">Accident location: {data.destination.address ?? `${data.destination.latitude.toFixed(5)}, ${data.destination.longitude.toFixed(5)}`}</Typography>

        <Card variant="outlined"><CardContent>
          <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>Progress</Typography>
          <RequestStatusTimeline status={data.status} events={data.timeline} />
        </CardContent></Card>
      </Stack>
    </PublicShell>
  );
}

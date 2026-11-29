import { Alert, Box, Chip, Stack, Typography } from '@mui/material';
import type { TrackingState } from '../types/ambulance';
import { formatAgo, useNow } from '../utils/time';

interface Props {
  state: TrackingState;
  /** Epoch ms of the last position update (local clock). */
  lastUpdate: number | null;
  online?: boolean;
  /** The tab is hidden, so the browser may pause GPS. */
  backgrounded?: boolean;
  message?: string | null;
  /** "driver" shows instructions; "public" only states the facts. */
  variant?: 'driver' | 'public';
}

const LABELS: Record<TrackingState, { text: string; color: 'success' | 'warning' | 'error' | 'default' | 'info' }> = {
  inactive: { text: 'Tracking not active', color: 'default' },
  starting: { text: 'Waiting for GPS...', color: 'info' },
  live: { text: 'Live', color: 'success' },
  stale: { text: 'Location out of date', color: 'warning' },
  'not-delivering': { text: 'Location not reaching the hospital', color: 'error' },
  offline: { text: 'Offline', color: 'error' },
  denied: { text: 'Location permission denied', color: 'error' },
  unavailable: { text: 'GPS unavailable', color: 'error' },
};

/** Never says "Live" unless the position is fresh: a stale or undelivered position is always called out. */
export function GpsStatusIndicator({ state, lastUpdate, online, backgrounded, message, variant = 'driver' }: Props) {
  const now = useNow(1000);
  const label = LABELS[state];
  const showAge = lastUpdate !== null && state !== 'inactive';

  return (
    <Stack spacing={1} aria-live="polite">
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Chip size="small" color={label.color} label={label.text} data-testid="gps-state" data-state={state} />
        {online !== undefined && (
          <Chip size="small" variant="outlined" color={online ? 'success' : 'error'} label={online ? 'Internet connected' : 'No internet'} />
        )}
        {showAge && (
          <Typography variant="caption" color="text.secondary">Last update {formatAgo(now - lastUpdate)}</Typography>
        )}
        {state === 'inactive' && lastUpdate === null && variant === 'public' && (
          <Typography variant="caption" color="text.secondary">No live position yet.</Typography>
        )}
      </Stack>

      {state === 'stale' && variant === 'driver' && (
        <Alert severity="warning">No new GPS position for a while. The hospital and the public tracking page show your last known position as OUT OF DATE.</Alert>
      )}
      {state === 'stale' && variant === 'public' && (
        <Alert severity="warning">The ambulance position has not updated recently. The location shown may be out of date.</Alert>
      )}
      {state === 'denied' && <Alert severity="error">{message ?? 'Location permission was denied. Allow location for this site and reload.'}</Alert>}
      {state === 'unavailable' && <Alert severity="error">{message ?? 'GPS is unavailable on this device.'}</Alert>}
      {state === 'offline' && variant === 'driver' && <Alert severity="error">You are offline. Tracking resumes automatically when the connection returns.</Alert>}
      {state === 'not-delivering' && <Alert severity="error">{message ?? 'Your location cannot be sent to the hospital. Check your connection.'}</Alert>}
      {backgrounded && variant === 'driver' && (
        <Alert severity="warning">This page is in the background. Browsers can pause GPS tracking - keep this page open and the screen on during the trip.</Alert>
      )}
      {variant === 'driver' && state !== 'inactive' && !backgrounded && state !== 'denied' && state !== 'unavailable' && message && state !== 'not-delivering' && (
        <Box><Typography variant="caption" color="text.secondary">{message}</Typography></Box>
      )}
    </Stack>
  );
}

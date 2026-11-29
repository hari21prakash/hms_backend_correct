import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { Crosshair } from 'lucide-react';
import { AmbulanceMap, type LatLng } from './AmbulanceMap';
import type { MapMarker } from './AmbulanceMarker';

export interface PickedLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  source: 'gps' | 'map';
}

type GeoState = 'idle' | 'locating' | 'granted' | 'denied' | 'unavailable' | 'timeout' | 'unsupported';

interface Props {
  value: PickedLocation | null;
  onChange: (location: PickedLocation) => void;
  disabled?: boolean;
}

/**
 * Location for a public emergency request. GPS is OPTIONAL: if permission is denied or GPS fails, the person simply taps the
 * map. Either way the chosen point is shown on the map and can be corrected by tapping elsewhere.
 */
export function LocationPicker({ value, onChange, disabled }: Props) {
  const [geoState, setGeoState] = useState<GeoState>('idle');

  const locate = () => {
    if (!navigator.geolocation) {
      setGeoState('unsupported');
      return;
    }
    setGeoState('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeoState('granted');
        onChange({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyMeters: position.coords.accuracy, source: 'gps' });
      },
      (error) => setGeoState(error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  const markers: MapMarker[] = value
    ? [{ id: 'selected', kind: 'selected', position: [value.latitude, value.longitude], label: 'Accident location', detail: value.source === 'gps' ? 'From your device GPS' : 'Chosen on the map' }]
    : [];
  const center: LatLng | undefined = value ? [value.latitude, value.longitude] : undefined;

  return (
    <Stack spacing={1.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
        <Button
          variant="contained"
          color="error"
          onClick={locate}
          disabled={disabled || geoState === 'locating'}
          startIcon={geoState === 'locating' ? <CircularProgress size={16} color="inherit" /> : <Crosshair size={18} />}
        >
          {geoState === 'locating' ? 'Finding your location...' : 'Get my current location'}
        </Button>
        <Typography variant="body2" color="text.secondary">
          or tap the map to mark exactly where the accident happened.
        </Typography>
      </Stack>

      {geoState === 'denied' && (
        <Alert severity="info">
          {typeof window !== 'undefined' && window.isSecureContext === false
            ? 'GPS needs a secure (https) connection and is not available on this page. That is fine - tap the map to choose the accident location instead.'
            : 'Location permission was denied. That is fine - tap the map to choose the accident location instead.'}
        </Alert>
      )}
      {(geoState === 'unavailable' || geoState === 'timeout') && (
        <Alert severity="info">We could not get a GPS position{geoState === 'timeout' ? ' in time' : ''}. Tap the map to choose the location instead.</Alert>
      )}
      {geoState === 'unsupported' && (
        <Alert severity="info">This browser cannot provide GPS. Tap the map to choose the accident location instead.</Alert>
      )}

      <AmbulanceMap
        markers={markers}
        center={center}
        zoom={value ? 16 : undefined}
        onSelectPoint={disabled ? undefined : (latitude, longitude) => onChange({ latitude, longitude, source: 'map' })}
        height={320}
        ariaLabel="Accident location map"
      />

      <Box aria-live="polite">
        {value ? (
          <Typography variant="body2">
            Selected: <strong>{value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}</strong>
            {value.source === 'gps' && value.accuracyMeters != null ? ` (GPS accuracy about ${Math.round(value.accuracyMeters)} m)` : ''}
          </Typography>
        ) : (
          <Typography variant="body2" color="text.secondary">No location selected yet.</Typography>
        )}
      </Box>
    </Stack>
  );
}

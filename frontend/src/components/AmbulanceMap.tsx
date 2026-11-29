import { useEffect } from 'react';
import { MapContainer, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Box } from '@mui/material';
import { AmbulanceMarker, type MapMarker } from './AmbulanceMarker';

export type LatLng = [number, number];

/** Shown until a real position is known: the whole of India. Staff/booking pages replace it as soon as they have one. */
export const DEFAULT_MAP_CENTER: LatLng = [22.5, 79.0];
export const DEFAULT_MAP_ZOOM = 5;

interface Props {
  markers?: MapMarker[];
  /** Past positions of the ambulance (a polyline). */
  trail?: LatLng[];
  center?: LatLng;
  zoom?: number;
  /** Called when the user taps/clicks the map (manual location selection). */
  onSelectPoint?: (latitude: number, longitude: number) => void;
  /** Re-fit the view to the markers whenever they change. */
  fitToMarkers?: boolean;
  height?: number | string;
  ariaLabel?: string;
}

function ClickHandler({ onSelectPoint }: { onSelectPoint: (latitude: number, longitude: number) => void }) {
  useMapEvents({ click: (event) => onSelectPoint(event.latlng.lat, event.latlng.lng) });
  return null;
}

function ViewController({ markers, center, zoom, fit }: { markers: MapMarker[]; center?: LatLng; zoom?: number; fit: boolean }) {
  const map = useMap();
  const signature = markers.map((m) => `${m.position[0].toFixed(5)},${m.position[1].toFixed(5)}`).join('|');
  useEffect(() => {
    if (fit && markers.length > 1) {
      map.fitBounds(L.latLngBounds(markers.map((m) => m.position)), { padding: [40, 40], maxZoom: 15 });
    } else if (fit && markers.length === 1) {
      map.setView(markers[0].position, Math.max(map.getZoom(), 14));
    } else if (center) {
      map.setView(center, zoom ?? map.getZoom());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, fit, center?.[0], center?.[1], zoom, map]);
  return null;
}

/** OpenStreetMap through Leaflet. The attribution is required by the OSM tile usage policy and must stay visible. */
export function AmbulanceMap({ markers = [], trail, center, zoom, onSelectPoint, fitToMarkers = false, height = 360, ariaLabel = 'Map' }: Props) {
  return (
    <Box
      role="region"
      aria-label={ariaLabel}
      sx={{ height, width: '100%', borderRadius: 1, overflow: 'hidden', border: 1, borderColor: 'divider', '& .leaflet-container': { height: '100%', width: '100%', cursor: onSelectPoint ? 'crosshair' : 'grab' } }}
    >
      <MapContainer center={center ?? DEFAULT_MAP_CENTER} zoom={zoom ?? DEFAULT_MAP_ZOOM} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        {onSelectPoint && <ClickHandler onSelectPoint={onSelectPoint} />}
        <ViewController markers={markers} center={center} zoom={zoom} fit={fitToMarkers} />
        {trail && trail.length > 1 && <Polyline positions={trail} pathOptions={{ color: '#1565c0', weight: 4, opacity: 0.7 }} />}
        {markers.map((marker) => <AmbulanceMarker key={marker.id} marker={marker} />)}
      </MapContainer>
    </Box>
  );
}

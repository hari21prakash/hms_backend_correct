import L from 'leaflet';
import { Marker, Popup } from 'react-leaflet';

export type MarkerKind = 'ambulance' | 'incident' | 'hospital' | 'selected';

export interface MapMarker {
  id: string;
  kind: MarkerKind;
  position: [number, number];
  label: string;
  detail?: string;
  /** Ambulance markers: the last GPS fix is old, so the marker is greyed out and never looks "live". */
  stale?: boolean;
  highlighted?: boolean;
}

const GLYPHS: Record<MarkerKind, string> = { ambulance: '🚑', incident: '🚨', hospital: '🏥', selected: '📍' };

/** Self-contained icon (no image files), so it works under any bundler and any base path. */
export function markerIcon(kind: MarkerKind, options: { stale?: boolean; highlighted?: boolean } = {}): L.DivIcon {
  const border = options.stale ? '#9e9e9e' : kind === 'incident' ? '#d32f2f' : kind === 'ambulance' ? '#1565c0' : '#455a64';
  const size = options.highlighted ? 42 : 34;
  const opacity = options.stale ? 0.55 : 1;
  return L.divIcon({
    className: 'hms-map-marker',
    html:
      `<div style="width:${size}px;height:${size}px;border-radius:50%;background:#fff;border:3px solid ${border};` +
      `display:flex;align-items:center;justify-content:center;font-size:${Math.round(size * 0.55)}px;` +
      `box-shadow:0 1px 5px rgba(0,0,0,.45);opacity:${opacity}">${GLYPHS[kind]}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

export function AmbulanceMarker({ marker }: { marker: MapMarker }) {
  return (
    <Marker
      position={marker.position}
      icon={markerIcon(marker.kind, { stale: marker.stale, highlighted: marker.highlighted })}
      zIndexOffset={marker.kind === 'ambulance' ? 1000 : marker.highlighted ? 500 : 0}
    >
      <Popup>
        <strong>{marker.label}</strong>
        {marker.detail && <div>{marker.detail}</div>}
        {marker.stale && <div style={{ color: '#b71c1c' }}>Position is out of date</div>}
      </Popup>
    </Marker>
  );
}

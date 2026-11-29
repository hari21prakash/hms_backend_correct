import { useCallback, useEffect, useRef, useState } from 'react';
import type { DriverLocationResult, GpsFix, TrackingState } from '../types/ambulance';

/** Send roughly every 7 s: inside the 5-10 s window, and the server also throttles. */
export const GPS_SEND_INTERVAL_MS = 7_000;
/** A fix older than this is "stale": we never present it as live. */
export const GPS_STALE_AFTER_MS = 20_000;
/** Consecutive failed uploads before we say the location is not reaching the hospital. */
const MAX_SEND_FAILURES = 3;

export interface GpsSnapshot {
  active: boolean;
  permission: 'unknown' | 'granted' | 'denied' | 'unavailable';
  online: boolean;
  lastFix: GpsFix | null;
  lastFixAt: number | null;       // local clock when the fix arrived
  lastDeliveredAt: number | null; // local clock of the last accepted upload
  consecutiveFailures: number;
}

/** Pure, so every rule can be unit tested: how honest is "live"? */
export function deriveTrackingState(snapshot: GpsSnapshot, now: number): TrackingState {
  if (!snapshot.active) return 'inactive';
  if (snapshot.permission === 'denied') return 'denied';
  if (snapshot.permission === 'unavailable') return 'unavailable';
  if (!snapshot.online) return 'offline';
  if (snapshot.lastFixAt === null) return 'starting';
  if (now - snapshot.lastFixAt > GPS_STALE_AFTER_MS) return 'stale';
  if (snapshot.consecutiveFailures >= MAX_SEND_FAILURES) return 'not-delivering';
  return 'live';
}

export interface UseAmbulanceGpsOptions {
  /** Track only while a trip is active; the watch is stopped the moment this turns false. */
  active: boolean;
  send: (fix: GpsFix) => Promise<DriverLocationResult>;
  intervalMs?: number;
}

export interface UseAmbulanceGps {
  state: TrackingState;
  lastFix: GpsFix | null;
  lastFixAt: number | null;
  lastDeliveredAt: number | null;
  online: boolean;
  /** True while the tab is hidden: browsers may pause GPS and timers, so the driver must keep the page open. */
  backgrounded: boolean;
  message: string | null;
}

function toFix(position: GeolocationPosition): GpsFix {
  const speed = position.coords.speed;
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
    speedKmh: speed !== null && Number.isFinite(speed) ? Math.round(speed * 3.6 * 10) / 10 : null,
    heading: position.coords.heading !== null && Number.isFinite(position.coords.heading) ? position.coords.heading : null,
    timestamp: position.timestamp || Date.now(),
  };
}

/**
 * Browser GPS for the ambulance driver (navigator.geolocation.watchPosition).
 * Handles: permission denied, GPS unavailable, going offline, stale fixes, a hidden/suspended tab, and failed uploads.
 */
export function useAmbulanceGps({ active, send, intervalMs = GPS_SEND_INTERVAL_MS }: UseAmbulanceGpsOptions): UseAmbulanceGps {
  const [permission, setPermission] = useState<GpsSnapshot['permission']>('unknown');
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [lastFix, setLastFix] = useState<GpsFix | null>(null);
  const [lastFixAt, setLastFixAt] = useState<number | null>(null);
  const [lastDeliveredAt, setLastDeliveredAt] = useState<number | null>(null);
  const [failures, setFailures] = useState(0);
  const [backgrounded, setBackgrounded] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [watchGeneration, setWatchGeneration] = useState(0);

  const sendRef = useRef(send);
  sendRef.current = send;
  const fixRef = useRef<GpsFix | null>(null);
  const sentFixRef = useRef<GpsFix | null>(null);
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const inFlightRef = useRef(false);

  // ---- network status
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // ---- a hidden tab may be suspended by the browser: warn, and restart the watch when the page is visible again
  useEffect(() => {
    if (!active) return undefined;
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      setBackgrounded(hidden);
      if (!hidden) setWatchGeneration((value) => value + 1);   // re-arm GPS after a possible suspension
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [active]);

  const upload = useCallback(async () => {
    const fix = fixRef.current;
    if (!fix || !onlineRef.current || inFlightRef.current) return;
    if (sentFixRef.current === fix && Date.now() - fix.timestamp < 1500) return;
    inFlightRef.current = true;
    try {
      const result = await sendRef.current(fix);
      sentFixRef.current = fix;
      // "throttled" still means the server is receiving us; only a hard failure counts against delivery.
      setLastDeliveredAt(Date.now());
      setFailures(0);
      if (!result.accepted && result.reason === 'stale') setMessage('The hospital ignored an old position. Waiting for a fresh GPS fix.');
      else setMessage(null);
    } catch {
      setFailures((value) => value + 1);
      setMessage('Your location could not be sent. Retrying...');
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  // ---- the GPS watch itself
  useEffect(() => {
    if (!active) {
      fixRef.current = null;
      sentFixRef.current = null;
      setLastFix(null);
      setLastFixAt(null);
      setLastDeliveredAt(null);
      setFailures(0);
      setMessage(null);
      return undefined;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermission('unavailable');
      setMessage('This browser or device cannot provide GPS location.');
      return undefined;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const fix = toFix(position);
        fixRef.current = fix;
        setPermission('granted');
        setLastFix(fix);
        setLastFixAt(Date.now());
        setMessage(null);
        if (sentFixRef.current === null) void upload();   // first fix: send at once so the map shows the ambulance quickly
      },
      (error) => {
        if (error.code === 1) {
          setPermission('denied');
          // Browsers refuse GPS on plain http (except localhost) and report it as "denied": say the real cause.
          setMessage(typeof window !== 'undefined' && window.isSecureContext === false
            ? 'GPS only works on a secure (https) connection. Open this site over https, or on localhost, then reload.'
            : 'Location permission was denied. Allow location for this site in the browser settings, then reload.');
        } else if (error.code === 2) {
          setPermission('unavailable');
          setMessage('Your position is unavailable. Check that GPS is switched on.');
        } else {
          // timeout: keep trying; the stale timer will flag it if no fix arrives
          setMessage('Waiting for a GPS fix...');
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [active, watchGeneration, upload]);

  // ---- periodic upload while active
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => void upload(), intervalMs);
    return () => window.clearInterval(timer);
  }, [active, intervalMs, upload]);

  // ---- send immediately when the connection returns
  useEffect(() => {
    if (active && online) void upload();
  }, [active, online, upload]);

  // ---- clock tick so "stale" is detected even when no new fixes arrive
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 2_000);
    return () => window.clearInterval(timer);
  }, [active]);

  const state = deriveTrackingState(
    { active, permission, online, lastFix, lastFixAt, lastDeliveredAt, consecutiveFailures: failures },
    now,
  );

  return { state, lastFix, lastFixAt, lastDeliveredAt, online, backgrounded: active && backgrounded, message };
}

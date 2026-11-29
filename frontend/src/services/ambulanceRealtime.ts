import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { env } from '../constants/env';
import { getAccessToken } from './apiClient';
import type {
  AmbulanceAvailabilityEvent, AmbulanceLocationEvent, DispatchAssignment, DispatchRequest, PublicLocationUpdate, PublicTracking,
} from '../types/ambulance';

export const TRACKING_HUB_PATH = '/hubs/ambulance-tracking';
export const DISPATCH_HUB_PATH = '/hubs/ambulance-dispatch';

/** The hubs live next to the API: http://host/api -> http://host/hubs/... */
export function ambulanceHubUrl(path: string, apiUrl: string = env.apiUrl): string {
  return `${apiUrl.replace(/\/api$/i, '')}${path}`;
}

export type RealtimeState = 'connected' | 'reconnecting' | 'disconnected';

export interface RealtimeHandle {
  stop: () => Promise<void>;
}

const RETRY_DELAYS = [0, 2000, 5000, 10000, 30000];

// ---------------------------------------------------------------------------------------------------------------------
// Public tracking: anonymous connection that may follow ONE request, proven by (requestNumber, token).
// ---------------------------------------------------------------------------------------------------------------------
export interface TrackingHandlers {
  onTracking: (view: PublicTracking) => void;
  onLocation: (update: PublicLocationUpdate) => void;
  onArrived: () => void;
  onStateChange: (state: RealtimeState) => void;
  /** The server refused the subscription (wrong token / unknown request / too many attempts). */
  onRefused: () => void;
}

export function startTrackingRealtime(requestNumber: string, token: string, handlers: TrackingHandlers): RealtimeHandle {
  let stopped = false;
  let retryTimer: number | undefined;

  const connection: HubConnection = new HubConnectionBuilder()
    .withUrl(ambulanceHubUrl(TRACKING_HUB_PATH))                 // anonymous: no access token is sent
    .withAutomaticReconnect(RETRY_DELAYS)
    .configureLogging(LogLevel.None)
    .build();

  const subscribe = async () => {
    try {
      await connection.invoke('Subscribe', requestNumber, token);
      handlers.onStateChange('connected');
    } catch {
      handlers.onRefused();
      handlers.onStateChange('disconnected');
    }
  };

  connection.on('trackingUpdated', (view: PublicTracking) => handlers.onTracking(view));
  connection.on('locationUpdated', (update: PublicLocationUpdate) => handlers.onLocation(update));
  connection.on('ambulanceArrived', () => handlers.onArrived());
  connection.onreconnecting(() => handlers.onStateChange('reconnecting'));
  // Group membership lives on the server connection: after a reconnect the subscription must be made again.
  connection.onreconnected(() => void subscribe());
  connection.onclose(() => {
    handlers.onStateChange('disconnected');
    scheduleRetry();
  });

  const connect = async () => {
    if (stopped || connection.state !== HubConnectionState.Disconnected) return;
    try {
      await connection.start();
      if (!stopped) await subscribe();
    } catch {
      handlers.onStateChange('disconnected');
      scheduleRetry();
    }
  };

  function scheduleRetry() {
    if (stopped) return;
    window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => void connect(), 15_000);
  }

  void connect();

  return {
    stop: async () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      try { await connection.stop(); } catch { /* already stopped */ }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Dispatch desk: authenticated staff connection. The server decides which groups (requests / live GPS) it may join.
// ---------------------------------------------------------------------------------------------------------------------
export interface DispatchHandlers {
  onRequestCreated: (request: DispatchRequest) => void;
  onRequestUpdated: (request: DispatchRequest) => void;
  onAssignmentUpdated: (assignment: DispatchAssignment) => void;
  onLocation: (event: AmbulanceLocationEvent) => void;
  onAvailability: (event: AmbulanceAvailabilityEvent) => void;
  onStateChange: (state: RealtimeState) => void;
}

export function startDispatchRealtime(handlers: DispatchHandlers): RealtimeHandle {
  let stopped = false;
  let retryTimer: number | undefined;

  const connection: HubConnection = new HubConnectionBuilder()
    .withUrl(ambulanceHubUrl(DISPATCH_HUB_PATH), { accessTokenFactory: () => getAccessToken() ?? '' })
    .withAutomaticReconnect(RETRY_DELAYS)
    .configureLogging(LogLevel.None)
    .build();

  connection.on('requestCreated', (r: DispatchRequest) => handlers.onRequestCreated(r));
  connection.on('requestUpdated', (r: DispatchRequest) => handlers.onRequestUpdated(r));
  connection.on('assignmentUpdated', (a: DispatchAssignment) => handlers.onAssignmentUpdated(a));
  connection.on('ambulanceLocation', (e: AmbulanceLocationEvent) => handlers.onLocation(e));
  connection.on('ambulanceAvailability', (e: AmbulanceAvailabilityEvent) => handlers.onAvailability(e));
  connection.onreconnecting(() => handlers.onStateChange('reconnecting'));
  connection.onreconnected(() => handlers.onStateChange('connected'));
  connection.onclose(() => {
    handlers.onStateChange('disconnected');
    scheduleRetry();
  });

  const connect = async () => {
    if (stopped || connection.state !== HubConnectionState.Disconnected) return;
    try {
      await connection.start();
      if (!stopped) handlers.onStateChange('connected');
    } catch {
      handlers.onStateChange('disconnected');
      scheduleRetry();
    }
  };

  function scheduleRetry() {
    if (stopped) return;
    window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => void connect(), 30_000);
  }

  void connect();

  return {
    stop: async () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      try { await connection.stop(); } catch { /* already stopped */ }
    },
  };
}

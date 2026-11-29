import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { env } from '../constants/env';
import { getAccessToken } from './apiClient';
import type { NotificationItem } from '../types/notifications';

/** The hub lives next to the API: http://host:5080/api  ->  http://host:5080/hubs/notifications */
export function notificationHubUrl(apiUrl: string = env.apiUrl): string {
  return `${apiUrl.replace(/\/api$/i, '')}/hubs/notifications`;
}

export const NOTIFICATION_EVENT = 'notificationReceived';

export interface RealtimeHandlers {
  onNotification: (item: NotificationItem) => void;
  onStateChange: (connected: boolean) => void;
}

export interface RealtimeConnection {
  stop: () => Promise<void>;
}

/**
 * Opens an authenticated SignalR connection for the signed-in user. The access token is read fresh on every
 * (re)connect. Returns a handle to stop it. Failure to connect is reported through onStateChange(false): callers keep
 * polling, so notifications still arrive when WebSockets/SignalR are unavailable.
 */
export function startNotificationRealtime(handlers: RealtimeHandlers): RealtimeConnection {
  let stopped = false;
  let retryTimer: number | undefined;

  const connection: HubConnection = new HubConnectionBuilder()
    .withUrl(notificationHubUrl(), { accessTokenFactory: () => getAccessToken() ?? '' })
    .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
    .configureLogging(LogLevel.None)
    .build();

  connection.on(NOTIFICATION_EVENT, (item: NotificationItem) => handlers.onNotification(item));
  connection.onreconnecting(() => handlers.onStateChange(false));
  connection.onreconnected(() => handlers.onStateChange(true));
  connection.onclose(() => {
    handlers.onStateChange(false);
    scheduleRetry();
  });

  const connect = async () => {
    if (stopped || connection.state !== HubConnectionState.Disconnected) return;
    try {
      await connection.start();
      if (!stopped) handlers.onStateChange(true);
    } catch {
      handlers.onStateChange(false);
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
      try {
        await connection.stop();
      } catch {
        /* already stopped */
      }
    },
  };
}

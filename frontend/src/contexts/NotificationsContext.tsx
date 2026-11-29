import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError, isRequestCancelled } from '../services/apiClient';
import { notificationsService } from '../services/notificationsService';
import { startNotificationRealtime, type RealtimeConnection } from '../services/notificationRealtime';
import type { NotificationItem } from '../types/notifications';

const RECENT_COUNT = 8;
/** While the real-time connection is down we poll quickly; while it is up a slow poll is only a safety net. */
export const POLL_INTERVAL_FALLBACK_MS = 30_000;
export const POLL_INTERVAL_CONNECTED_MS = 120_000;

export type NotificationEvent = { kind: 'received'; item: NotificationItem } | { kind: 'changed' };
type Listener = (event: NotificationEvent) => void;

interface NotificationsContextValue {
  /** False when the user may not read notifications (the context then does nothing). */
  enabled: boolean;
  unreadCount: number;
  recent: NotificationItem[];
  loading: boolean;
  error: string;
  /** 'live' = SignalR connected, 'polling' = fallback. */
  mode: 'live' | 'polling';
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  /** Pages subscribe to refresh themselves when something arrives or changes. */
  subscribe: (listener: Listener) => () => void;
}

const NotificationsContext = createContext<NotificationsContextValue | undefined>(undefined);

const messageOf = (error: unknown) => (error instanceof ApiError || error instanceof Error ? error.message : 'Notifications could not be loaded.');

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { notify } = useToast();
  const enabled = Boolean(user?.permissions?.includes('dashboard.read'));
  const userId = user?.id;

  const [unreadCount, setUnreadCount] = useState(0);
  const [recent, setRecent] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const listeners = useRef(new Set<Listener>());

  const emit = useCallback((event: NotificationEvent) => listeners.current.forEach((listener) => listener(event)), []);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const page = await notificationsService.getPage(1, RECENT_COUNT);
      setRecent(page.notifications);
      setUnreadCount(page.unreadCount);
      setError('');
    } catch (requestError) {
      if (!isRequestCancelled(requestError)) setError(messageOf(requestError));
    }
  }, [enabled]);

  // Initial load, and reset when the signed-in user changes (never show the previous user's notifications).
  useEffect(() => {
    setRecent([]);
    setUnreadCount(0);
    setError('');
    if (!enabled) return;
    setLoading(true);
    void refresh().finally(() => setLoading(false));
  }, [enabled, userId, refresh]);

  // Real-time delivery for this user only.
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let connection: RealtimeConnection | undefined = startNotificationRealtime({
      onStateChange: setLive,
      onNotification: (item) => {
        if (item.userId !== userId) return; // defence in depth: the server only ever sends our own
        setRecent((current) => [item, ...current.filter((existing) => existing.id !== item.id)].slice(0, RECENT_COUNT));
        if (!item.isRead) setUnreadCount((count) => count + 1);
        notify(item.title, 'info');
        emit({ kind: 'received', item });
      },
    });
    return () => {
      void connection?.stop();
      connection = undefined;
      setLive(false);
    };
  }, [enabled, userId, notify, emit]);

  // Polling: fast fallback when not live, slow safety net when live. Skipped while the tab is hidden.
  useEffect(() => {
    if (!enabled) return undefined;
    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      void refresh().then(() => emit({ kind: 'changed' }));
    };
    const timer = window.setInterval(tick, live ? POLL_INTERVAL_CONNECTED_MS : POLL_INTERVAL_FALLBACK_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [enabled, live, refresh, emit]);

  const markRead = useCallback(async (id: string) => {
    const wasUnread = recent.some((item) => item.id === id && !item.isRead);
    // Optimistic update, rolled back by a refresh if the server rejects it.
    setRecent((current) => current.map((item) => (item.id === id ? { ...item, isRead: true, readAt: item.readAt ?? new Date().toISOString() } : item)));
    if (wasUnread) setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await notificationsService.markAsRead(id);
      emit({ kind: 'changed' });
    } catch (requestError) {
      await refresh();
      throw requestError;
    }
  }, [recent, refresh, emit]);

  const markAllRead = useCallback(async () => {
    await notificationsService.markAllAsRead();
    setRecent((current) => current.map((item) => ({ ...item, isRead: true, readAt: item.readAt ?? new Date().toISOString() })));
    setUnreadCount(0);
    emit({ kind: 'changed' });
  }, [emit]);

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const value = useMemo<NotificationsContextValue>(
    () => ({ enabled, unreadCount, recent, loading, error, mode: live ? 'live' : 'polling', refresh, markRead, markAllRead, subscribe }),
    [enabled, unreadCount, recent, loading, error, live, refresh, markRead, markAllRead, subscribe],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error('useNotifications must be used within a NotificationsProvider.');
  return context;
}

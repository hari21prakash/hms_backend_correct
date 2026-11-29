import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CircularProgress, FormControl, InputLabel, List, ListItemButton, ListItemText, MenuItem, Paper, Select,
  TablePagination, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { CheckCheck, Inbox } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationsContext';
import { useToast } from '../hooks/useToast';
import { ApiError, isRequestCancelled } from '../services/apiClient';
import { notificationsService } from '../services/notificationsService';
import type { NotificationItem, NotificationPage, NotificationType } from '../types/notifications';
import { formatSafeDate } from '../utils/formatters';
import { NOTIFICATION_TYPES, NOTIFICATION_TYPE_LABELS, notificationTarget } from '../utils/notifications';

const PAGE_SIZE = 10;

const getErrorMessage = (error: unknown) => {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
};

export function NotificationsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const { unreadCount, markRead, markAllRead, subscribe, mode } = useNotifications();

  const [page, setPage] = useState<NotificationPage | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [type, setType] = useState<NotificationType | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    const current = ++requestId.current;
    try {
      const result = await notificationsService.getPage(pageIndex + 1, PAGE_SIZE, filter === 'unread', signal, type);
      if (current !== requestId.current) return;
      // Marking items read can leave the current page past the end: step back instead of showing an empty page.
      if (result.notifications.length === 0 && result.totalCount > 0 && pageIndex > 0) {
        setPageIndex(Math.max(0, Math.ceil(result.totalCount / PAGE_SIZE) - 1));
        return;
      }
      setPage(result);
      setError('');
    } catch (requestError) {
      if (isRequestCancelled(requestError) || current !== requestId.current) return;
      setError(getErrorMessage(requestError));
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [pageIndex, filter, type]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // Something new arrived (SignalR) or the unread state changed elsewhere (bell, poll): refresh this list quietly.
  useEffect(() => subscribe(() => void load()), [subscribe, load]);

  const changeFilter = (next: 'all' | 'unread') => { setFilter(next); setPageIndex(0); };
  const changeType = (next: NotificationType | '') => { setType(next); setPageIndex(0); };

  const open = async (item: NotificationItem) => {
    try {
      if (!item.isRead) await markRead(item.id);
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    }
    const target = notificationTarget(item, user?.permissions);
    if (target) navigate(target);
    else await load();
  };

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await markAllRead();
      notify('All notifications marked as read.', 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setBusy(false);
    }
  };

  const items = page?.notifications ?? [];
  const empty = !loading && !error && items.length === 0;
  const filtered = filter === 'unread' || type !== '';

  return (
    <>
      <PageHeader title="Notifications" subtitle="Alerts about your appointments, prescriptions, lab results, billing and stock" breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Notifications' }]} />

      <Paper variant="outlined" sx={{ p: 2, mb: 3, borderRadius: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, value: 'all' | 'unread' | null) => value && changeFilter(value)} aria-label="Read state filter">
            <ToggleButton value="all">All</ToggleButton>
            <ToggleButton value="unread">Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}</ToggleButton>
          </ToggleButtonGroup>

          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="notification-type-label">Type</InputLabel>
            <Select labelId="notification-type-label" label="Type" value={type} onChange={(event) => changeType(event.target.value as NotificationType | '')}>
              <MenuItem value="">All types</MenuItem>
              {NOTIFICATION_TYPES.map((key) => <MenuItem key={key} value={key}>{NOTIFICATION_TYPE_LABELS[key]}</MenuItem>)}
            </Select>
          </FormControl>

          <Box sx={{ flex: 1 }} />
          <Typography variant="caption" color="text.secondary">{mode === 'live' ? 'Live updates on' : 'Refreshing every 30 seconds'}</Typography>
          <Button variant="outlined" size="small" startIcon={<CheckCheck size={16} />} onClick={handleMarkAll} disabled={unreadCount === 0 || busy}>
            Mark all as read
          </Button>
        </Box>
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => { setLoading(true); void load(); }}>Retry</Button>}>
          {error}
        </Alert>
      )}

      <Paper variant="outlined" sx={{ borderRadius: 1 }}>
        {loading && !page ? (
          <Box sx={{ p: 6, textAlign: 'center' }}><CircularProgress size={28} aria-label="Loading notifications" /></Box>
        ) : empty ? (
          <Box sx={{ p: 6, textAlign: 'center', color: 'text.secondary' }}>
            <Inbox size={36} />
            <Typography sx={{ mt: 1 }}>{filtered ? 'No notifications match these filters.' : "You're all caught up. No notifications yet."}</Typography>
            {filtered && <Button size="small" sx={{ mt: 1 }} onClick={() => { setFilter('all'); setType(''); setPageIndex(0); }}>Clear filters</Button>}
          </Box>
        ) : (
          <List disablePadding aria-label="Notification list" sx={{ opacity: loading ? 0.6 : 1 }}>
            {items.map((item) => {
              const target = notificationTarget(item, user?.permissions);
              return (
                <ListItemButton key={item.id} divider onClick={() => void open(item)} alignItems="flex-start" sx={{ gap: 1.5, bgcolor: item.isRead ? 'transparent' : 'action.hover' }} data-unread={!item.isRead}>
                  <Box aria-label={item.isRead ? 'Read' : 'Unread'} sx={{ width: 10, height: 10, borderRadius: '50%', mt: 1, flexShrink: 0, bgcolor: item.isRead ? 'transparent' : 'primary.main' }} />
                  <ListItemText
                    primary={
                      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                        <Typography component="span" fontWeight={item.isRead ? 500 : 700}>{item.title}</Typography>
                        <Chip size="small" variant="outlined" label={NOTIFICATION_TYPE_LABELS[item.type] ?? item.type} />
                      </Box>
                    }
                    secondary={
                      <>
                        <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>{item.message}</Typography>
                        <Typography component="span" variant="caption" color="text.disabled">
                          {formatSafeDate(item.createdAt, true)}{target ? ' \u00b7 Click to open' : ''}
                        </Typography>
                      </>
                    }
                    secondaryTypographyProps={{ component: 'div' }}
                  />
                  {!item.isRead && (
                    <Button size="small" onClick={(event) => { event.stopPropagation(); void markRead(item.id).then(() => load()).catch((e: unknown) => notify(getErrorMessage(e), 'error')); }}>
                      Mark read
                    </Button>
                  )}
                </ListItemButton>
              );
            })}
          </List>
        )}
        <TablePagination
          component="div"
          count={page?.totalCount ?? 0}
          page={pageIndex}
          onPageChange={(_, next) => setPageIndex(next)}
          rowsPerPage={PAGE_SIZE}
          rowsPerPageOptions={[PAGE_SIZE]}
          labelDisplayedRows={({ from, to, count }) => `${from}\u2013${to} of ${count}`}
        />
      </Paper>
    </>
  );
}

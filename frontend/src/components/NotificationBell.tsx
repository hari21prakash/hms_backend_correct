import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Badge, Box, Button, CircularProgress, Divider, IconButton, List, ListItemButton, ListItemText, Popover, Tooltip, Typography } from '@mui/material';
import { Bell } from 'lucide-react';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationsContext';
import { useToast } from '../hooks/useToast';
import type { NotificationItem } from '../types/notifications';
import { formatRelativeTime, notificationTarget } from '../utils/notifications';

/** Header bell: unread badge, the latest notifications, mark-all-read and a link to the full inbox. */
export function NotificationBell() {
  const { user } = useAuth();
  const { enabled, unreadCount, recent, loading, error, mode, refresh, markRead, markAllRead } = useNotifications();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  if (!enabled) return null;

  const open = (event: MouseEvent<HTMLElement>) => {
    setAnchor(event.currentTarget);
    void refresh();
  };
  const close = () => setAnchor(null);

  const openItem = async (item: NotificationItem) => {
    const target = notificationTarget(item, user?.permissions);
    try {
      if (!item.isRead) await markRead(item.id);
    } catch {
      notify('The notification could not be marked as read.', 'error');
    }
    close();
    if (target) navigate(target);
  };

  const handleMarkAll = async () => {
    try {
      await markAllRead();
    } catch {
      notify('Notifications could not be marked as read.', 'error');
    }
  };

  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications, none unread';

  return (
    <>
      <Tooltip title={mode === 'live' ? 'Notifications (live)' : 'Notifications'}>
        <IconButton aria-label={label} onClick={open} color="inherit" data-testid="notification-bell">
          <Badge badgeContent={unreadCount} max={99} color="error" invisible={unreadCount === 0} data-testid="notification-badge">
            <Bell size={22} />
          </Badge>
        </IconButton>
      </Tooltip>

      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: { xs: 'calc(100vw - 32px)', sm: 400 }, maxHeight: 520, display: 'flex', flexDirection: 'column' } } }}
      >
        <Box sx={{ px: 2, py: 1.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Typography variant="subtitle1" fontWeight={600}>Notifications</Typography>
          <Button size="small" onClick={handleMarkAll} disabled={unreadCount === 0}>Mark all read</Button>
        </Box>
        <Divider />

        <Box sx={{ overflowY: 'auto', flex: 1 }}>
          {error && (
            <Alert severity="error" sx={{ m: 1.5 }} action={<Button color="inherit" size="small" onClick={() => void refresh()}>Retry</Button>}>
              {error}
            </Alert>
          )}
          {loading && recent.length === 0 && !error ? (
            <Box sx={{ p: 3, textAlign: 'center' }}><CircularProgress size={24} aria-label="Loading notifications" /></Box>
          ) : recent.length === 0 && !error ? (
            <Typography color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>You're all caught up. No notifications yet.</Typography>
          ) : (
            <List disablePadding>
              {recent.map((item) => (
                <ListItemButton
                  key={item.id}
                  onClick={() => void openItem(item)}
                  alignItems="flex-start"
                  sx={{ gap: 1.25, bgcolor: item.isRead ? 'transparent' : 'action.hover' }}
                >
                  <Box
                    aria-label={item.isRead ? 'Read' : 'Unread'}
                    sx={{ width: 8, height: 8, borderRadius: '50%', mt: 1, flexShrink: 0, bgcolor: item.isRead ? 'transparent' : 'primary.main' }}
                  />
                  <ListItemText
                    primary={item.title}
                    secondary={
                      <>
                        <Typography component="span" variant="body2" color="text.secondary" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {item.message}
                        </Typography>
                        <Typography component="span" variant="caption" color="text.disabled">{formatRelativeTime(item.createdAt)}</Typography>
                      </>
                    }
                    primaryTypographyProps={{ fontWeight: item.isRead ? 500 : 700, variant: 'body2' }}
                    secondaryTypographyProps={{ component: 'div' }}
                  />
                </ListItemButton>
              ))}
            </List>
          )}
        </Box>

        <Divider />
        <Box sx={{ p: 1, textAlign: 'center' }}>
          <Button size="small" onClick={() => { close(); navigate(ROUTES.notifications); }}>View all notifications</Button>
        </Box>
      </Popover>
    </>
  );
}

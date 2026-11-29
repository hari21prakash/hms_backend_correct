import { useState } from 'react';
import { Link as RouterLink, Outlet, useLocation } from 'react-router-dom';
import {
  AppBar,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { Activity, Ambulance, BarChart3, Bell, BedDouble, Building, Building2, CalendarClock, ClipboardList, FlaskConical, LayoutDashboard, LogOut, Menu, UserRound, NotebookPen, Package, Pill, ReceiptText, ShieldCheck, Siren, Stethoscope, TestTube, UserCog, Users } from 'lucide-react';
import { env } from '../constants/env';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../contexts/AuthContext';
import { AppErrorBoundary } from '../components/AppErrorBoundary';
import { NotificationBell } from '../components/NotificationBell';
import { NotificationsProvider } from '../contexts/NotificationsContext';
import { loginRouteForRole } from '../utils/portal';
import { useNavigate } from 'react-router-dom';

const DRAWER_WIDTH = 260;

type NavItem = { label: string; to: string; icon: JSX.Element; permission?: string; role?: string };

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: ROUTES.dashboard, icon: <LayoutDashboard size={20} /> },
  { label: 'My profile', to: ROUTES.profile, icon: <UserRound size={20} />, role: 'Patient' },
  { label: 'Patients', to: ROUTES.patients, icon: <Users size={20} />, permission: 'patients.read' },
  { label: 'Appointments', to: ROUTES.appointments, icon: <CalendarClock size={20} />, permission: 'appointments.read' },
  { label: 'Consultations', to: ROUTES.consultations, icon: <ClipboardList size={20} />, permission: 'consultations.read' },
  { label: 'Prescriptions', to: ROUTES.prescriptions, icon: <Pill size={20} />, permission: 'prescriptions.read' },
  { label: 'Pharmacy', to: ROUTES.pharmacy, icon: <Package size={20} />, permission: 'pharmacy.read' },
  { label: 'Laboratory', to: ROUTES.laboratory, icon: <FlaskConical size={20} />, permission: 'laboratory.read' },
  { label: 'Admissions', to: ROUTES.admissions, icon: <BedDouble size={20} />, permission: 'inpatient.read' },
  { label: 'Ambulance dispatch', to: ROUTES.ambulanceDispatch, icon: <Siren size={20} />, permission: 'ambulances.requests.read' },
  { label: 'Ambulances', to: ROUTES.ambulances, icon: <Ambulance size={20} />, permission: 'ambulances.read' },
  { label: 'Ambulance providers', to: ROUTES.ambulanceProviders, icon: <Building size={20} />, permission: 'ambulances.manage' },
  { label: 'Wards & Beds', to: ROUTES.wardsBeds, icon: <Building2 size={20} />, permission: 'inpatient.read' },
  { label: 'Lab test catalog', to: ROUTES.labTests, icon: <TestTube size={20} />, permission: 'laboratory.manage' },
  { label: 'Departments', to: ROUTES.departments, icon: <Building size={20} />, permission: 'departments.read' },
  { label: 'Staff', to: ROUTES.staff, icon: <UserCog size={20} />, permission: 'staff.read' },
  { label: 'Nursing', to: ROUTES.nursing, icon: <NotebookPen size={20} />, permission: 'nursing.read' },
  { label: 'Billing', to: ROUTES.billing, icon: <ReceiptText size={20} />, permission: 'billing.read' },
  { label: 'Notifications', to: ROUTES.notifications, icon: <Bell size={20} />, permission: 'dashboard.read' },
  { label: 'Audit log', to: ROUTES.audit, icon: <Activity size={20} />, permission: 'audit.read' },
  { label: 'Reports', to: ROUTES.reports, icon: <BarChart3 size={20} />, permission: 'reports.read' },
  { label: 'Roles & permissions', to: ROUTES.roles, icon: <ShieldCheck size={20} />, permission: 'roles.read' },
  { label: 'User accounts', to: ROUTES.users, icon: <Users size={20} />, permission: 'users.manage' },
  { label: 'System status', to: ROUTES.systemStatus, icon: <Activity size={20} /> },
];

export function MainLayout() {
  return (
    <NotificationsProvider>
      <MainLayoutContent />
    </NotificationsProvider>
  );
}

function MainLayoutContent() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const visibleNavItems = NAV_ITEMS.filter((item) =>
    (!item.permission || user?.permissions?.includes(item.permission)) && (!item.role || user?.role === item.role));

  const handleLogout = async () => {
    const loginPath = loginRouteForRole(user?.role);
    await logout();
    navigate(loginPath, { replace: true });
  };

  const drawerContent = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Toolbar sx={{ gap: 1.5 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: 2,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Stethoscope size={20} />
        </Box>
        <Typography variant="h6" noWrap>
          HMS
        </Typography>
      </Toolbar>
      <Divider />
      <List sx={{ px: 1.5, py: 2 }} component="nav" aria-label="Main navigation">
        {visibleNavItems.map((item) => (
          <ListItemButton
            key={item.to}
            component={RouterLink}
            to={item.to}
            selected={pathname === item.to || (item.to !== ROUTES.dashboard && pathname.startsWith(item.to))}
            onClick={() => setMobileOpen(false)}
            sx={{ borderRadius: 2, mb: 0.5 }}
          >
            <ListItemIcon sx={{ minWidth: 40, color: 'inherit' }}>{item.icon}</ListItemIcon>
            <ListItemText primary={item.label} />
          </ListItemButton>
        ))}
      </List>
      <Box sx={{ mt: 'auto', p: 2 }}>
        <Divider sx={{ mb: 1.5 }} />
        <Typography variant="body2" fontWeight={600} noWrap>{user?.firstName} {user?.lastName}</Typography>
        <Typography variant="caption" color="text.secondary">{user?.role}</Typography>
        <ListItemButton onClick={handleLogout} sx={{ borderRadius: 1, mt: 1, px: 1 }}>
          <ListItemIcon sx={{ minWidth: 36 }}><LogOut size={18} /></ListItemIcon>
          <ListItemText primary="Sign out" />
        </ListItemButton>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
          ml: { md: `${DRAWER_WIDTH}px` },
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Toolbar>
          {!isDesktop && (
            <IconButton edge="start" aria-label="Open navigation" onClick={() => setMobileOpen(true)} sx={{ mr: 1 }}>
              <Menu />
            </IconButton>
          )}
          <Typography variant="subtitle1" fontWeight={600} noWrap sx={{ flexGrow: 1 }}>
            {env.appName}
          </Typography>
          <NotificationBell />
        </Toolbar>
      </AppBar>

      <Box component="aside" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        {isDesktop ? (
          <Drawer
            variant="permanent"
            open
            sx={{ '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' } }}
          >
            {drawerContent}
          </Drawer>
        ) : (
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            ModalProps={{ keepMounted: true }}
            sx={{ '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' } }}
          >
            {drawerContent}
          </Drawer>
        )}
      </Box>

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, p: { xs: 2, md: 3 } }}>
        <Toolbar />
        <AppErrorBoundary inline resetKey={pathname}>
          <Outlet />
        </AppErrorBoundary>
      </Box>
    </Box>
  );
}

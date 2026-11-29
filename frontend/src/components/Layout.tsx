import { AdminPanelSettings as AdminPanelSettingsIcon, Checklist as ChecklistIcon } from '@mui/icons-material';
import SettingsIcon from '@mui/icons-material/Settings';
import { BottomNavigation, BottomNavigationAction, Box, Paper } from '@mui/material';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../api/auth';
import CenteredLoader from './CenteredLoader';
import OfflineBanner from './OfflineBanner';

interface NavItem {
  label: string;
  icon: ReactElement;
  href: string;
}

export default function Layout() {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  if (auth.status === 'restoring') return <CenteredLoader />;
  if (auth.status === 'anon') return <Navigate to="/login" replace />;

  const isAdmin = auth.currentHousehold?.role === 'admin';
  const items: NavItem[] = [
    { label: t('nav.board'), icon: <ChecklistIcon />, href: '/' },
    ...(isAdmin ? [{ label: t('nav.admin'), icon: <AdminPanelSettingsIcon />, href: '/admin' }] : []),
    { label: t('nav.settings'), icon: <SettingsIcon />, href: '/settings' },
  ];

  const path = location.pathname;
  const activeIndex = items.findIndex(item =>
    item.href === '/' ? path === '/' || path.startsWith('/task/') : path.startsWith(item.href),
  );
  const value = activeIndex === -1 ? 0 : activeIndex;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      <OfflineBanner />
      <Box component="main" sx={{ flexGrow: 1, paddingBottom: '72px' }}>
        <Outlet />
      </Box>
      <Paper
        square
        elevation={3}
        sx={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: theme => theme.zIndex.appBar,
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        <BottomNavigation
          showLabels
          value={value}
          onChange={(_event, newValue) => {
            navigate(items[newValue].href);
          }}
        >
          {items.map(item => (
            <BottomNavigationAction key={item.href} label={item.label} icon={item.icon} />
          ))}
        </BottomNavigation>
      </Paper>
    </Box>
  );
}

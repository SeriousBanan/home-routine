import { Add as AddIcon, Logout as LogoutIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  CircularProgress,
  Container,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../api/auth';
import type { AppConfig, NotificationSettings } from '../api/types';
import NameDialog from '../components/NameDialog';
import { useSnackbar } from '../components/Snackbar';
import { changeLanguage } from '../i18n';
import { errMessage } from '../utils/format';
import { urlBase64ToUint8Array } from '../utils/push';

const NOTIFICATIONS_SUPPORTED = typeof window !== 'undefined' && 'Notification' in window;
const PUSH_MANAGER_AVAILABLE =
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;

interface NotificationPatch {
  notify_time?: string;
  push_enabled?: boolean;
}

export default function Settings() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const snackbar = useSnackbar();
  const navigate = useNavigate();

  const [notif, setNotif] = useState<NotificationSettings | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [savingNotif, setSavingNotif] = useState(false);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [createHouseholdOpen, setCreateHouseholdOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const settings = await apiFetch<NotificationSettings>('/settings/notifications');
        if (!cancelled) setNotif(settings);
      } catch (err) {
        if (!cancelled) setNotifError(errMessage(err));
      }
      try {
        if (PUSH_MANAGER_AVAILABLE) {
          const registration = await navigator.serviceWorker.ready;
          const existing = await registration.pushManager.getSubscription();
          if (!cancelled) setSubscription(existing);
        }
      } catch {
        // Push state is best-effort; the settings themselves still render.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const putNotif = useCallback(
    async (patch: NotificationPatch): Promise<void> => {
      setSavingNotif(true);
      try {
        const updated = await apiFetch<NotificationSettings>('/settings/notifications', {
          method: 'PUT',
          body: patch,
        });
        setNotif(updated);
        snackbar.showMessage(t('settings.saved'), 'success');
      } catch (err) {
        snackbar.showMessage(errMessage(err), 'error');
      } finally {
        setSavingNotif(false);
      }
    },
    [snackbar, t],
  );

  const subscribeToPush = async (): Promise<void> => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (!NOTIFICATIONS_SUPPORTED || !PUSH_MANAGER_AVAILABLE) {
        snackbar.showMessage(t('settings.pushUnsupported'), 'warning');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        snackbar.showMessage(t('settings.permissionDenied'), 'warning');
        return;
      }
      const config = await apiFetch<AppConfig>('/config', { isPublic: true });
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const created =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.vapid_public_key),
        }));
      const json = created.toJSON();
      const keys = json.keys;
      if (json.endpoint == null || keys == null || keys.p256dh == null || keys.auth == null) {
        throw new Error('Invalid push subscription payload');
      }
      await apiFetch<void>('/push/subscribe', {
        method: 'POST',
        body: { endpoint: json.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
      });
      setSubscription(created);
      snackbar.showMessage(t('settings.pushSubscribed'), 'success');
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const unsubscribeFromPush = async (): Promise<void> => {
    if (subscription === null || pushBusy) return;
    setPushBusy(true);
    try {
      const json = subscription.toJSON();
      if (json.endpoint !== null) {
        await apiFetch<void>('/push/unsubscribe', { method: 'POST', body: { endpoint: json.endpoint } });
      }
      await subscription.unsubscribe();
      setSubscription(null);
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    await auth.signOut();
    navigate('/login', { replace: true });
  };

  return (
    <Container maxWidth="sm" sx={{ py: 3 }}>
      <Stack spacing={2}>
        <Typography variant="h5">{t('settings.title')}</Typography>

        <Card variant="outlined">
          <CardHeader title={t('settings.account')} />
          <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <TextField
              label={t('auth.displayName')}
              value={auth.user?.display_name ?? ''}
              fullWidth
              slotProps={{ input: { readOnly: true } }}
            />
            <TextField
              label={t('auth.email')}
              value={auth.user?.email ?? ''}
              fullWidth
              slotProps={{ input: { readOnly: true } }}
            />
            <Button
              variant="outlined"
              color="error"
              startIcon={<LogoutIcon />}
              onClick={() => void handleLogout()}
            >
              {t('settings.logout')}
            </Button>
          </CardContent>
        </Card>

        <Card variant="outlined">
          <CardHeader title={t('settings.language')} />
          <CardContent>
            <FormControl fullWidth>
              <InputLabel id="language-select-label">{t('settings.language')}</InputLabel>
              <Select
                labelId="language-select-label"
                value={i18n.language === 'en' ? 'en' : 'ru'}
                label={t('settings.language')}
                onChange={event => {
                  void changeLanguage(event.target.value === 'en' ? 'en' : 'ru');
                }}
              >
                <MenuItem value="ru">Русский</MenuItem>
                <MenuItem value="en">English</MenuItem>
              </Select>
            </FormControl>
          </CardContent>
        </Card>

        <Card variant="outlined">
          <CardHeader title={t('settings.notifications')} />
          <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {notifError !== null && <Alert severity="error">{notifError}</Alert>}
            {notif === null && notifError === null && <Skeleton variant="rounded" height={56} />}
            {notif !== null && (
              <>
                <FormControlLabel
                  control={
                    <Switch
                      checked={notif.push_enabled}
                      disabled={savingNotif}
                      onChange={event => void putNotif({ push_enabled: event.target.checked })}
                    />
                  }
                  label={t('settings.notifyEnabled')}
                />
                <TextField
                  label={t('settings.notifyTime')}
                  type="time"
                  value={notif.notify_time}
                  disabled={savingNotif}
                  onChange={event => {
                    const value = event.target.value;
                    if (value !== '') void putNotif({ notify_time: value });
                  }}
                  fullWidth
                />
              </>
            )}
            <Divider />
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
              <Box>
                <Typography>{t('settings.push')}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {subscription !== null ? t('settings.pushSubscribed') : t('settings.pushNotSubscribed')}
                </Typography>
              </Box>
              {subscription !== null ? (
                <Button variant="outlined" disabled={pushBusy} onClick={() => void unsubscribeFromPush()}>
                  {t('settings.pushUnsubscribe')}
                </Button>
              ) : (
                <Button variant="contained" disabled={pushBusy} onClick={() => void subscribeToPush()}>
                  {pushBusy ? <CircularProgress size={22} /> : t('settings.pushSubscribe')}
                </Button>
              )}
            </Stack>
            {!NOTIFICATIONS_SUPPORTED && (
              <Alert severity="info">{`${t('settings.pushUnsupported')} ${t('settings.pushIosHint')}`}</Alert>
            )}
          </CardContent>
        </Card>

        <Card variant="outlined">
          <CardHeader
            title={t('settings.households')}
            action={
              <Button startIcon={<AddIcon />} onClick={() => setCreateHouseholdOpen(true)}>
                {t('board.createHousehold')}
              </Button>
            }
          />
          <List dense>
            {auth.households.map(household => {
              const current =
                auth.currentHousehold !== null && String(household.id) === String(auth.currentHousehold.id);
              return (
                <ListItem
                  key={String(household.id)}
                  disablePadding
                  secondaryAction={current ? <Chip size="small" color="primary" label={t('settings.current')} /> : null}
                >
                  <ListItemButton selected={current} onClick={() => auth.selectHousehold(household.id)}>
                    <ListItemText
                      primary={household.name}
                      secondary={household.role === 'admin' ? t('admin.roleAdmin') : t('admin.roleMember')}
                    />
                  </ListItemButton>
                </ListItem>
              );
            })}
          </List>
        </Card>
      </Stack>

      <NameDialog
        open={createHouseholdOpen}
        title={t('board.createHousehold')}
        label={t('board.householdName')}
        submitLabel={t('board.createHousehold')}
        onSubmit={name => auth.createHousehold(name)}
        onClose={() => setCreateHouseholdOpen(false)}
      />
    </Container>
  );
}

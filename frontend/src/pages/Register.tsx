import { Alert, Box, Button, CircularProgress, Container, Paper, Skeleton, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { apiFetch, register } from '../api/client';
import { useAuth } from '../api/auth';
import type { InviteInfo } from '../api/types';
import CenteredLoader from '../components/CenteredLoader';
import { errMessage } from '../utils/format';

export default function Register() {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite');

  const [invite, setInvite] = useState<InviteInfo | null | 'invalid'>(null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (inviteToken === null) return;
    let cancelled = false;
    apiFetch<InviteInfo>(`/invites/${encodeURIComponent(inviteToken)}`, { isPublic: true })
      .then(info => {
        if (!cancelled) setInvite(info.valid ? info : 'invalid');
      })
      .catch(() => {
        if (!cancelled) setInvite('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [inviteToken]);

  if (auth.status === 'restoring') return <CenteredLoader />;
  if (auth.status === 'authed') return <Navigate to="/" replace />;

  const canSubmit =
    displayName.trim().length > 0 && email.trim().length > 0 && password.length >= 8 && !submitting;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = await register(email.trim(), password, displayName.trim(), inviteToken);
      await auth.signIn(payload);
      navigate('/', { replace: true });
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container component="main" maxWidth="xs" sx={{ py: 8, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Stack spacing={1} alignItems="center">
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          {t('common.appName')}
        </Typography>
        <Typography color="text.secondary">{t('common.appTagline')}</Typography>
      </Stack>
      <Paper variant="outlined" sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Typography variant="h5">{t('auth.registerTitle')}</Typography>
        {inviteToken !== null && invite === null && <Skeleton variant="text" />}
        {invite === 'invalid' && <Alert severity="warning">{t('auth.invalidInvite')}</Alert>}
        {invite !== null && invite !== 'invalid' && (
          <Alert severity="info">{t('auth.inviteBanner', { household: invite.household_name })}</Alert>
        )}
        {error !== null && <Alert severity="error">{error}</Alert>}
        <Box
          component="form"
          onSubmit={event => void submit(event)}
          sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
        >
          <TextField
            label={t('auth.displayName')}
            value={displayName}
            onChange={event => setDisplayName(event.target.value)}
            required
            fullWidth
            autoComplete="name"
            autoFocus
          />
          <TextField
            label={t('auth.email')}
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
            fullWidth
            autoComplete="email"
          />
          <TextField
            label={t('auth.password')}
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            required
            fullWidth
            autoComplete="new-password"
            helperText={t('auth.passwordHint')}
            error={password.length > 0 && password.length < 8}
          />
          <Button type="submit" variant="contained" fullWidth disabled={!canSubmit}>
            {submitting ? <CircularProgress size={22} /> : t('auth.register')}
          </Button>
        </Box>
      </Paper>
      <Button variant="text" onClick={() => navigate('/login')}>
        {t('auth.haveAccount')}
      </Button>
    </Container>
  );
}

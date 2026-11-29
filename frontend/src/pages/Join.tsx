import { Alert, Button, Card, CardContent, CircularProgress, Container, Skeleton, Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../api/auth';
import type { InviteInfo } from '../api/types';
import CenteredLoader from '../components/CenteredLoader';
import { useSnackbar } from '../components/Snackbar';
import { errMessage } from '../utils/format';

export default function Join() {
  const { t } = useTranslation();
  const auth = useAuth();
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const { token } = useParams<{ token: string }>();
  const [invite, setInvite] = useState<InviteInfo | null | 'invalid'>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (token === undefined) return;
    let cancelled = false;
    apiFetch<InviteInfo>(`/invites/${encodeURIComponent(token)}`, { isPublic: true })
      .then(info => {
        if (!cancelled) setInvite(info.valid ? info : 'invalid');
      })
      .catch(() => {
        if (!cancelled) setInvite('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (token === undefined) return <Navigate to="/" replace />;
  // Anonymous users still need an account first — continue the invite there.
  if (auth.status === 'restoring') return <CenteredLoader />;
  if (auth.status === 'anon') return <Navigate to={`/register?invite=${encodeURIComponent(token)}`} replace />;

  const householdName = invite !== null && invite !== 'invalid' ? invite.household_name : null;

  const join = async (): Promise<void> => {
    if (joining) return;
    setJoining(true);
    setError(null);
    try {
      const joined = await auth.joinHousehold(token);
      snackbar.showMessage(t('join.joined', { household: joined.household_name }), 'success');
      navigate('/', { replace: true });
    } catch (err) {
      // 409 "already a member" and 400 "invalid" details come from the server.
      setError(errMessage(err));
    } finally {
      setJoining(false);
    }
  };

  return (
    <Container component="main" maxWidth="xs" sx={{ py: 8 }}>
      <Stack spacing={3} alignItems="center">
        <Typography variant="h5">{t('join.title')}</Typography>
        <Card variant="outlined" sx={{ width: '100%' }}>
          <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {invite === null && <Skeleton variant="text" />}
            {invite === 'invalid' && <Alert severity="warning">{t('join.invalid')}</Alert>}
            {householdName !== null && (
              <>
                <Typography variant="h6" align="center">
                  {householdName}
                </Typography>
                {error !== null && <Alert severity="error">{error}</Alert>}
                <Button variant="contained" fullWidth disabled={joining} onClick={() => void join()}>
                  {joining ? <CircularProgress size={22} /> : t('join.button')}
                </Button>
                {error !== null && (
                  <Button fullWidth onClick={() => navigate('/')}>
                    {t('join.goToBoard')}
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </Stack>
    </Container>
  );
}

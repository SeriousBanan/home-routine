import { Alert, Box, Button, CircularProgress, Container, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import { login } from '../api/client';
import { useAuth } from '../api/auth';
import CenteredLoader from '../components/CenteredLoader';
import { errMessage } from '../utils/format';

export default function Login() {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (auth.status === 'restoring') return <CenteredLoader />;
  if (auth.status === 'authed') return <Navigate to="/" replace />;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = await login(email.trim(), password);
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
        <Typography variant="h5">{t('auth.loginTitle')}</Typography>
        {error !== null && <Alert severity="error">{error}</Alert>}
        <Box
          component="form"
          onSubmit={event => void submit(event)}
          sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
        >
          <TextField
            label={t('auth.email')}
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
            fullWidth
            autoComplete="email"
            autoFocus
          />
          <TextField
            label={t('auth.password')}
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            required
            fullWidth
            autoComplete="current-password"
          />
          <Button type="submit" variant="contained" fullWidth disabled={submitting}>
            {submitting ? <CircularProgress size={22} /> : t('auth.login')}
          </Button>
        </Box>
      </Paper>
      <Button variant="text" onClick={() => navigate('/register')}>
        {t('auth.noAccount')}
      </Button>
    </Container>
  );
}

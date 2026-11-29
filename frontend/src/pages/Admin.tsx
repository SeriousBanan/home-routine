import {
  Add as AddIcon,
  Block as BlockIcon,
  ContentCopy as ContentCopyIcon,
  Delete as DeleteIcon,
} from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  CircularProgress,
  Container,
  IconButton,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { useAuth } from '../api/auth';
import type { CreateInviteResponse, Id, InviteItem, MemberWithJoined } from '../api/types';
import ConfirmDialog from '../components/ConfirmDialog';
import { useSnackbar } from '../components/Snackbar';
import { errMessage, formatDate } from '../utils/format';

export default function Admin() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const snackbar = useSnackbar();
  const household = auth.currentHousehold;
  const isAdmin = household?.role === 'admin';

  const [members, setMembers] = useState<MemberWithJoined[] | null>(null);
  const [invites, setInvites] = useState<InviteItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MemberWithJoined | null>(null);
  const [removing, setRemoving] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [newInvite, setNewInvite] = useState<CreateInviteResponse | null>(null);
  const [revokingId, setRevokingId] = useState<Id | null>(null);

  const fetchAll = useCallback(async (): Promise<void> => {
    if (household === null || household.role !== 'admin') return;
    setError(null);
    try {
      const [memberList, inviteList] = await Promise.all([
        apiFetch<MemberWithJoined[]>(`/households/${household.id}/members`),
        apiFetch<InviteItem[]>(`/households/${household.id}/invites`),
      ]);
      setMembers(memberList);
      setInvites(inviteList);
    } catch (err) {
      setError(errMessage(err));
    }
  }, [household]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const adminCount = members?.filter(member => member.role === 'admin').length ?? 0;
  const canRemove = (member: MemberWithJoined): boolean => {
    // Never remove yourself; never remove the last remaining admin.
    if (auth.user !== null && String(member.id) === String(auth.user.id)) return false;
    if (member.role === 'admin' && adminCount <= 1) return false;
    return true;
  };

  const removeMember = async (member: MemberWithJoined): Promise<void> => {
    if (household === null) return;
    setRemoving(true);
    try {
      await apiFetch<void>(`/households/${household.id}/members/${member.id}`, { method: 'DELETE' });
      await fetchAll();
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setRemoving(false);
    }
  };

  const createInvite = async (): Promise<void> => {
    if (household === null || creatingInvite) return;
    setCreatingInvite(true);
    try {
      const created = await apiFetch<CreateInviteResponse>(`/households/${household.id}/invites`, {
        method: 'POST',
      });
      setNewInvite(created);
      await fetchAll();
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setCreatingInvite(false);
    }
  };

  const revokeInvite = async (inviteId: Id): Promise<void> => {
    if (household === null || revokingId !== null) return;
    setRevokingId(inviteId);
    try {
      await apiFetch<void>(`/invites/${inviteId}`, { method: 'DELETE' });
      await fetchAll();
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setRevokingId(null);
    }
  };

  const copy = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      snackbar.showMessage(t('common.copied'), 'success');
    } catch {
      snackbar.showMessage(t('common.copyFailed'), 'error');
    }
  };

  if (!isAdmin) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Alert severity="warning">{t('admin.adminOnly')}</Alert>
      </Container>
    );
  }

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Stack spacing={2}>
        <Typography variant="h5">{t('admin.title')}</Typography>
        {error !== null && <Alert severity="error">{error}</Alert>}

        <Card variant="outlined">
          <CardHeader title={t('admin.members')} />
          {members === null ? (
            <CardContent>
              <Skeleton variant="rounded" height={56 * 3} />
            </CardContent>
          ) : (
            <List>
              {members.map(member => (
                <ListItem
                  key={String(member.id)}
                  secondaryAction={
                    <IconButton
                      edge="end"
                      disabled={!canRemove(member)}
                      onClick={() => setRemoveTarget(member)}
                      aria-label={t('admin.removeMember')}
                    >
                      <DeleteIcon />
                    </IconButton>
                  }
                >
                  <ListItemAvatar>
                    <Avatar>{member.display_name.slice(0, 1).toUpperCase()}</Avatar>
                  </ListItemAvatar>
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={1} alignItems="center" component="span">
                        <Typography component="span">{member.display_name}</Typography>
                        <Chip
                          size="small"
                          label={member.role === 'admin' ? t('admin.roleAdmin') : t('admin.roleMember')}
                          color={member.role === 'admin' ? 'primary' : 'default'}
                        />
                      </Stack>
                    }
                    secondary={t('admin.joinedAt', { date: formatDate(member.joined_at, i18n.language) })}
                  />
                </ListItem>
              ))}
            </List>
          )}
        </Card>

        <Card variant="outlined">
          <CardHeader
            title={t('admin.invites')}
            action={
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => void createInvite()}
                disabled={creatingInvite}
              >
                {creatingInvite ? <CircularProgress size={22} /> : t('admin.createInvite')}
              </Button>
            }
          />
          {newInvite !== null && (
            <Box sx={{ px: 2, pb: 1 }}>
              <Alert severity="success" onClose={() => setNewInvite(null)}>
                <Stack spacing={1}>
                  <Typography variant="body2">{t('admin.newInviteReady')}</Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography
                      variant="body2"
                      sx={{ fontFamily: 'monospace', wordBreak: 'break-all', flexGrow: 1 }}
                    >
                      {newInvite.url}
                    </Typography>
                    <IconButton
                      size="small"
                      onClick={() => void copy(newInvite.url)}
                      aria-label={t('common.copy')}
                    >
                      <ContentCopyIcon />
                    </IconButton>
                  </Stack>
                </Stack>
              </Alert>
            </Box>
          )}
          {invites === null ? (
            <CardContent>
              <Skeleton variant="rounded" height={56 * 2} />
            </CardContent>
          ) : (
            <List>
              {invites.length === 0 && (
                <ListItem>
                  <Typography color="text.secondary">{t('admin.noInvites')}</Typography>
                </ListItem>
              )}
              {invites.map(invite => {
                const revoked = invite.revoked_at !== null;
                const expired = !revoked && new Date(invite.expires_at).getTime() < Date.now();
                const status = revoked ? t('admin.revoked') : expired ? t('admin.expired') : t('admin.active');
                const chipColor = revoked || expired ? 'default' : 'success';
                return (
                  <ListItem
                    key={String(invite.id)}
                    secondaryAction={
                      <Stack direction="row" spacing={0.5}>
                        <IconButton edge="end" onClick={() => void copy(invite.url)} aria-label={t('common.copy')}>
                          <ContentCopyIcon />
                        </IconButton>
                        <IconButton
                          edge="end"
                          disabled={revoked}
                          onClick={() => void revokeInvite(invite.id)}
                          aria-label={t('admin.revoke')}
                        >
                          {revokingId !== null && String(revokingId) === String(invite.id) ? (
                            <CircularProgress size={22} />
                          ) : (
                            <BlockIcon />
                          )}
                        </IconButton>
                      </Stack>
                    }
                  >
                    <ListItemText
                      primary={
                        <Typography variant="body2" sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
                          {invite.url}
                        </Typography>
                      }
                      secondary={
                        <Stack direction="row" spacing={1} alignItems="center" component="span">
                          <Chip size="small" label={status} color={chipColor} />
                          {!revoked && (
                            <Typography variant="body2" component="span" color="text.secondary">
                              {t('admin.expiresAt', { date: formatDate(invite.expires_at, i18n.language) })}
                            </Typography>
                          )}
                        </Stack>
                      }
                    />
                  </ListItem>
                );
              })}
            </List>
          )}
        </Card>
      </Stack>

      <ConfirmDialog
        open={removeTarget !== null}
        title={t('admin.removeMember')}
        message={removeTarget !== null ? t('admin.removeMemberConfirm', { name: removeTarget.display_name }) : undefined}
        confirmLabel={t('common.delete')}
        destructive
        busy={removing}
        onConfirm={() => {
          const target = removeTarget;
          setRemoveTarget(null);
          if (target !== null) void removeMember(target);
        }}
        onClose={() => setRemoveTarget(null)}
      />
    </Container>
  );
}

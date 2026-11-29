import {
  ArrowBack as ArrowBackIcon,
  Check as CheckIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Person as PersonIcon,
} from '@mui/icons-material';
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Container,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Paper,
  Skeleton,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useBoard } from '../api/board';
import type { TaskMutationData } from '../api/board';
import { optimisticComplete } from '../api/taskUtils';
import type { Member, TaskDetailResponse } from '../api/types';
import ConfirmDialog from '../components/ConfirmDialog';
import { useSnackbar } from '../components/Snackbar';
import StatusChip from '../components/StatusChip';
import TaskDialog from '../components/TaskDialog';
import { errMessage, formatDate, formatDateTime } from '../utils/format';

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" spacing={2} justifyContent="space-between" alignItems="baseline">
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body1" align="right">
        {value}
      </Typography>
    </Stack>
  );
}

export default function TaskDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const boardCtx = useBoard();
  const snackbar = useSnackbar();

  const [detail, setDetail] = useState<TaskDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [completing, setCompleting] = useState(false);

  const loadDetail = useCallback(async (): Promise<void> => {
    if (id === undefined) return;
    setLoading(true);
    setError(null);
    try {
      setDetail(await apiFetch<TaskDetailResponse>(`/tasks/${encodeURIComponent(id)}`));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (id === undefined) {
    return (
      <Container sx={{ py: 4 }}>
        <Alert severity="error">{t('task.notFound')}</Alert>
      </Container>
    );
  }

  const task = detail?.task ?? null;

  const handleComplete = async (): Promise<void> => {
    if (task === null || completing) return;
    setCompleting(true);
    try {
      const updated = await boardCtx.completeTask(task.id);
      if (updated !== null) {
        // Reconcile with the server response and refresh the history list.
        setDetail(prev => (prev === null ? prev : { ...prev, task: updated }));
        void loadDetail();
      } else {
        // Offline or rejected — keep the optimistic local state.
        setDetail(prev => (prev === null ? prev : { ...prev, task: optimisticComplete(prev.task, new Date()) }));
      }
    } finally {
      setCompleting(false);
    }
  };

  const handleUpdate = async (data: TaskMutationData): Promise<void> => {
    if (task === null) return;
    await boardCtx.updateTask(task.id, data);
    await loadDetail();
  };

  const handleDelete = async (): Promise<void> => {
    if (task === null) return;
    setDeleting(true);
    try {
      await boardCtx.deleteTask(task.id);
      navigate('/', { replace: true });
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const roomName =
    boardCtx.board?.rooms.find(room => String(room.id) === String(task?.room_id))?.name ?? '—';

  const members: Member[] = boardCtx.board?.members ?? [];
  // Deep link with the board not loaded yet: keep the current assignee selectable.
  const memberOptions: Member[] =
    task !== null && task.assigned_to !== null && !members.some(m => String(m.id) === String(task.assigned_to))
      ? [...members, { id: task.assigned_to, display_name: task.assigned_name ?? '', role: 'member' }]
      : members;

  const goBack = (): void => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };

  return (
    <Box>
      <AppBar position="sticky">
        <Toolbar>
          <IconButton edge="start" color="inherit" onClick={goBack} aria-label={t('common.back')}>
            <ArrowBackIcon />
          </IconButton>
          <Typography variant="h6" component="div" noWrap sx={{ flexGrow: 1 }}>
            {task?.name ?? t('task.title')}
          </Typography>
          {task !== null && (
            <>
              <IconButton color="inherit" onClick={() => setEditOpen(true)} aria-label={t('common.edit')}>
                <EditIcon />
              </IconButton>
              <IconButton color="inherit" onClick={() => setConfirmOpen(true)} aria-label={t('common.delete')}>
                <DeleteIcon />
              </IconButton>
            </>
          )}
        </Toolbar>
      </AppBar>

      <Container maxWidth="sm" sx={{ py: 3 }}>
        {loading && detail === null ? (
          <Stack spacing={2}>
            <Skeleton variant="text" height={40} />
            <Skeleton variant="rounded" height={180} />
            <Skeleton variant="rounded" height={220} />
          </Stack>
        ) : error !== null && detail === null ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => void loadDetail()}>
                {t('common.retry')}
              </Button>
            }
          >
            {error}
          </Alert>
        ) : detail !== null ? (
          <Stack spacing={3}>
            <Paper variant="outlined" sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="h5" component="h1">
                  {detail.task.name}
                </Typography>
                <StatusChip task={detail.task} />
              </Box>
              <Button
                variant="contained"
                color="success"
                size="large"
                startIcon={<CheckIcon />}
                fullWidth
                disabled={completing}
                onClick={() => void handleComplete()}
              >
                {detail.task.status === 'due' ? t('task.markComplete') : t('task.completeAgain')}
              </Button>
              <Divider />
              <Stack spacing={1.5}>
                <InfoRow label={t('task.room')} value={roomName} />
                <InfoRow label={t('task.period')} value={t('board.everyDays', { count: detail.task.period_days })} />
                <InfoRow label={t('task.assignee')} value={detail.task.assigned_name ?? t('board.unassigned')} />
                <InfoRow label={t('task.created')} value={formatDate(detail.task.created_at, i18n.language)} />
                <InfoRow
                  label={t('task.lastCompleted')}
                  value={
                    detail.task.last_completed_at !== null
                      ? formatDateTime(detail.task.last_completed_at, i18n.language)
                      : '—'
                  }
                />
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="h6" sx={{ mb: 1 }}>
                {t('task.historyTitle')}
              </Typography>
              {detail.completions.length === 0 ? (
                <Typography color="text.secondary">{t('task.historyEmpty')}</Typography>
              ) : (
                <List dense disablePadding>
                  {detail.completions.map(completion => (
                    <ListItem
                      key={String(completion.id)}
                      disableGutters
                      secondaryAction={
                        <Typography variant="body2" color="text.secondary">
                          {formatDateTime(completion.completed_at, i18n.language)}
                        </Typography>
                      }
                    >
                      <ListItemAvatar>
                        <Avatar>
                          <PersonIcon />
                        </Avatar>
                      </ListItemAvatar>
                      <ListItemText primary={completion.user_name} />
                    </ListItem>
                  ))}
                </List>
              )}
            </Paper>
          </Stack>
        ) : null}
      </Container>

      <TaskDialog
        open={editOpen}
        mode="edit"
        initial={detail?.task ?? null}
        members={memberOptions}
        onSubmit={handleUpdate}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={confirmOpen}
        title={t('board.deleteTask')}
        message={detail !== null ? t('board.deleteTaskConfirm', { name: detail.task.name }) : undefined}
        confirmLabel={t('common.delete')}
        destructive
        busy={deleting}
        onConfirm={() => {
          setConfirmOpen(false);
          void handleDelete();
        }}
        onClose={() => setConfirmOpen(false)}
      />
    </Box>
  );
}

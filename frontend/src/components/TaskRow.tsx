import {
  CheckCircleOutline as CheckCircleOutlineIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  History as HistoryIcon,
  MoreVert as MoreVertIcon,
  Person as PersonIcon,
} from '@mui/icons-material';
import { Box, IconButton, ListItemIcon, Menu, MenuItem, Stack, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { Id, TaskState } from '../api/types';
import { errMessage } from '../utils/format';
import ConfirmDialog from './ConfirmDialog';
import { useSnackbar } from './Snackbar';
import StatusChip from './StatusChip';

interface TaskRowProps {
  task: TaskState;
  onEdit: (task: TaskState) => void;
  onDelete: (taskId: Id) => Promise<void>;
  onComplete: (taskId: Id) => void;
}

const LONG_PRESS_MS = 500;

export default function TaskRow({ task, onEdit, onDelete, onComplete }: TaskRowProps) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const navigate = useNavigate();

  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [touchPos, setTouchPos] = useState<{ left: number; top: number } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);

  useEffect(() => () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
  }, []);

  const startPress = (event: ReactPointerEvent<HTMLDivElement>): void => {
    longPressed.current = false;
    const { clientX, clientY } = event;
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      setTouchPos({ left: clientX, top: clientY });
    }, LONG_PRESS_MS);
  };

  const endPress = (): void => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const closeMenu = (): void => {
    setAnchorEl(null);
    setTouchPos(null);
  };

  const handleRowClick = (): void => {
    if (longPressed.current) {
      // The long-press just opened the menu; don't also navigate.
      longPressed.current = false;
      return;
    }
    navigate(`/task/${String(task.id)}`);
  };

  const handleDelete = async (): Promise<void> => {
    setDeleting(true);
    try {
      await onDelete(task.id);
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, py: 0.75, opacity: task.active ? 1 : 0.6 }}>
        <IconButton
          onClick={() => onComplete(task.id)}
          aria-label={t('board.complete')}
          color={task.status === 'due' ? 'success' : 'default'}
          disabled={deleting}
        >
          <CheckCircleOutlineIcon />
        </IconButton>
        <Box
          onClick={handleRowClick}
          onPointerDown={startPress}
          onPointerUp={endPress}
          onPointerLeave={endPress}
          onPointerCancel={endPress}
          sx={{ flexGrow: 1, minWidth: 0, cursor: 'pointer' }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Typography sx={{ fontWeight: 500 }} noWrap>{task.name}</Typography>
            <StatusChip task={task} />
          </Box>
          {task.assigned_name != null && (
            <Stack direction="row" spacing={0.5} alignItems="center">
              <PersonIcon sx={{ fontSize: 16 }} />
              <Typography variant="body2" color="text.secondary" noWrap>
                {task.assigned_name}
              </Typography>
            </Stack>
          )}
        </Box>
        <IconButton onClick={event => setAnchorEl(event.currentTarget)} aria-label={t('common.edit')}>
          <MoreVertIcon />
        </IconButton>
      </Box>

      <Menu
        open={anchorEl !== null || touchPos !== null}
        anchorEl={anchorEl}
        anchorReference={anchorEl !== null ? 'anchorEl' : 'anchorPosition'}
        anchorPosition={touchPos ?? undefined}
        onClose={closeMenu}
      >
        <MenuItem
          onClick={() => {
            closeMenu();
            onEdit(task);
          }}
        >
          <ListItemIcon>
            <EditIcon />
          </ListItemIcon>
          {t('common.edit')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeMenu();
            navigate(`/task/${String(task.id)}`);
          }}
        >
          <ListItemIcon>
            <HistoryIcon />
          </ListItemIcon>
          {t('board.history')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeMenu();
            setConfirmOpen(true);
          }}
        >
          <ListItemIcon>
            <DeleteIcon color="error" />
          </ListItemIcon>
          <Typography color="error">{t('common.delete')}</Typography>
        </MenuItem>
      </Menu>

      <ConfirmDialog
        open={confirmOpen}
        title={t('board.deleteTask')}
        message={t('board.deleteTaskConfirm', { name: task.name })}
        confirmLabel={t('common.delete')}
        destructive
        busy={deleting}
        onConfirm={() => {
          setConfirmOpen(false);
          void handleDelete();
        }}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  );
}

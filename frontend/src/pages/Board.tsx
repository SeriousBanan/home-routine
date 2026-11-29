import { Add as AddIcon, ExpandMore as ExpandMoreIcon, GroupAdd as GroupAddIcon } from '@mui/icons-material';
import {
  Alert,
  AppBar,
  Box,
  Button,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../api/auth';
import { useBoard } from '../api/board';
import type { TaskMutationData } from '../api/board';
import type { Id, Room, TaskState } from '../api/types';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import NameDialog from '../components/NameDialog';
import RoomCard from '../components/RoomCard';
import { useSnackbar } from '../components/Snackbar';
import TaskDialog from '../components/TaskDialog';
import { errMessage } from '../utils/format';
import { extractInviteToken } from '../utils/invite';

type RoomDialogState = { mode: 'create' } | { mode: 'edit'; room: Room } | null;
type TaskDialogState = { mode: 'create'; roomId: Id } | { mode: 'edit'; task: TaskState } | null;

export default function Board() {
  const { t } = useTranslation();
  const auth = useAuth();
  const boardCtx = useBoard();
  const snackbar = useSnackbar();

  const [switcherAnchor, setSwitcherAnchor] = useState<HTMLElement | null>(null);
  const [createHouseholdOpen, setCreateHouseholdOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [roomDialog, setRoomDialog] = useState<RoomDialogState>(null);
  const [taskDialog, setTaskDialog] = useState<TaskDialogState>(null);
  const [roomToDelete, setRoomToDelete] = useState<Room | null>(null);
  const [roomDeleting, setRoomDeleting] = useState(false);

  const submitJoin = async (): Promise<void> => {
    if (joining) return;
    setJoining(true);
    setJoinError(null);
    try {
      const joined = await auth.joinHousehold(extractInviteToken(joinInput));
      setJoinOpen(false);
      setJoinInput('');
      snackbar.showMessage(t('join.joined', { household: joined.household_name }), 'success');
    } catch (err) {
      setJoinError(errMessage(err));
    } finally {
      setJoining(false);
    }
  };

  const submitRoomName = async (name: string): Promise<void> => {
    if (roomDialog === null) return;
    if (roomDialog.mode === 'create') {
      await boardCtx.createRoom(name);
    } else {
      await boardCtx.updateRoom(roomDialog.room.id, { name });
    }
  };

  const submitTask = async (data: TaskMutationData): Promise<void> => {
    if (taskDialog === null) return;
    if (taskDialog.mode === 'create') {
      await boardCtx.createTask(taskDialog.roomId, data);
    } else {
      await boardCtx.updateTask(taskDialog.task.id, data);
    }
  };

  const handleDeleteRoom = async (): Promise<void> => {
    if (roomToDelete === null) return;
    setRoomDeleting(true);
    try {
      await boardCtx.deleteRoom(roomToDelete.id);
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setRoomDeleting(false);
      setRoomToDelete(null);
    }
  };

  const showSkeletons = !auth.householdsLoaded || (boardCtx.loading && boardCtx.board === null);

  return (
    <Box>
      <AppBar position="sticky">
        <Toolbar>
          <Button
            color="inherit"
            endIcon={<ExpandMoreIcon />}
            onClick={event => setSwitcherAnchor(event.currentTarget)}
            sx={{ textTransform: 'none', maxWidth: '100%' }}
          >
            <Typography component="div" variant="h6" noWrap>
              {auth.currentHousehold?.name ?? t('common.appName')}
            </Typography>
          </Button>
        </Toolbar>
      </AppBar>

      <Menu
        anchorEl={switcherAnchor}
        open={switcherAnchor !== null}
        onClose={() => setSwitcherAnchor(null)}
        MenuListProps={{ dense: true }}
      >
        {auth.households.map(household => (
          <MenuItem
            key={String(household.id)}
            selected={String(household.id) === String(auth.currentHousehold?.id)}
            onClick={() => {
              auth.selectHousehold(household.id);
              setSwitcherAnchor(null);
            }}
          >
            <ListItemText
              primary={household.name}
              secondary={household.role === 'admin' ? t('admin.roleAdmin') : t('admin.roleMember')}
            />
          </MenuItem>
        ))}
        <Divider />
        <MenuItem
          onClick={() => {
            setSwitcherAnchor(null);
            setCreateHouseholdOpen(true);
          }}
        >
          <ListItemIcon>
            <AddIcon />
          </ListItemIcon>
          {t('board.createHousehold')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            setSwitcherAnchor(null);
            setJoinOpen(true);
          }}
        >
          <ListItemIcon>
            <GroupAddIcon />
          </ListItemIcon>
          {t('board.joinHousehold')}
        </MenuItem>
      </Menu>

      <Container maxWidth="md" sx={{ py: 3 }}>
        {showSkeletons ? (
          <Stack spacing={2}>
            {[0, 1, 2].map(index => (
              <Skeleton key={index} variant="rounded" height={150} />
            ))}
          </Stack>
        ) : auth.currentHousehold === null ? (
          <EmptyState title={t('board.noHouseholdTitle')} text={t('board.noHouseholdText')}>
            <Stack spacing={1} sx={{ width: '100%', maxWidth: 320 }}>
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreateHouseholdOpen(true)}>
                {t('board.createHousehold')}
              </Button>
              <Button variant="outlined" startIcon={<GroupAddIcon />} onClick={() => setJoinOpen(true)}>
                {t('board.joinHousehold')}
              </Button>
            </Stack>
          </EmptyState>
        ) : boardCtx.board === null ? (
          boardCtx.error !== null ? (
            <Alert
              severity="error"
              action={
                <Button color="inherit" size="small" onClick={() => void boardCtx.reload()}>
                  {t('common.retry')}
                </Button>
              }
            >
              {boardCtx.error}
            </Alert>
          ) : null
        ) : (
          <Stack spacing={2}>
            {boardCtx.board.rooms.length === 0 && <EmptyState title={t('board.roomsEmpty')} />}
            {boardCtx.board.rooms.map(room => (
              <RoomCard
                key={String(room.id)}
                room={room}
                onCreateTask={() => setTaskDialog({ mode: 'create', roomId: room.id })}
                onEditTask={task => setTaskDialog({ mode: 'edit', task })}
                onDeleteTask={taskId => boardCtx.deleteTask(taskId)}
                onCompleteTask={taskId => {
                  void boardCtx.completeTask(taskId);
                }}
                onEditRoom={() => setRoomDialog({ mode: 'edit', room })}
                onDeleteRoom={() => setRoomToDelete(room)}
              />
            ))}
            <Button
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => setRoomDialog({ mode: 'create' })}
              sx={{ borderStyle: 'dashed', py: 1.5 }}
            >
              {t('board.addRoom')}
            </Button>
          </Stack>
        )}
      </Container>

      <Dialog open={joinOpen} onClose={() => setJoinOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{t('board.joinHousehold')}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          {joinError !== null && <Alert severity="error">{joinError}</Alert>}
          <TextField
            autoFocus
            label={t('board.joinPrompt')}
            value={joinInput}
            onChange={event => setJoinInput(event.target.value)}
            fullWidth
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setJoinOpen(false)} disabled={joining}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="contained"
            disabled={joining || joinInput.trim().length === 0}
            onClick={() => void submitJoin()}
          >
            {joining ? <CircularProgress size={22} /> : t('board.join')}
          </Button>
        </DialogActions>
      </Dialog>

      <NameDialog
        open={createHouseholdOpen}
        title={t('board.createHousehold')}
        label={t('board.householdName')}
        submitLabel={t('board.createHousehold')}
        onSubmit={name => auth.createHousehold(name)}
        onClose={() => setCreateHouseholdOpen(false)}
      />

      <NameDialog
        open={roomDialog !== null}
        title={roomDialog !== null && roomDialog.mode === 'edit' ? t('board.renameRoom') : t('board.addRoom')}
        label={t('board.roomName')}
        submitLabel={t('common.save')}
        initial={roomDialog !== null && roomDialog.mode === 'edit' ? roomDialog.room.name : ''}
        onSubmit={submitRoomName}
        onClose={() => setRoomDialog(null)}
      />

      <TaskDialog
        open={taskDialog !== null}
        mode={taskDialog !== null && taskDialog.mode === 'edit' ? 'edit' : 'create'}
        initial={taskDialog !== null && taskDialog.mode === 'edit' ? taskDialog.task : null}
        members={boardCtx.board?.members ?? []}
        onSubmit={submitTask}
        onClose={() => setTaskDialog(null)}
      />

      <ConfirmDialog
        open={roomToDelete !== null}
        title={t('board.deleteRoom')}
        message={roomToDelete !== null ? t('board.deleteRoomConfirm', { name: roomToDelete.name }) : undefined}
        confirmLabel={t('common.delete')}
        destructive
        busy={roomDeleting}
        onConfirm={() => void handleDeleteRoom()}
        onClose={() => setRoomToDelete(null)}
      />
    </Box>
  );
}

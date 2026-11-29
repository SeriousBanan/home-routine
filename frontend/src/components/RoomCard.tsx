import {
  Add as AddIcon,
  Chair as ChairIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  MoreVert as MoreVertIcon,
} from '@mui/icons-material';
import {
  Avatar,
  Card,
  CardContent,
  CardHeader,
  IconButton,
  List,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Id, Room, TaskState } from '../api/types';
import TaskRow from './TaskRow';

interface RoomCardProps {
  room: Room;
  onCreateTask: () => void;
  onEditTask: (task: TaskState) => void;
  onDeleteTask: (taskId: Id) => Promise<void>;
  onCompleteTask: (taskId: Id) => void;
  onEditRoom: () => void;
  onDeleteRoom: () => void;
}

export default function RoomCard({
  room,
  onCreateTask,
  onEditTask,
  onDeleteTask,
  onCompleteTask,
  onEditRoom,
  onDeleteRoom,
}: RoomCardProps) {
  const { t } = useTranslation();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  return (
    <Card variant="outlined">
      <CardHeader
        avatar={
          <Avatar variant="rounded">
            <ChairIcon />
          </Avatar>
        }
        title={room.name}
        action={
          <Stack direction="row" spacing={0.5}>
            <IconButton aria-label={t('board.addTask')} onClick={onCreateTask}>
              <AddIcon />
            </IconButton>
            <IconButton aria-label={t('common.edit')} onClick={event => setMenuAnchor(event.currentTarget)}>
              <MoreVertIcon />
            </IconButton>
          </Stack>
        }
      />
      <CardContent sx={{ pt: 0 }}>
        {room.tasks.length === 0 ? (
          <Typography color="text.secondary">{t('board.roomTasksEmpty')}</Typography>
        ) : (
          <List disablePadding>
            {room.tasks.map(task => (
              <TaskRow
                key={String(task.id)}
                task={task}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
                onComplete={onCompleteTask}
              />
            ))}
          </List>
        )}
      </CardContent>
      <Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
        <MenuItem
          onClick={() => {
            setMenuAnchor(null);
            onEditRoom();
          }}
        >
          <ListItemIcon>
            <EditIcon />
          </ListItemIcon>
          {t('board.renameRoom')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMenuAnchor(null);
            onDeleteRoom();
          }}
        >
          <ListItemIcon>
            <DeleteIcon color="error" />
          </ListItemIcon>
          <Typography color="error">{t('board.deleteRoom')}</Typography>
        </MenuItem>
      </Menu>
    </Card>
  );
}

import { Add as AddIcon, Remove as RemoveIcon } from '@mui/icons-material';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TaskMutationData } from '../api/board';
import type { Member, TaskState } from '../api/types';
import { errMessage } from '../utils/format';
import { useSnackbar } from './Snackbar';

interface TaskDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: TaskState | null;
  members: Member[];
  onSubmit: (data: TaskMutationData) => Promise<void>;
  onClose: () => void;
}

export default function TaskDialog({ open, mode, initial, members, onSubmit, onClose }: TaskDialogProps) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [name, setName] = useState('');
  const [period, setPeriod] = useState(7);
  const [assignee, setAssignee] = useState('');
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? '');
    setPeriod(initial != null && initial.period_days > 0 ? initial.period_days : 7);
    setAssignee(initial?.assigned_to != null ? String(initial.assigned_to) : '');
    setActive(initial?.active ?? true);
  }, [open, initial]);

  const submit = async (): Promise<void> => {
    const trimmed = name.trim();
    const periodDays = Math.max(1, Math.round(period));
    if (trimmed.length === 0 || submitting) return;
    const member = members.find(m => String(m.id) === assignee) ?? null;
    setSubmitting(true);
    try {
      await onSubmit({
        name: trimmed,
        period_days: periodDays,
        assigned_to: member?.id ?? null,
        active,
      });
      onClose();
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>{mode === 'create' ? t('board.newTaskTitle') : t('board.editTaskTitle')}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 1 }}>
        <TextField
          autoFocus
          label={t('board.taskName')}
          value={name}
          onChange={event => setName(event.target.value)}
          fullWidth
        />
        <Box>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            {t('board.periodDays')}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
            <IconButton onClick={() => setPeriod(p => Math.max(1, p - 1))} aria-label={t('board.periodDays')}>
              <RemoveIcon />
            </IconButton>
            <TextField
              type="number"
              value={period}
              onChange={event => {
                const parsed = Number(event.target.value);
                setPeriod(Number.isFinite(parsed) && parsed >= 1 ? parsed : 1);
              }}
              slotProps={{ htmlInput: { min: 1, inputMode: 'numeric' } }}
              sx={{ width: 96 }}
            />
            <IconButton onClick={() => setPeriod(p => p + 1)} aria-label={t('board.periodDays')}>
              <AddIcon />
            </IconButton>
          </Stack>
          <Typography variant="caption" color="text.secondary" align="center" component="div">
            {t('board.everyDays', { count: Math.max(1, Math.round(period)) })}
          </Typography>
        </Box>
        <FormControl fullWidth>
          <InputLabel id="task-assignee-label">{t('board.assignee')}</InputLabel>
          <Select
            labelId="task-assignee-label"
            value={assignee}
            label={t('board.assignee')}
            onChange={event => setAssignee(event.target.value)}
          >
            <MenuItem value="">{t('board.unassigned')}</MenuItem>
            {members.map(member => (
              <MenuItem key={String(member.id)} value={String(member.id)}>
                {member.display_name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {mode === 'edit' && (
          <FormControlLabel
            control={<Switch checked={active} onChange={event => setActive(event.target.checked)} />}
            label={t('board.active')}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="contained"
          onClick={() => void submit()}
          disabled={submitting || name.trim().length === 0}
        >
          {submitting ? <CircularProgress size={22} /> : t('common.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

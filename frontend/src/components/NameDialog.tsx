import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errMessage } from '../utils/format';
import { useSnackbar } from './Snackbar';

interface NameDialogProps {
  open: boolean;
  title: string;
  label: string;
  submitLabel: string;
  initial?: string;
  onSubmit: (name: string) => Promise<unknown>;
  onClose: () => void;
}

export default function NameDialog({
  open,
  title,
  label,
  submitLabel,
  initial = '',
  onSubmit,
  onClose,
}: NameDialogProps) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [name, setName] = useState(initial);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) setName(initial);
  }, [open, initial]);

  const submit = async (): Promise<void> => {
    const trimmed = name.trim();
    if (trimmed.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(trimmed);
      onClose();
    } catch (err) {
      snackbar.showMessage(errMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          sx={{ mt: 1 }}
          label={label}
          value={name}
          onChange={event => setName(event.target.value)}
        />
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
          {submitting ? <CircularProgress size={22} /> : submitLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

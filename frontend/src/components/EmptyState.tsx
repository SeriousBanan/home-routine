import { Paper, Typography } from '@mui/material';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  text?: string;
  children?: ReactNode;
}

export default function EmptyState({ title, text, children }: EmptyStateProps) {
  return (
    <Paper
      variant="outlined"
      sx={{ p: 4, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}
    >
      <Typography variant="h6">{title}</Typography>
      {text != null && <Typography color="text.secondary">{text}</Typography>}
      {children}
    </Paper>
  );
}

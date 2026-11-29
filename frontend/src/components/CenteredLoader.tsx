import { Box, CircularProgress } from '@mui/material';

export default function CenteredLoader() {
  return (
    <Box sx={{ display: 'flex', minHeight: '60dvh', alignItems: 'center', justifyContent: 'center' }}>
      <CircularProgress />
    </Box>
  );
}

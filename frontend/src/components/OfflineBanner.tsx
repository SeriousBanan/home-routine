import WifiOffIcon from '@mui/icons-material/WifiOff';
import { Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useBoard } from '../api/board';

export default function OfflineBanner() {
  const { t } = useTranslation();
  const { online } = useBoard();
  if (online) return null;
  return (
    <Alert severity="warning" icon={<WifiOffIcon />} sx={{ borderRadius: 0 }}>
      {t('common.offlineBanner')}
    </Alert>
  );
}

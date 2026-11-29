import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initI18n } from './i18n';

async function bootstrap(): Promise<void> {
  // Wait for the active dictionary so the first paint has real strings.
  await initI18n();
  const container = document.getElementById('root');
  if (container === null) throw new Error('Root element not found');
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();

import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PublicClientApplication } from '@azure/msal-browser';
import { AppMsalProvider } from './auth/MsalContext.js';
import { msalConfig } from './auth/msal-config.js';
import { App } from './App.js';
import { registerServiceWorker } from './pwa/register.js';

const msalInstance = new PublicClientApplication(msalConfig);

async function bootstrap() {
  await msalInstance.initialize();
  const root = document.getElementById('root');
  if (!root) return;

  createRoot(root).render(
    <StrictMode>
      <AppMsalProvider instance={msalInstance}>
        <App />
      </AppMsalProvider>
    </StrictMode>,
  );
}

bootstrap().catch(console.error);

void registerServiceWorker();

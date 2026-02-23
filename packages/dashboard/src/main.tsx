import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { PublicClientApplication } from '@azure/msal-browser';
import { MsalProvider } from '@azure/msal-react';
import { msalConfig } from './auth/msal-config.js';
import { router } from './router/index.js';
import { registerServiceWorker } from './pwa/register.js';

const msalInstance = new PublicClientApplication(msalConfig);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <MsalProvider instance={msalInstance}>
        <RouterProvider router={router} />
      </MsalProvider>
    </StrictMode>,
  );
}

void registerServiceWorker();

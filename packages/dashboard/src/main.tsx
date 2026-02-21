import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { PublicClientApplication } from '@azure/msal-browser';
import { MsalProvider } from '@azure/msal-react';
import { msalConfig } from './auth/msal-config.js';
import { router } from './router/index.js';
import { RealtimeProvider } from './realtime/RealtimeProvider.js';

const msalInstance = new PublicClientApplication(msalConfig);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <MsalProvider instance={msalInstance}>
        <RealtimeProvider>
          <RouterProvider router={router} />
        </RealtimeProvider>
      </MsalProvider>
    </StrictMode>,
  );
}

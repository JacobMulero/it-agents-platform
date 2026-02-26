import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { PublicClientApplication, AccountInfo } from '@azure/msal-browser';
import { loginRequest } from './msal-config.js';

interface MsalState {
  instance: PublicClientApplication;
  accounts: AccountInfo[];
  inProgress: boolean;
  isAuthenticated: boolean;
}

const MsalCtx = createContext<MsalState | null>(null);

export function AppMsalProvider({ instance, children }: { instance: PublicClientApplication; children: ReactNode }) {
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [inProgress, setInProgress] = useState(true);

  useEffect(() => {
    instance.handleRedirectPromise()
      .then((response) => {
        if (response?.account) {
          instance.setActiveAccount(response.account);
        }
        setAccounts(instance.getAllAccounts());
      })
      .catch(() => {
        setAccounts(instance.getAllAccounts());
      })
      .finally(() => setInProgress(false));
  }, [instance]);

  return (
    <MsalCtx.Provider value={{ instance, accounts, inProgress, isAuthenticated: accounts.length > 0 }}>
      {children}
    </MsalCtx.Provider>
  );
}

export function useAppMsal() {
  const ctx = useContext(MsalCtx);
  if (!ctx) throw new Error('useAppMsal must be used within AppMsalProvider');
  return ctx;
}

export function useAuthToken() {
  const { instance, accounts } = useAppMsal();

  const getToken = useCallback(async (): Promise<string> => {
    const account = accounts[0];
    try {
      const response = await instance.acquireTokenSilent({
        ...loginRequest,
        account: account ?? undefined,
      });
      return response.accessToken;
    } catch {
      instance.acquireTokenRedirect(loginRequest);
      throw new Error('Token acquisition failed, redirecting to login');
    }
  }, [instance, accounts]);

  return { getToken };
}

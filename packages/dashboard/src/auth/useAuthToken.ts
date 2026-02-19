import { useCallback } from 'react';
import { useMsal } from '@azure/msal-react';
import { loginRequest } from './msal-config.js';

export function useAuthToken() {
  const { instance, accounts } = useMsal();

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

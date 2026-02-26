import { useEffect, type ReactNode } from 'react';
import { useAppMsal } from './MsalContext.js';
import { loginRequest } from './msal-config.js';

interface AuthGuardProps {
  children: ReactNode;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const { instance, inProgress, isAuthenticated } = useAppMsal();

  useEffect(() => {
    if (!isAuthenticated && !inProgress) {
      instance.loginRedirect(loginRequest);
    }
  }, [isAuthenticated, inProgress, instance]);

  if (inProgress) {
    return <div>Authenticating...</div>;
  }

  if (!isAuthenticated) {
    return null;
  }

  return <>{children}</>;
}

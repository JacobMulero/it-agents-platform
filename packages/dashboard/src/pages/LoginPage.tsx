import { useMsal } from '@azure/msal-react';
import { loginRequest } from '../auth/msal-config.js';

export function LoginPage() {
  const { instance } = useMsal();

  const handleLogin = () => {
    instance.loginRedirect(loginRequest);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
      <h1>IT Agents Platform</h1>
      <p>Sign in to access your dashboard</p>
      <button onClick={handleLogin}>Sign in with Microsoft</button>
    </div>
  );
}

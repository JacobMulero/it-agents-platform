import { useAppMsal } from '../auth/MsalContext.js';
import { loginRequest } from '../auth/msal-config.js';

export function LoginPage() {
  const { instance } = useAppMsal();

  const handleLogin = () => {
    instance.loginRedirect(loginRequest);
  };

  return (
    <div className="flex flex-col items-center justify-center h-screen bg-slate-950">
      <h1 className="text-3xl font-bold text-slate-100 mb-2">IT Agents Platform</h1>
      <p className="text-slate-400 mb-8">Sign in to access your dashboard</p>
      <button
        onClick={handleLogin}
        className="bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md px-6 py-3 transition-colors"
      >
        Sign in with Microsoft
      </button>
    </div>
  );
}

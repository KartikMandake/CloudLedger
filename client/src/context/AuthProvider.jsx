import { useEffect, useState } from 'react';
import { AuthContext } from './auth-context.js';
import { authService } from '../services/auth.js';

const anonymous = {
  status: 'anonymous',
  user: null,
  workspace: null,
  error: null,
};
async function readSession(signal) {
  try {
    const data = await authService.me(signal);
    return {
      status: 'authenticated',
      user: data.user,
      workspace: data.workspace,
      error: null,
    };
  } catch (error) {
    return error.status === 401
      ? anonymous
      : {
          ...anonymous,
          status: 'error',
          error:
            'We could not restore your session. Check your connection and try again.',
        };
  }
}
export default function AuthProvider({ children }) {
  const [session, setSession] = useState({ ...anonymous, status: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    void readSession(controller.signal).then((value) => {
      if (!controller.signal.aborted) setSession(value);
    });
    const expired = () => setSession(anonymous);
    window.addEventListener('cloudledger:session-expired', expired);
    return () => {
      controller.abort();
      window.removeEventListener('cloudledger:session-expired', expired);
    };
  }, []);
  const signIn = async (method, input) => {
    const data = await authService[method](input);
    setSession({
      status: 'authenticated',
      user: data.user,
      workspace: data.workspace,
      error: null,
    });
  };
  const logout = async () => {
    try {
      await authService.logout();
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    setSession(anonymous);
  };
  return (
    <AuthContext.Provider
      value={{
        ...session,
        login: (input) => signIn('login', input),
        register: (input) => signIn('register', input),
        logout,
        retry: () => {
          setSession((current) => ({
            ...current,
            status: 'loading',
            error: null,
          }));
          void readSession().then(setSession);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

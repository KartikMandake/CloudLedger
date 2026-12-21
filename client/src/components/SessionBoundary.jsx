import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

export function SessionStatus() {
  const { status, error, retry } = useAuth();
  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-6">
      <div className="max-w-md text-center">
        <p role="status" className="text-muted">
          {status === 'loading' ? 'Restoring your session…' : error}
        </p>
        {status === 'error' && (
          <button onClick={retry} className="auth-button mt-5">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  return status === 'authenticated' ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace state={{ from: location.pathname }} />
  );
}
export function GuestRoute() {
  const { status } = useAuth();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  return status === 'authenticated' ? (
    <Navigate to="/dashboard" replace />
  ) : (
    <Outlet />
  );
}
export function RootRoute() {
  const { status } = useAuth();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  return (
    <Navigate
      to={status === 'authenticated' ? '/dashboard' : '/login'}
      replace
    />
  );
}

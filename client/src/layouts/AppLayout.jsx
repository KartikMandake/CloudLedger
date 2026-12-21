import { NavLink, Outlet } from 'react-router-dom';
import Brand from '../components/Brand.jsx';
import { useAuth } from '../hooks/useAuth.js';

export default function AppLayout() {
  const { status } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-canvas font-auth text-ink">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <Brand />
          <NavLink
            to={status === 'authenticated' ? '/dashboard' : '/login'}
            className="text-sm font-semibold text-accent hover:underline"
          >
            {status === 'authenticated' ? 'Go to dashboard' : 'Sign in'}
          </NavLink>
        </div>
      </header>
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-5xl flex-1 items-center px-6 py-16"
      >
        <Outlet />
      </main>
      <footer className="border-t border-line bg-white">
        <div className="mx-auto max-w-5xl px-6 py-5 text-xs text-muted">
          CloudLedger · Cloud FinOps &amp; Cost Optimization Platform
        </div>
      </footer>
    </div>
  );
}

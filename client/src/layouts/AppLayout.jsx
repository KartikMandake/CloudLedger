import { Cloud, LayoutGrid, ArrowUpRight } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

export default function AppLayout() {
  const { status } = useAuth();
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-6 py-5">
          <NavLink
            to="/"
            aria-label="CloudLedger home"
            className="flex items-center gap-3 font-bold tracking-tight"
          >
            <span className="rounded-xl bg-slate-900 p-2 text-white">
              <Cloud size={23} />
            </span>
            <span className="text-xl">CloudLedger</span>
          </NavLink>
          <div className="flex items-center gap-4">
            <NavLink
              to={status === 'authenticated' ? '/dashboard' : '/login'}
              className="text-sm font-semibold text-teal-800"
            >
              {status === 'authenticated' ? 'My workspace' : 'Sign in'}
            </NavLink>
            <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
              Phase 02 · Authentication
            </span>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-8 md:grid-cols-[190px_1fr]">
        <nav aria-label="Main navigation">
          <NavLink
            to="/"
            className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold shadow-sm"
          >
            <LayoutGrid size={18} /> Overview{' '}
            <ArrowUpRight size={14} className="ml-auto text-slate-400" />
          </NavLink>
          <p className="px-4 pt-5 text-xs leading-6 text-slate-500">
            Cloud FinOps &amp; Cost Optimization Platform
          </p>
          {status === 'authenticated' && (
            <NavLink
              to="/cloud-accounts"
              className="mt-4 flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-teal-800"
            >
              <Cloud size={18} /> Cloud accounts
            </NavLink>
          )}
        </nav>
        <main id="main-content">
          <Outlet />
        </main>
      </div>
      <footer className="mx-auto max-w-6xl px-6 py-8 text-xs text-slate-500">
        CloudLedger · Development foundation
      </footer>
    </div>
  );
}

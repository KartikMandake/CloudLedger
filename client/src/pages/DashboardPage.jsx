import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import HealthStatus from '../components/HealthStatus.jsx';

export default function DashboardPage() {
  const { user, workspace, logout } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const signOut = async () => {
    setPending(true);
    setError('');
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch {
      setError('Unable to sign out. Check your connection and try again.');
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">
            {workspace.name}
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            Welcome, {user.displayName}.
          </h1>
          <p className="mt-3 text-sm text-slate-500">
            Your private workspace is ready.
          </p>
        </div>
        <button
          onClick={signOut}
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold disabled:opacity-50"
        >
          <LogOut size={15} />
          {pending ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <HealthStatus />
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">A foundation for better decisions</h2>
        <p className="mt-3 text-sm leading-7 text-slate-500">
          Cloud connections, cost analytics, budgets, and recommendations will
          arrive in later phases. No cloud accounts are connected yet.
        </p>
      </section>
    </div>
  );
}

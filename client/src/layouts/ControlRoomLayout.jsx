import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Cloud,
  LayoutGrid,
  Upload,
  History,
  Menu,
  LogOut,
  ChartNoAxesCombined,
  TrendingUp,
  Wallet,
  Bell,
  AlertTriangle,
  Server,
  SlidersHorizontal,
  Compass,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { apiRequest } from '../services/api.js';

const navGroups = [
  {
    label: 'Overview',
    items: [['/dashboard', 'Dashboard', LayoutGrid]],
  },
  {
    label: 'Cost Intelligence',
    items: [
      ['/analytics', 'Cost explorer', ChartNoAxesCombined],
      ['/forecast', 'Forecast', TrendingUp],
    ],
  },
  {
    label: 'Governance',
    items: [
      ['/budgets', 'Budgets', Wallet],
      ['/alerts', 'Alerts', Bell],
    ],
  },
  {
    label: 'Investigations',
    items: [['/anomalies', 'Anomalies', AlertTriangle]],
  },
  {
    label: 'Optimization',
    items: [
      ['/resources', 'Resources', Server],
      ['/recommendations', 'Recommendations', SlidersHorizontal],
    ],
  },
  {
    label: 'Insights',
    items: [['/advisor', 'Advisor', Compass]],
  },
  {
    label: 'Configuration',
    items: [
      ['/cloud-accounts', 'Cloud accounts', Cloud],
      ['/billing/import', 'Billing import', Upload],
      ['/sync-history', 'Sync history', History],
    ],
  },
];

export default function ControlRoomLayout() {
  const { user, workspace, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const fetchCount = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const data = await apiRequest('/budget-alerts/unread-count', {
          signal: controller.signal,
        });
        if (active && typeof data?.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        }
      } catch {
        // Keep previous count silently; page-level queries display errors.
      }
    };
    fetchCount();
    const timer = setInterval(fetchCount, 30000);
    window.addEventListener('cloudledger:alerts-updated', fetchCount);
    document.addEventListener('visibilitychange', fetchCount);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('cloudledger:alerts-updated', fetchCount);
      document.removeEventListener('visibilitychange', fetchCount);
    };
  }, []);

  const signOut = async () => {
    setPending(true);
    try {
      await logout();
      navigate('/login');
    } catch {
      setError('Unable to sign out. Try again.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas font-auth text-ink md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="flex min-w-0 flex-col bg-ink text-white md:sticky md:top-0 md:h-screen md:overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-5">
          <NavLink
            to="/dashboard"
            className="flex items-center gap-2 text-lg font-semibold"
          >
            <Cloud size={22} className="text-mint" /> CloudLedger
          </NavLink>
          <button
            className="rounded p-1 md:hidden"
            aria-label="Toggle navigation"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Menu size={21} />
          </button>
        </div>
        <p className="hidden px-5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mint md:block">
          FinOps Control Room
        </p>
        <nav
          aria-label="Workspace navigation"
          className={`${open ? 'block' : 'hidden'} my-4 space-y-4 px-3 md:block`}
        >
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map(([path, label, Icon]) => (
                  <NavLink
                    key={path}
                    to={path}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-md border-l-2 px-3 py-2 text-xs transition ${isActive ? 'border-mint bg-white/10 font-semibold text-mint' : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'}`
                    }
                  >
                    <Icon size={16} />
                    <span className="flex-1">{label}</span>
                    {path === '/alerts' && unreadCount > 0 && (
                      <span
                        aria-label={`${unreadCount} unread alerts`}
                        className="rounded-full bg-mint px-2 py-0.5 font-mono text-[10px] font-semibold text-ink"
                      >
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div
          className={`${open ? 'block' : 'hidden'} mt-auto border-t border-white/10 px-5 py-4 md:block`}
        >
          <p className="truncate text-xs font-semibold">{user.displayName}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">
            {workspace.name}
          </p>
          <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-mint">
            USD · UTC
          </p>
          <button
            className="mt-3 inline-flex items-center gap-2 text-xs text-slate-300 hover:text-white disabled:opacity-50"
            onClick={signOut}
            disabled={pending}
          >
            <LogOut size={13} />
            {pending ? 'Signing out…' : 'Sign out'}
          </button>
          {error && (
            <p role="alert" className="mt-2 text-xs text-red-200">
              {error}
            </p>
          )}
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-7 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}

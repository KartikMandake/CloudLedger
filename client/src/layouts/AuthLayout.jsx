import { Fragment } from 'react';
import { Cloud, ShieldCheck } from 'lucide-react';
import Brand from '../components/Brand.jsx';

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen bg-canvas font-auth lg:grid lg:grid-cols-[0.95fr_1.05fr]">
      <aside className="auth-story relative overflow-hidden bg-ink px-7 py-7 text-white sm:px-12 lg:flex lg:min-h-screen lg:flex-col lg:px-14 lg:py-10">
        <div className="flex items-center justify-between gap-4">
          <Brand light />
          <span className="rounded-full border border-mint/25 px-3 py-1 text-[11px] font-semibold text-mint">
            FINOPS
          </span>
        </div>
        <div className="relative z-10 hidden max-w-lg flex-1 flex-col justify-center py-14 lg:flex">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-mint">
            Clarity starts here
          </p>
          <h1 className="mt-5 text-[40px] leading-[48px] font-semibold tracking-[-0.025em]">
            A clearer view.
            <br />A smarter <span className="text-mint">cloud.</span>
          </h1>
          <p className="mt-6 text-base leading-6 text-slate-300">
            Bring your cloud costs into perspective. One workspace for the
            decisions that move your business forward.
          </p>
          <div
            aria-hidden="true"
            className="mt-10 rounded-2xl border border-white/10 bg-white/[0.035] p-6"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.18em] text-slate-400">
                Your cloud, connected
              </span>
              <Cloud size={18} className="text-mint" />
            </div>
            <div className="mt-6 flex items-center justify-between gap-3">
              {['AWS', 'Azure', 'GCP'].map((label, index) => (
                <Fragment key={label}>
                  {index > 0 && (
                    <span className="h-px min-w-4 flex-1 bg-white/20" />
                  )}
                  <span className="flex-1 rounded-lg border border-white/15 bg-white/[0.035] px-3.5 py-3 text-center text-xs text-white">
                    {label}
                  </span>
                </Fragment>
              ))}
            </div>
          </div>
        </div>
        <p className="relative hidden items-center gap-2 text-xs text-slate-400 lg:flex">
          <ShieldCheck size={15} className="text-mint" /> Multi-cloud cost
          visibility, budgets, and optimization.
        </p>
      </aside>
      <main className="flex min-h-[calc(100vh-100px)] flex-col px-6 py-9 sm:px-12 lg:min-h-screen lg:px-16 lg:py-10">
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-[410px] py-5">{children}</div>
        </div>
        <p className="mt-8 text-center text-[11px] text-muted">
          CloudLedger / Cloud FinOps &amp; Cost Optimization
        </p>
      </main>
    </div>
  );
}

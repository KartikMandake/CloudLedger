import { ArrowRight } from 'lucide-react';
import HealthStatus from '../components/HealthStatus.jsx';

export default function OverviewPage() {
  return (
    <div className="space-y-7">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">
          A clearer view of cloud costs
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Your cloud. In perspective.
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-7 text-slate-500">
          The foundation for understanding spend, planning budgets, and finding
          opportunities across your cloud infrastructure.
        </p>
      </div>
      <HealthStatus />
      <section
        className="rounded-2xl bg-slate-900 p-7 text-white"
        aria-labelledby="next-title"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="next-title" className="font-semibold">
            Built for what comes next
          </h2>
          <ArrowRight size={20} className="text-teal-300" />
        </div>
        <p className="mt-3 text-sm leading-7 text-slate-300">
          Multi-cloud spend, budgets, anomalies, forecasts, and optimization
          recommendations will arrive in later phases.
        </p>
        <p className="mt-5 text-xs font-medium text-teal-300">
          Foundation only · No cloud accounts connected
        </p>
      </section>
    </div>
  );
}

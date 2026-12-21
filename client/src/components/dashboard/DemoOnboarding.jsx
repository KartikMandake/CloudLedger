import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, Sparkles, Cloud, Upload } from 'lucide-react';
import { billingApi } from '../../services/billing.js';
import { optimizationApi } from '../../services/optimization.js';
import { apiRequest } from '../../services/api.js';
import { Feedback } from '../billing/DataUI.jsx';

export default function DemoOnboarding({ onComplete }) {
  const [steps, setSteps] = useState({
    billing: false,
    resources: false,
    budget: false,
  });
  const [busy, setBusy] = useState(false);
  const [includeSampleBudget, setIncludeSampleBudget] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function runDemoSetup() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (!steps.billing) {
        setStatus(
          'Initializing multi-cloud demo billing (2,520 records) and detecting anomalies…',
        );
        await billingApi.initialize();
        setSteps((prev) => ({ ...prev, billing: true }));
      }
      if (!steps.resources) {
        setStatus(
          'Initializing simulated resource inventory, telemetry, and recommendations…',
        );
        await optimizationApi.initDemoResources();
        setSteps((prev) => ({ ...prev, resources: true }));
      }
      if (includeSampleBudget && !steps.budget) {
        setStatus('Creating optional sample monthly guardrail budget…');
        await apiRequest('/dashboard/onboarding/sample-budget', {
          method: 'POST',
          body: '{}',
        });
        setSteps((prev) => ({ ...prev, budget: true }));
      }
      window.dispatchEvent(new Event('cloudledger:alerts-updated'));
      setStatus('Demo workspace ready.');
      onComplete();
    } catch (err) {
      setError(
        err.message ||
          'One onboarding step failed. Click Resume demo setup to retry safely.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Workspace onboarding"
      className="room-panel grid gap-6 p-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"
    >
      <div>
        <p className="room-eyebrow">First-run setup</p>
        <h2 className="mt-2 text-xl font-semibold">
          Explore CloudLedger with deterministic multi-cloud data
        </h2>
        <p className="mt-2 text-sm leading-6 opacity-75">
          No AWS, Azure, GCP, or LLM credentials are required. Initialize a
          repeatable sandbox workspace with 2,520 daily USD billing records,
          statistical anomaly spikes, 18 resource inventory fixtures, and
          optimization rules.
        </p>

        <ul className="mt-4 space-y-2 text-xs">
          {[
            [
              steps.billing,
              'Initialize AWS/Azure/GCP demo billing & run anomaly detection',
            ],
            [
              steps.resources,
              'Seed resource inventory, daily telemetry & optimization rules',
            ],
            [
              steps.budget,
              'Create optional sample monthly guardrail budget ($5,000.00)',
            ],
          ].map(([done, label]) => (
            <li key={label} className="flex items-center gap-2">
              {done ? (
                <CheckCircle2 size={15} className="text-accent" />
              ) : (
                <Circle size={15} className="opacity-40" />
              )}
              <span>{label}</span>
            </li>
          ))}
        </ul>

        <label className="mt-4 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={includeSampleBudget}
            onChange={(e) => setIncludeSampleBudget(e.target.checked)}
            disabled={busy || steps.budget}
          />
          Include optional sample monthly budget (idempotent, never duplicates)
        </label>

        {error && (
          <div className="mt-4">
            <Feedback error={error} />
          </div>
        )}
        {status && !error && (
          <p role="status" className="mt-4 text-xs text-accent">
            {status}
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            className="room-button"
            disabled={busy}
            onClick={runDemoSetup}
          >
            <Sparkles size={14} />
            {busy
              ? 'Setting up…'
              : steps.billing || steps.resources
                ? 'Resume demo setup'
                : 'Explore demo workspace'}
          </button>
        </div>
      </div>

      <div className="flex flex-col justify-between rounded-md border border-line bg-canvas p-5">
        <div>
          <p className="room-eyebrow">Bring your own data</p>
          <h3 className="mt-2 text-base font-semibold">
            Add a cloud account or import CSV billing
          </h3>
          <p className="mt-2 text-xs leading-5 opacity-75">
            Create an AWS, Azure, or GCP CSV-import account and upload daily
            aggregated USD billing rows. Telemetry is never synthesized for
            user-imported accounts.
          </p>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/cloud-accounts/new" className="room-secondary">
            <Cloud size={14} /> Add cloud account
          </Link>
          <Link to="/billing/import" className="room-secondary">
            <Upload size={14} /> Import CSV
          </Link>
        </div>
      </div>
    </section>
  );
}

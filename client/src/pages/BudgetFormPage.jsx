import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { budgetApi } from '../services/budgets.js';
import {
  currentUtcMonth,
  minorToInput,
  parseUsdToMinor,
} from '../utils/budgets.js';
import { Feedback } from '../components/billing/DataUI.jsx';

function BudgetFormInner({ existing, accounts }) {
  const navigate = useNavigate();
  const initialScope = existing?.scope || {};
  const [name, setName] = useState(existing?.name || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [amount, setAmount] = useState(
    existing ? minorToInput(existing.amountMinor) : '',
  );
  const [startMonth, setStartMonth] = useState(
    existing?.startMonth || currentUtcMonth(),
  );
  const [provider, setProvider] = useState(initialScope.provider || '');
  const [cloudAccountId, setCloudAccountId] = useState(
    initialScope.cloudAccountId || '',
  );
  const [service, setService] = useState(initialScope.service || '');
  const [region, setRegion] = useState(initialScope.region || '');
  const [project, setProject] = useState(
    initialScope.projectMissing ? '__unallocated' : initialScope.project || '',
  );
  const [team, setTeam] = useState(
    initialScope.teamMissing ? '__unallocated' : initialScope.team || '',
  );
  const [environment, setEnvironment] = useState(
    initialScope.environmentMissing
      ? '__unallocated'
      : initialScope.environment || '',
  );
  const [thresholds, setThresholds] = useState(
    existing?.thresholdsBps
      ? existing.thresholdsBps.map((bps) => String(bps / 100))
      : ['50', '80', '100'],
  );
  const [newThreshold, setNewThreshold] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  const filteredAccounts = provider
    ? accounts.filter((a) => a.provider === provider)
    : accounts;

  function addThreshold() {
    const raw = newThreshold.trim();
    const parsed = Number(raw);
    if (!raw || !Number.isFinite(parsed) || parsed < 0.01 || parsed > 1000) {
      setError('Enter a threshold percentage between 0.01 and 1000.');
      return;
    }
    const bps = Math.round(parsed * 100);
    if (thresholds.some((t) => Math.round(Number(t) * 100) === bps)) {
      setError('Duplicate threshold percentage.');
      return;
    }
    if (thresholds.length >= 10) {
      setError('At most 10 thresholds are allowed.');
      return;
    }
    setError('');
    setThresholds(
      [...thresholds, String(bps / 100)].sort((a, b) => Number(a) - Number(b)),
    );
    setNewThreshold('');
  }

  function removeThreshold(value) {
    if (thresholds.length <= 1) {
      setError('Keep at least one alert threshold.');
      return;
    }
    setThresholds(thresholds.filter((item) => item !== value));
  }

  async function onSubmit(event) {
    event.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setError('Budget name must be 2–80 characters.');
      return;
    }
    const amountMinor = parseUsdToMinor(amount);
    if (!amountMinor) {
      setError(
        'Enter a strictly positive USD amount with up to 2 decimal places.',
      );
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(startMonth)) {
      setError('Enter a valid UTC start month (YYYY-MM).');
      return;
    }
    const thresholdsBps = thresholds.map((t) => Math.round(Number(t) * 100));
    if (
      !thresholdsBps.length ||
      thresholdsBps.some((v) => !Number.isSafeInteger(v) || v < 1 || v > 100000)
    ) {
      setError('Provide 1–10 valid percentage thresholds.');
      return;
    }

    const scope = {
      provider: provider || null,
      cloudAccountId: cloudAccountId || null,
      service: service.trim() || null,
      region: region.trim() || null,
      project: project === '__unallocated' ? null : project.trim() || null,
      team: team === '__unallocated' ? null : team.trim() || null,
      environment:
        environment === '__unallocated' ? null : environment.trim() || null,
      projectMissing: project === '__unallocated',
      teamMissing: team === '__unallocated',
      environmentMissing: environment === '__unallocated',
    };

    const payload = {
      name: trimmedName,
      description: description.trim(),
      amountMinor,
      scope,
      thresholdsBps: [...new Set(thresholdsBps)].sort((a, b) => a - b),
      startMonth,
    };

    setPending(true);
    try {
      const data = existing
        ? await budgetApi.update(existing.id, payload)
        : await budgetApi.create(payload);
      navigate(`/budgets/${data.budget.id}`);
    } catch (err) {
      setError(err.message || 'Unable to save budget.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="room-panel space-y-6 p-6" noValidate>
      <Feedback error={error} />
      <div className="grid gap-5 md:grid-cols-2">
        <label className="analytics-field md:col-span-2">
          Budget name
          <input
            aria-label="Budget name"
            className="room-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            required
            placeholder="e.g., AWS Production Compute"
          />
        </label>
        <label className="analytics-field md:col-span-2">
          Description (optional)
          <input
            aria-label="Description"
            className="room-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={280}
            placeholder="Context for stakeholders and alert reviews"
          />
        </label>
        <label className="analytics-field">
          Monthly limit (USD)
          <input
            aria-label="Monthly limit (USD)"
            className="room-input font-mono"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            placeholder="500.00"
          />
        </label>
        <label className="analytics-field">
          Start month (UTC YYYY-MM)
          <input
            type="month"
            aria-label="Start month"
            className="room-input font-mono"
            value={startMonth}
            onChange={(e) => setStartMonth(e.target.value)}
            required
          />
        </label>
      </div>

      <fieldset className="rounded-md border border-line p-4">
        <legend className="px-2 text-xs font-semibold">
          Scope filters (leave blank for entire workspace)
        </legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="analytics-field">
            Provider
            <select
              aria-label="Provider"
              className="room-input"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setCloudAccountId('');
              }}
            >
              <option value="">All providers</option>
              <option value="AWS">AWS</option>
              <option value="AZURE">Azure</option>
              <option value="GCP">GCP</option>
            </select>
          </label>
          <label className="analytics-field">
            Cloud account
            <select
              aria-label="Cloud account"
              className="room-input"
              value={cloudAccountId}
              onChange={(e) => setCloudAccountId(e.target.value)}
            >
              <option value="">All accounts</option>
              {filteredAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountName || a.name} ({a.provider}
                  {a.status === 'ARCHIVED' ? ', archived' : ''})
                </option>
              ))}
            </select>
          </label>
          <label className="analytics-field">
            Service
            <input
              aria-label="Service"
              className="room-input"
              value={service}
              onChange={(e) => setService(e.target.value)}
              maxLength={120}
              placeholder="Exact match (e.g., EC2)"
            />
          </label>
          <label className="analytics-field">
            Region
            <input
              aria-label="Region"
              className="room-input"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              maxLength={64}
              placeholder="Exact match (e.g., us-east-1)"
            />
          </label>
          <label className="analytics-field">
            Project tag
            <input
              aria-label="Project tag"
              className="room-input"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              maxLength={80}
              placeholder="Value or __unallocated"
            />
          </label>
          <label className="analytics-field">
            Team tag
            <input
              aria-label="Team tag"
              className="room-input"
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              maxLength={80}
              placeholder="Value or __unallocated"
            />
          </label>
          <label className="analytics-field">
            Environment tag
            <input
              aria-label="Environment tag"
              className="room-input"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              maxLength={80}
              placeholder="Value or __unallocated"
            />
          </label>
        </div>
      </fieldset>

      <fieldset className="rounded-md border border-line p-4">
        <legend className="px-2 text-xs font-semibold">
          Alert thresholds (%)
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {thresholds.map((value) => (
            <span
              key={value}
              className="inline-flex items-center gap-2 rounded border border-line bg-canvas px-3 py-1.5 font-mono text-xs"
            >
              {value}%
              <button
                type="button"
                aria-label={`Remove ${value}% threshold`}
                onClick={() => removeThreshold(value)}
                className="text-muted hover:text-red-700"
              >
                <Trash2 size={12} />
              </button>
            </span>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="analytics-field">
            Add threshold (%)
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="1000"
              aria-label="Add threshold percentage"
              className="room-input w-32 font-mono"
              value={newThreshold}
              onChange={(e) => setNewThreshold(e.target.value)}
              placeholder="90"
            />
          </label>
          <button
            type="button"
            className="room-secondary"
            onClick={addThreshold}
          >
            <Plus size={14} /> Add
          </button>
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Highest threshold below 100% acts as the WARNING status marker.
          Thresholds reaching or exceeding 100% still generate alerts when
          crossed.
        </p>
      </fieldset>

      {existing && (
        <p className="rounded border border-line bg-canvas px-4 py-3 text-xs text-muted">
          Editing updates the current month&apos;s active configuration and
          future months. Previous closed monthly periods and existing alert
          records remain immutable.
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button className="room-button" type="submit" disabled={pending}>
          {pending
            ? 'Saving…'
            : existing
              ? 'Save changes'
              : 'Create monthly budget'}
        </button>
        <Link
          to={existing ? `/budgets/${existing.id}` : '/budgets'}
          className="room-secondary"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

export default function BudgetFormPage({ edit = false }) {
  const { id } = useParams();
  const detailQuery = useApiQuery(edit && id ? `/budgets/${id}` : null);
  const accountsQuery = useApiQuery('/cloud-accounts?limit=100');

  const accounts = accountsQuery.data?.items || [];
  const existing = edit ? detailQuery.data?.budget : null;

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/budgets" className="room-text-button mb-4">
        <ArrowLeft size={14} /> Back to budgets
      </Link>
      <header className="mb-6">
        <p className="room-eyebrow">FinOps Control Room / Budgets</p>
        <h1 className="room-title">
          {edit ? 'Edit budget' : 'Create monthly budget'}
        </h1>
        <p className="mt-2 text-xs text-muted">
          Recurring USD calendar-month budgets (UTC). Spend is evaluated from
          existing daily CostRecord entries.
        </p>
      </header>
      {(edit && detailQuery.loading) || accountsQuery.loading ? (
        <p role="status" className="room-panel p-6 text-sm text-muted">
          Loading budget form…
        </p>
      ) : edit && detailQuery.error ? (
        <Feedback error={detailQuery.error} />
      ) : (
        <BudgetFormInner
          key={existing?.id || 'new'}
          existing={existing}
          accounts={accounts}
        />
      )}
    </div>
  );
}

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Server, RefreshCw, Moon, Sun, Sparkles } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { optimizationApi } from '../services/optimization.js';
import { money } from '../utils/analytics.js';
import { RESOURCE_TYPE_LABELS } from '../utils/optimization.js';
import {
  Feedback,
  Pagination,
  ProviderBadge,
} from '../components/billing/DataUI.jsx';

export default function ResourcesPage() {
  const [params, setParams] = useSearchParams();
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', message: '' });

  const page = Number(params.get('page') || 1);
  const qs = params.toString();
  const query = useApiQuery(`/resources${qs ? `?${qs}` : ''}`);

  function updateFilter(changes) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (!v) next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next);
  }

  async function initDemo() {
    setBusy(true);
    setFeedback({ error: '', message: '' });
    try {
      const result = await optimizationApi.initDemoResources();
      setFeedback({
        error: '',
        message: `Initialized ${result.resourcesUpserted} simulated resources and ${result.observationsUpserted} new daily observations across ${result.accountsProcessed} demo account(s).`,
      });
      query.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Unable to initialize demo resources.',
        message: '',
      });
    } finally {
      setBusy(false);
    }
  }

  const data = query.data;

  return (
    <div className="analytics-surface" data-theme={dark ? 'dark' : 'light'}>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">FinOps Control Room / Inventory</p>
          <h1 className="room-title">Resource inventory</h1>
          <p className="mt-2 text-xs opacity-70">
            Normalized compute and block storage metadata. Simulated demo
            inventory is clearly labeled and does not connect to live cloud
            APIs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="room-secondary" onClick={query.reload}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            className="room-secondary"
            aria-label={dark ? 'Use light theme' : 'Use dark theme'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button className="room-button" disabled={busy} onClick={initDemo}>
            <Sparkles size={14} />
            {busy ? 'Initializing…' : 'Initialize demo resources'}
          </button>
        </div>
      </header>

      {feedback.error || feedback.message ? (
        <div className="mb-5">
          <Feedback error={feedback.error} message={feedback.message} />
        </div>
      ) : null}

      <form
        className="room-panel mb-5 flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          updateFilter({
            search: String(form.get('search') || '').trim(),
            page: 1,
          });
        }}
        aria-label="Resource filters"
      >
        <label className="analytics-field">
          Provider
          <select
            aria-label="Provider"
            className="room-input"
            value={params.get('provider') || ''}
            onChange={(e) =>
              updateFilter({ provider: e.target.value, page: 1 })
            }
          >
            <option value="">All providers</option>
            <option value="AWS">AWS</option>
            <option value="AZURE">Azure</option>
            <option value="GCP">GCP</option>
          </select>
        </label>
        <label className="analytics-field">
          Resource type
          <select
            aria-label="Resource type"
            className="room-input"
            value={params.get('resourceType') || ''}
            onChange={(e) =>
              updateFilter({ resourceType: e.target.value, page: 1 })
            }
          >
            <option value="">All types</option>
            <option value="COMPUTE_INSTANCE">Compute instance</option>
            <option value="BLOCK_STORAGE">Block storage</option>
          </select>
        </label>
        <label className="analytics-field">
          Attachment
          <select
            aria-label="Attachment state"
            className="room-input"
            value={params.get('attachmentState') || ''}
            onChange={(e) =>
              updateFilter({ attachmentState: e.target.value, page: 1 })
            }
          >
            <option value="">All</option>
            <option value="ATTACHED">Attached</option>
            <option value="UNATTACHED">Unattached</option>
          </select>
        </label>
        <label className="analytics-field">
          Search
          <input
            name="search"
            className="room-input w-44"
            defaultValue={params.get('search') || ''}
            placeholder="Name or ID"
          />
        </label>
        <button className="room-secondary" type="submit">
          Search
        </button>
      </form>

      {query.loading && (
        <p role="status" className="room-panel p-8 text-sm">
          Loading resource inventory…
        </p>
      )}
      {query.error && (
        <div className="room-panel p-6">
          <Feedback error={query.error} />
          <button className="room-secondary mt-4" onClick={query.reload}>
            Retry
          </button>
        </div>
      )}

      {data && !data.items.length && (
        <div className="room-panel p-10 text-center">
          <Server size={24} className="mx-auto opacity-60" />
          <h2 className="mt-3 text-base font-semibold">
            No resources in inventory
          </h2>
          <p className="mt-2 text-sm opacity-70">
            Initialize demo cloud accounts on Cloud Accounts first, then click{' '}
            <strong>Initialize demo resources</strong> or import resources via
            API.
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="room-panel overflow-x-auto">
            <table className="room-table">
              <thead>
                <tr>
                  <th>Resource</th>
                  <th>Provider &amp; account</th>
                  <th>Type &amp; config</th>
                  <th>State</th>
                  <th>Telemetry</th>
                  <th>Monthly estimate</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td className="min-w-[180px]">
                      <Link
                        to={`/resources/${r.id}`}
                        className="font-semibold text-accent hover:underline"
                      >
                        {r.resourceName}
                      </Link>
                      <p className="mt-1 font-mono text-[10px] opacity-65">
                        {r.externalResourceId}
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <ProviderBadge provider={r.provider} />
                        <span className="text-xs">{r.accountName}</span>
                      </div>
                    </td>
                    <td className="text-xs">
                      <p>{RESOURCE_TYPE_LABELS[r.resourceType]}</p>
                      <p className="font-mono text-[10px] opacity-65">
                        {r.configuration?.instanceType ||
                          (r.configuration?.sizeGiB
                            ? `${r.configuration.sizeGiB} GiB ${r.configuration.volumeType || ''}`
                            : r.service)}
                      </p>
                    </td>
                    <td className="text-[11px]">
                      <p>{r.lifecycleState}</p>
                      {r.attachmentState !== 'NOT_APPLICABLE' && (
                        <p className="opacity-65">{r.attachmentState}</p>
                      )}
                    </td>
                    <td className="font-mono text-[11px]">
                      {r.resourceType === 'COMPUTE_INSTANCE'
                        ? `${r.utilizationDaysObserved}d`
                        : '—'}
                    </td>
                    <td className="font-mono text-xs whitespace-nowrap">
                      {r.currentMonthlyCostMinor == null
                        ? 'Unavailable'
                        : money(r.currentMonthlyCostMinor)}
                      <p className="text-[10px] opacity-60">
                        {r.costEstimateSource}
                      </p>
                    </td>
                    <td>
                      <span className="analytics-badge">{r.dataSource}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            data={data.pagination}
            page={page}
            onChange={(next) => updateFilter({ page: next })}
          />
        </>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { billingApi, queryPath } from '../services/billing.js';
import { utcTime, providerOptions, sourceOptions } from '../utils/billing.js';
import {
  Feedback,
  ProviderBadge,
  StatusBadge,
  QueryState,
  FilterSelect,
  Pagination,
} from '../components/billing/DataUI.jsx';

export default function SyncHistoryPage() {
  const [filters, setFilters] = useState({
    provider: '',
    sourceType: '',
    status: '',
    page: 1,
  });
  const logs = useApiQuery(queryPath('/sync-logs', filters));
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const running = logs.data?.items.some((log) => log.status === 'RUNNING');
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(logs.reload, 3000);
    return () => clearInterval(timer);
  }, [running, logs.reload]);
  const update = (key, value) =>
    setFilters((current) => ({
      ...current,
      [key]: value,
      page: key === 'page' ? value : 1,
    }));
  const retry = async (log) => {
    setPending(log.id);
    setError('');
    setMessage('');
    try {
      const result = await billingApi.sync(log.cloudAccountId);
      setMessage(
        `Retry completed: ${result.log.recordsInserted} inserted, ${result.log.recordsSkipped} unchanged.`,
      );
      logs.reload();
    } catch (failure) {
      setError(
        failure.status ? failure.message : 'Unable to connect. Try again.',
      );
    } finally {
      setPending('');
    }
  };
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">Ingestion / execution ledger</p>
          <h1 className="room-title">Synchronization history</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Chronological source activity, record counts, and safe error
            details. All timestamps are UTC.
          </p>
        </div>
        <button className="room-secondary" onClick={logs.reload}>
          <RefreshCw size={14} /> Refresh
        </button>
      </header>
      <Feedback error={error} message={message} />
      <div className="room-panel flex flex-wrap gap-4 p-3">
        <FilterSelect
          label="Provider"
          value={filters.provider}
          onChange={(value) => update('provider', value)}
          options={providerOptions}
        />
        <FilterSelect
          label="Source"
          value={filters.sourceType}
          onChange={(value) => update('sourceType', value)}
          options={sourceOptions}
        />
        <FilterSelect
          label="Status"
          value={filters.status}
          onChange={(value) => update('status', value)}
          options={['', 'SUCCEEDED', 'FAILED', 'RUNNING'].map((value) => [
            value,
            value || 'All statuses',
          ])}
        />
      </div>
      <QueryState
        query={logs}
        empty="No synchronization events match these filters."
      >
        <div className="room-panel overflow-x-auto">
          <table className="room-table">
            <thead>
              <tr>
                <th>Started · UTC</th>
                <th>Account / Provider</th>
                <th>Type / Source</th>
                <th>Status</th>
                <th>Processed</th>
                <th>Inserted / Updated</th>
                <th>Duration</th>
                <th>Details / Action</th>
              </tr>
            </thead>
            <tbody>
              {logs.data?.items.map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap font-mono text-[10px]">
                    {utcTime(log.startedAt)}
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <ProviderBadge provider={log.provider} />
                      <span className="font-medium">{log.accountName}</span>
                    </div>
                  </td>
                  <td>
                    <span className="block font-mono text-[10px]">
                      {log.syncType}
                    </span>
                    <span className="text-[10px] text-muted">
                      {log.sourceType === 'DEMO' ? 'DEMO' : 'CSV Import'}
                    </span>
                  </td>
                  <td>
                    <StatusBadge status={log.status} />
                  </td>
                  <td className="font-mono">
                    {log.recordsProcessed.toLocaleString()}
                  </td>
                  <td className="font-mono">
                    {log.recordsInserted.toLocaleString()} /{' '}
                    {log.recordsUpdated.toLocaleString()}
                    <span className="mt-1 block text-[10px] text-muted">
                      {log.recordsSkipped} unchanged
                    </span>
                  </td>
                  <td className="font-mono text-[10px]">
                    {log.completedAt
                      ? `${((new Date(log.completedAt) - new Date(log.startedAt)) / 1000).toFixed(1)}s`
                      : 'In progress'}
                  </td>
                  <td>
                    <p className="max-w-xs text-xs leading-5 text-red-800">
                      {log.errorSummary}
                    </p>
                    {log.canRetry && (
                      <button
                        className="room-text-button mt-2"
                        disabled={Boolean(pending)}
                        onClick={() => retry(log)}
                      >
                        {pending === log.id ? 'Retrying…' : 'Retry demo sync'}
                      </button>
                    )}
                    {log.status === 'FAILED' && log.sourceType === 'CSV' && (
                      <Link
                        className="room-text-button mt-2"
                        to={`/billing/import?account=${log.cloudAccountId}`}
                      >
                        Return to import
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          data={logs.data?.pagination}
          page={filters.page}
          onChange={(value) => update('page', value)}
        />
      </QueryState>
    </div>
  );
}

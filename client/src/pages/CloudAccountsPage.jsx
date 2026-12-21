import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Plus, RefreshCw, ArrowUpRight, Upload } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { queryPath, billingApi } from '../services/billing.js';
import {
  usd,
  utcTime,
  providerOptions,
  sourceOptions,
} from '../utils/billing.js';
import {
  Feedback,
  ProviderBadge,
  StatusBadge,
  QueryState,
  Pagination,
  FilterSelect,
} from '../components/billing/DataUI.jsx';
import ConfirmDialog from '../components/billing/ConfirmDialog.jsx';

export default function CloudAccountsPage() {
  const location = useLocation();
  const [filters, setFilters] = useState({
    provider: '',
    sourceType: '',
    search: '',
    status: 'ALL',
    page: 1,
  });
  const accounts = useApiQuery(queryPath('/cloud-accounts', filters));
  const activity = useApiQuery('/sync-logs?limit=5');
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState(location.state?.message || '');
  const [error, setError] = useState('');
  const [action, setAction] = useState(null);
  const [name, setName] = useState('');
  const update = (key, value) =>
    setFilters((current) => ({
      ...current,
      [key]: value,
      page: key === 'page' ? value : 1,
    }));
  const run = async (key, operation) => {
    setPending(key);
    setError('');
    setMessage('');
    try {
      const data = await operation();
      if (key === 'initialize')
        setMessage(
          `${data.recordsInserted.toLocaleString()} demo records inserted. ${data.complete ? 'All three demo sources are ready.' : 'Some accounts could not be initialized; check history or archived accounts.'}`,
        );
      else if (data.log)
        setMessage(
          `Synchronization complete: ${data.log.recordsInserted} inserted, ${data.log.recordsSkipped} unchanged. Demo data only.`,
        );
      else
        setMessage(
          key === 'archive'
            ? 'Account archived. Historical billing records have been retained.'
            : 'Account name updated.',
        );
      setAction(null);
      accounts.reload();
      activity.reload();
    } catch (failure) {
      setError(
        failure.status ? failure.message : 'Unable to connect. Try again.',
      );
    } finally {
      setPending('');
    }
  };
  const subtotal =
    accounts.data?.items.reduce(
      (sum, account) => sum + account.monthlyCostAmountMinor,
      0,
    ) || 0;
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="room-eyebrow">Billing sources / USD ledger</p>
          <h1 className="room-title">Cloud accounts</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Manage demo and CSV sources. Current-month expenditure comes from
            your billing records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="room-secondary"
            disabled={Boolean(pending)}
            onClick={() => setAction({ type: 'initialize' })}
          >
            Initialize demo
          </button>
          <Link to="/cloud-accounts/new" className="room-button">
            <Plus size={16} /> Add account
          </Link>
        </div>
      </header>
      <Feedback error={error} message={message} />
      <div className="room-panel flex flex-wrap items-center gap-4 p-3">
        <label className="min-w-40 flex-1">
          <span className="sr-only">Search accounts</span>
          <input
            type="search"
            value={filters.search}
            onChange={(event) => update('search', event.target.value)}
            placeholder="Search account names…"
            className="room-input w-full"
          />
        </label>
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
          options={['ALL', 'READY', 'SYNCING', 'ERROR', 'ARCHIVED'].map(
            (value) => [value, value === 'ALL' ? 'All statuses' : value],
          )}
        />
      </div>
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between text-xs text-muted">
            <h2 className="font-semibold uppercase tracking-wider">
              Connected sources
            </h2>
            <span>{accounts.data?.pagination.total ?? '—'} accounts</span>
          </div>
          <QueryState
            query={accounts}
            empty={
              <>
                No matching cloud accounts. Add a CSV source or initialize a
                clearly labeled demo workspace.
              </>
            }
          >
            <div className="room-panel overflow-x-auto">
              <table className="room-table">
                <thead>
                  <tr>
                    <th>Account / Provider</th>
                    <th>Source / Status</th>
                    <th>Last successful sync</th>
                    <th className="text-right">MTD expense · USD</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.data?.items.map((account) => (
                    <tr key={account.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <ProviderBadge provider={account.provider} />
                          <div>
                            <Link
                              to={`/cloud-accounts/${account.id}`}
                              className="block font-medium hover:text-accent hover:underline"
                            >
                              {account.accountName}
                            </Link>
                            <span className="mt-1 block max-w-36 truncate font-mono text-[10px] text-muted">
                              {account.id}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="mb-2 block text-[10px] font-semibold text-muted">
                          {account.sourceType === 'DEMO'
                            ? 'DEMO'
                            : 'CSV Import'}
                        </span>
                        <StatusBadge status={account.status} />
                      </td>
                      <td className="font-mono text-[10px]">
                        {utcTime(account.lastSyncAt)}
                      </td>
                      <td className="text-right font-mono font-semibold">
                        {usd(account.monthlyCostAmountMinor)}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-3">
                          {account.status !== 'ARCHIVED' && (
                            <>
                              {account.sourceType === 'DEMO' ? (
                                <button
                                  aria-label={`Sync ${account.accountName}`}
                                  className="room-text-button"
                                  disabled={
                                    Boolean(pending) ||
                                    account.status === 'SYNCING'
                                  }
                                  onClick={() =>
                                    run(account.id, () =>
                                      billingApi.sync(account.id),
                                    )
                                  }
                                >
                                  <RefreshCw size={13} />
                                  {pending === account.id ? 'Syncing…' : 'Sync'}
                                </button>
                              ) : (
                                <Link
                                  to={`/billing/import?account=${account.id}`}
                                  className="room-text-button"
                                >
                                  <Upload size={13} /> Import
                                </Link>
                              )}
                              <button
                                className="room-text-button"
                                disabled={Boolean(pending)}
                                onClick={() => {
                                  setName(account.accountName);
                                  setAction({ type: 'edit', account });
                                }}
                              >
                                Edit
                              </button>
                              <button
                                className="room-text-button text-red-700"
                                disabled={Boolean(pending)}
                                onClick={() =>
                                  setAction({ type: 'archive', account })
                                }
                              >
                                Archive
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              data={accounts.data?.pagination}
              page={filters.page}
              onChange={(value) => update('page', value)}
            />
          </QueryState>
          {accounts.data?.items.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <div className="flex justify-between text-xs text-muted">
                <span>Current-month expenditure · accounts on this page</span>
                <span className="font-mono font-semibold text-ink">
                  {usd(subtotal)}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="mt-3 flex h-2 overflow-hidden rounded-sm bg-line"
              >
                {accounts.data.items
                  .filter((account) => account.monthlyCostAmountMinor > 0)
                  .map((account) => (
                    <span
                      key={account.id}
                      style={{
                        width: `${(account.monthlyCostAmountMinor / subtotal) * 100}%`,
                      }}
                      className={
                        account.provider === 'AWS'
                          ? 'bg-amber-500'
                          : account.provider === 'AZURE'
                            ? 'bg-blue-500'
                            : 'bg-emerald-600'
                      }
                    />
                  ))}
              </div>
              <p className="mt-3 text-xs leading-6 text-muted">
                Demo amounts are synthetic. CSV amounts reflect imported
                billing. No live cloud connection is implied.
              </p>
            </div>
          )}
        </section>
        <aside className="room-panel h-fit min-w-0">
          <div className="room-panel-heading">
            Synchronization activity{' '}
            <span className="font-mono text-[10px] text-muted">UTC</span>
          </div>
          <div className="p-4">
            <QueryState query={activity} empty="No synchronizations yet.">
              <ul className="divide-y divide-line">
                {activity.data?.items.map((log) => (
                  <li key={log.id} className="py-4 first:pt-0">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium">
                        {log.accountName}
                      </span>
                      <StatusBadge status={log.status} />
                    </div>
                    <p className="mt-2 text-[11px] text-muted">
                      {log.recordsProcessed.toLocaleString()} processed ·{' '}
                      {log.sourceType === 'DEMO' ? 'Demo' : 'CSV Import'}
                    </p>
                    <time className="mt-1 block font-mono text-[10px] text-muted">
                      {utcTime(log.startedAt)}
                    </time>
                  </li>
                ))}
              </ul>
            </QueryState>
          </div>
          <Link
            to="/sync-history"
            className="flex items-center justify-between border-t border-line p-4 text-xs font-semibold text-accent"
          >
            View full sync history <ArrowUpRight size={14} />
          </Link>
        </aside>
      </div>
      <ConfirmDialog
        open={Boolean(action)}
        title={
          action?.type === 'edit'
            ? 'Edit account name'
            : action?.type === 'archive'
              ? 'Archive cloud account?'
              : 'Initialize demo workspace?'
        }
        onClose={() => {
          setAction(null);
          setError('');
        }}
        pending={Boolean(pending)}
        confirmText={
          action?.type === 'edit'
            ? 'Save changes'
            : action?.type === 'archive'
              ? 'Archive account'
              : 'Initialize demo data'
        }
        onConfirm={() =>
          action?.type === 'edit'
            ? run('edit', () =>
                billingApi.updateAccount(action.account.id, {
                  accountName: name,
                }),
              )
            : action?.type === 'archive'
              ? run('archive', () => billingApi.archive(action.account.id))
              : run('initialize', billingApi.initialize)
        }
      >
        {action?.type === 'edit' ? (
          <label>
            Account name
            <input
              aria-label="Account name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="room-input mt-2 w-full"
              maxLength={80}
            />
          </label>
        ) : action?.type === 'archive' ? (
          'This account will stop accepting new syncs/imports. Existing billing records and history remain available.'
        ) : (
          'Create AWS, Azure and GCP demo accounts with 90 days of synthetic USD billing. Repeating this action skips identical existing records and preserves archived accounts.'
        )}
        {error && (
          <p role="alert" className="mt-3 text-red-700">
            {error}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

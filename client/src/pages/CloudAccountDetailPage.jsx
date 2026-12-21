import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import {
  Feedback,
  ProviderBadge,
  StatusBadge,
} from '../components/billing/DataUI.jsx';
import { usd, utcTime } from '../utils/billing.js';
import BillingLedger from '../components/billing/BillingLedger.jsx';

export default function CloudAccountDetailPage() {
  const { id } = useParams();
  const query = useApiQuery(`/cloud-accounts/${id}`);
  const account = query.data?.account;
  return (
    <div className="space-y-6">
      <Link to="/cloud-accounts" className="room-text-button">
        <ArrowLeft size={14} /> Cloud accounts
      </Link>
      {query.loading && <p role="status">Loading account…</p>}
      <Feedback error={query.error} />
      {account && (
        <>
          <header>
            <div className="flex items-center gap-3">
              <ProviderBadge provider={account.provider} />
              <StatusBadge status={account.status} />
              <span className="room-eyebrow">
                {account.sourceType === 'DEMO'
                  ? 'Synthetic demo source'
                  : 'CSV Import source'}
              </span>
            </div>
            <h1 className="room-title">{account.accountName}</h1>
            <dl className="mt-5 flex flex-wrap gap-8 text-xs">
              <div>
                <dt className="text-muted">Current month · USD</dt>
                <dd className="mt-2 font-mono font-semibold">
                  {usd(account.monthlyCostAmountMinor)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Last successful sync</dt>
                <dd className="mt-2 font-mono">
                  {utcTime(account.lastSyncAt)}
                </dd>
              </div>
            </dl>
            {account.status === 'ARCHIVED' && (
              <p className="mt-4 text-xs text-muted">
                Archived account. Historical billing remains available; imports
                and synchronization are disabled.
              </p>
            )}
            {account.sourceType === 'CSV' && account.status !== 'ARCHIVED' && (
              <Link
                className="room-button mt-5"
                to={`/billing/import?account=${id}`}
              >
                Import CSV billing
              </Link>
            )}
          </header>
          <BillingLedger accountId={id} />
        </>
      )}
    </div>
  );
}

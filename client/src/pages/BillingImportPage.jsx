import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileUp, Download, CheckCircle2 } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { apiDownloadUrl, billingApi } from '../services/billing.js';
import { usd } from '../utils/billing.js';
import { Feedback, StatusBadge } from '../components/billing/DataUI.jsx';
import ConfirmDialog from '../components/billing/ConfirmDialog.jsx';
import BillingLedger from '../components/billing/BillingLedger.jsx';

export default function BillingImportPage() {
  const [params] = useSearchParams();
  const accounts = useApiQuery('/cloud-accounts?sourceType=CSV&limit=100');
  const [accountId, setAccountId] = useState(params.get('account') || '');
  const requestedAccount = useApiQuery(
    accountId ? `/cloud-accounts/${accountId}` : null,
  );
  const [upload, setUpload] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);
  const listed =
    accounts.data?.items.filter((account) => account.status !== 'ARCHIVED') ||
    [];
  const extra = requestedAccount.data?.account;
  const available =
    extra &&
    extra.sourceType === 'CSV' &&
    extra.status !== 'ARCHIVED' &&
    !listed.some((account) => account.id === extra.id)
      ? [...listed, extra]
      : listed;
  const selected = available.find((account) => account.id === accountId);
  const reset = () => {
    setPreview(null);
    setResult(null);
    setError('');
  };
  const readFile = async (file) => {
    reset();
    setUpload(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 256 * 1024) {
      setError('Select a .csv file of at most 256 KiB.');
      return;
    }
    try {
      const csvText = new TextDecoder('utf-8', { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      setUpload({ filename: file.name, contentType: file.type || '', csvText });
    } catch {
      setError('The file must contain valid UTF-8 text.');
    }
  };
  const validate = async () => {
    if (!upload || !selected) return;
    setBusy('preview');
    setError('');
    setResult(null);
    try {
      setPreview(
        await billingApi.preview({ ...upload, cloudAccountId: accountId }),
      );
    } catch (failure) {
      setPreview(null);
      setError(
        failure.status
          ? failure.message
          : 'Unable to upload. Check your connection and try again.',
      );
    } finally {
      setBusy('');
    }
  };
  const confirm = async () => {
    setBusy('confirm');
    setError('');
    try {
      const data = await billingApi.confirm({
        ...upload,
        cloudAccountId: accountId,
      });
      setResult(data.log);
      setPreview(null);
      setConfirmOpen(false);
      setRevision((value) => value + 1);
    } catch (failure) {
      setConfirmOpen(false);
      setPreview(null);
      setError(
        failure.status
          ? `${failure.message} Run a new preview before retrying.`
          : 'Unable to confirm. Check history before retrying; the server may have completed the import.',
      );
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">Ingestion / normalized ledger</p>
          <h1 className="room-title">Billing import</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Validate daily cloud costs, inspect duplicates, then confirm an
            atomic import.
          </p>
        </div>
        <ol
          aria-label="Import steps"
          className="flex flex-wrap gap-4 rounded-md border border-line bg-white px-4 py-3 text-xs"
        >
          <li className="text-accent">1. Upload</li>
          <li className={preview ? 'font-semibold text-accent' : 'text-muted'}>
            2. Preview
          </li>
          <li className={result ? 'font-semibold text-accent' : 'text-muted'}>
            3. Confirm
          </li>
        </ol>
      </header>
      <Feedback error={error || accounts.error || requestedAccount.error} />
      {accounts.loading && (
        <p role="status" className="text-sm text-muted">
          Loading CSV accounts…
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex max-w-full items-center gap-3 text-xs font-medium">
          Target account
          <select
            aria-label="Target account"
            className="room-input min-w-0 max-w-64"
            value={accountId}
            onChange={(event) => {
              setAccountId(event.target.value);
              reset();
            }}
            disabled={Boolean(busy)}
          >
            <option value="">Choose a CSV account</option>
            {available.map((account) => (
              <option key={account.id} value={account.id}>
                {account.accountName} · {account.provider}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <a
            className="room-secondary"
            href={apiDownloadUrl({ provider: selected?.provider || 'AWS' })}
          >
            <Download size={14} /> Download template
          </a>
          <a
            className="room-secondary"
            href={apiDownloadUrl({
              sample: 'true',
              provider: selected?.provider || 'AWS',
            })}
          >
            <Download size={14} /> Download sample
          </a>
        </div>
      </div>
      {!accounts.loading && !available.length && (
        <p className="text-sm text-muted">
          Create a CSV source to begin.{' '}
          <Link
            to="/cloud-accounts/new?source=CSV"
            className="font-semibold text-accent underline"
          >
            Add CSV account
          </Link>
        </p>
      )}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section
          aria-label="CSV upload"
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (!busy) void readFile(event.dataTransfer.files[0]);
          }}
          className={`grid min-h-60 place-items-center rounded-md border border-dashed bg-white p-7 text-center ${dragging ? 'border-accent ring-2 ring-accent/20' : 'border-muted'}`}
        >
          <div>
            <FileUp size={30} className="mx-auto mb-4 text-accent" />
            <h2 className="text-lg font-semibold">
              Drop your billing .csv file here
            </h2>
            <p className="mt-2 max-w-lg break-all text-xs leading-6 text-muted">
              {upload
                ? `Selected: ${upload.filename}`
                : 'UTF-8 CSV · up to 256 KiB · 1,000 data rows'}
            </p>
            <input
              ref={fileInput}
              type="file"
              aria-label="Billing CSV file"
              accept=".csv,text/csv"
              className="sr-only"
              disabled={Boolean(busy)}
              onChange={(event) => void readFile(event.target.files[0])}
            />
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                className="room-secondary"
                disabled={Boolean(busy)}
                onClick={() => fileInput.current.click()}
              >
                Select file
              </button>
              <button
                className="room-button"
                disabled={!upload || !selected || Boolean(busy)}
                onClick={validate}
              >
                {busy === 'preview' ? 'Validating…' : 'Preview billing data'}
              </button>
            </div>
          </div>
        </section>
        <aside className="room-panel p-6">
          <h2 className="text-sm font-semibold">CSV schema specification</h2>
          <p className="room-eyebrow mt-5">Required columns</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {['date', 'provider', 'service', 'region', 'cost', 'currency'].map(
              (column) => (
                <code
                  key={column}
                  className="rounded border border-line bg-canvas px-2 py-1 text-xs"
                >
                  {column}
                </code>
              ),
            )}
          </div>
          <p className="room-eyebrow mt-5">Optional columns</p>
          <p className="mt-2 font-mono text-xs leading-7 text-muted">
            resourceId, project, environment, team
          </p>
          <p className="mt-4 border-t border-line pt-4 text-xs leading-6 text-muted">
            Dates: YYYY-MM-DD, UTC, no future dates.
            <br />
            Currency: USD only. Amounts: non-negative, up to 2 decimal places.
            <br />
            Provider must match the selected account.
          </p>
        </aside>
      </div>
      <p className="rounded-md border border-line bg-white px-4 py-3 text-xs leading-6 text-muted">
        <strong className="text-ink">Strict ledger policy:</strong> Any invalid
        or conflicting row rejects the whole import. Identical daily records are
        skipped. Existing expenditure is never overwritten.
      </p>
      {busy && (
        <div role="status" className="text-sm text-accent">
          <p>
            {busy === 'preview'
              ? 'Uploading and validating rows…'
              : 'Revalidating and committing the import…'}
          </p>
          <progress
            aria-label="Import in progress"
            className="mt-2 h-1 w-full accent-accent"
          />
        </div>
      )}
      {preview && (
        <section className="space-y-4">
          <dl className="flex flex-wrap gap-x-10 gap-y-4 border-y border-line py-5">
            {[
              ['New rows', preview.summary.recordsToInsert],
              ['Unchanged', preview.summary.recordsToSkip],
              ['Conflicting', preview.summary.conflicts],
              ['Invalid rows', preview.summary.invalidRows],
            ].map(([label, count]) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-1 font-mono text-2xl font-semibold">
                  {count}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Row validation preview</h2>
            <span className="text-xs text-muted">
              First {preview.rows.length} normalized rows ·{' '}
              {preview.summary.totalRows} uploaded
            </span>
          </div>
          <div className="room-panel overflow-x-auto">
            <table className="room-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>UTC date</th>
                  <th>Service / Region</th>
                  <th className="text-right">Amount · USD</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.row}>
                    <td className="font-mono">{row.row}</td>
                    <td className="font-mono">{row.date}</td>
                    <td>
                      {row.service}
                      <span className="mt-1 block text-[10px] text-muted">
                        {row.region}
                      </span>
                    </td>
                    <td className="text-right font-mono">
                      {usd(row.costAmountMinor)}
                    </td>
                    <td>
                      <StatusBadge status={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.errors.length > 0 && (
            <div className="room-panel max-h-64 overflow-y-auto p-4">
              <h3 className="mb-3 text-sm font-semibold text-red-800">
                Invalid row report
              </h3>
              <ul className="space-y-2 text-xs leading-6 text-red-800">
                {preview.errors.map((issue, index) => (
                  <li key={index}>
                    Row {issue.row} · {issue.field}: {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-muted">
              {preview.canConfirm
                ? 'All rows validated. Confirm to revalidate and save.'
                : 'Resolve invalid or conflicting rows, then upload and preview again.'}
            </p>
            <button
              className="room-button"
              disabled={!preview.canConfirm || Boolean(busy)}
              onClick={() => setConfirmOpen(true)}
            >
              Confirm import
            </button>
          </div>
        </section>
      )}
      {result && (
        <section role="status" className="room-panel border-accent/30 p-6">
          <CheckCircle2 className="text-accent" size={25} />
          <h2 className="mt-3 text-lg font-semibold">Import completed</h2>
          <p className="mt-2 text-sm text-muted">
            {result.recordsProcessed} processed · {result.recordsInserted}{' '}
            inserted · {result.recordsSkipped} unchanged ·{' '}
            {result.recordsUpdated} updated
          </p>
          <Link to="/sync-history" className="room-text-button mt-4">
            View synchronization history
          </Link>
        </section>
      )}
      {selected && (
        <BillingLedger
          key={`${accountId}:${revision}`}
          accountId={accountId}
          revision={revision}
        />
      )}
      <ConfirmDialog
        open={confirmOpen}
        title="Confirm billing import?"
        onClose={() => setConfirmOpen(false)}
        onConfirm={confirm}
        pending={busy === 'confirm'}
        confirmText="Import validated rows"
      >
        {preview?.summary.recordsToInsert} new records will be inserted.{' '}
        {preview?.summary.recordsToSkip} identical records will be skipped. The
        server revalidates every row before committing.
      </ConfirmDialog>
    </div>
  );
}

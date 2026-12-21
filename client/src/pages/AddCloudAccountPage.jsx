import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Database, FileUp, ShieldCheck } from 'lucide-react';
import { billingApi } from '../services/billing.js';
import { ProviderBadge, Feedback } from '../components/billing/DataUI.jsx';

export default function AddCloudAccountPage() {
  const [params] = useSearchParams();
  const [values, setValues] = useState({
    accountName: '',
    provider: 'AWS',
    sourceType: params.get('source') === 'CSV' ? 'CSV' : 'DEMO',
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const navigate = useNavigate();
  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    if (values.accountName.trim().length < 2) {
      setFields({ accountName: 'Use between 2 and 80 characters.' });
      return;
    }
    setPending(true);
    setError('');
    setFields({});
    try {
      await billingApi.createAccount({
        ...values,
        accountName: values.accountName.trim(),
      });
      navigate('/cloud-accounts', {
        state: {
          message:
            values.sourceType === 'DEMO'
              ? 'Demo account created. Choose Sync to generate its billing history.'
              : 'CSV account created. Choose Import to upload billing records.',
        },
      });
    } catch (failure) {
      setError(
        failure.status ? failure.message : 'Unable to connect. Try again.',
      );
      setFields(failure.fields || {});
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="space-y-7">
      <Link to="/cloud-accounts" className="room-text-button">
        <ArrowLeft size={14} /> Cloud accounts
      </Link>
      <header>
        <p className="room-eyebrow">Source configuration</p>
        <h1 className="room-title">Add cloud account</h1>
        <p className="mt-2 text-sm text-muted">
          Connect a billing source to your workspace. No cloud credentials
          required.
        </p>
      </header>
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_300px]">
        <form onSubmit={submit} noValidate className="room-panel space-y-7 p-6">
          <fieldset disabled={pending}>
            <legend className="mb-4 text-sm font-semibold">
              1. Select provider
            </legend>
            <div className="grid grid-cols-3 gap-3">
              {['AWS', 'AZURE', 'GCP'].map((provider) => (
                <button
                  key={provider}
                  type="button"
                  aria-pressed={values.provider === provider}
                  aria-label={`Choose ${provider}`}
                  onClick={() => setValues({ ...values, provider })}
                  className={`flex items-center justify-center gap-2 rounded-md border p-4 ${values.provider === provider ? 'border-accent bg-accent/5 ring-1 ring-accent' : 'border-line'}`}
                >
                  <ProviderBadge provider={provider} />
                  {values.provider === provider && (
                    <Check className="text-accent" size={14} />
                  )}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <label
              htmlFor="account-name"
              className="block text-sm font-semibold"
            >
              2. Account name
            </label>
            <input
              id="account-name"
              value={values.accountName}
              onChange={(event) => {
                setValues({ ...values, accountName: event.target.value });
                setFields({});
              }}
              aria-invalid={Boolean(fields.accountName)}
              aria-describedby={
                fields.accountName ? 'account-name-error' : undefined
              }
              className="room-input mt-3 w-full"
              placeholder="e.g. Engineering sandbox"
              maxLength={80}
              disabled={pending}
            />
            {fields.accountName && (
              <p id="account-name-error" className="mt-2 text-xs text-red-700">
                {fields.accountName}
              </p>
            )}
          </div>
          <fieldset disabled={pending}>
            <legend className="mb-4 text-sm font-semibold">
              3. Configure source
            </legend>
            <div className="space-y-3">
              {[
                [
                  'DEMO',
                  'Demo billing',
                  'Seeded, synthetic daily costs. Sync to generate 90 days of USD history.',
                  Database,
                ],
                [
                  'CSV',
                  'CSV Import',
                  'Upload standardized billing files. Updates arrive through additional imports.',
                  FileUp,
                ],
              ].map(([source, title, description, Icon]) => (
                <label
                  key={source}
                  className={`flex cursor-pointer items-start gap-3 rounded-md border p-4 ${values.sourceType === source ? 'border-accent bg-accent/5' : 'border-line'}`}
                >
                  <input
                    type="radio"
                    name="sourceType"
                    value={source}
                    checked={values.sourceType === source}
                    onChange={() =>
                      setValues({ ...values, sourceType: source })
                    }
                    className="mt-1 accent-accent"
                  />
                  <Icon size={19} className="mt-0.5 shrink-0 text-accent" />
                  <span>
                    <span className="block text-sm font-medium">{title}</span>
                    <span className="mt-1 block text-xs leading-6 text-muted">
                      {description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Feedback error={error} />
          <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-5">
            <Link to="/cloud-accounts" className="room-secondary">
              Cancel
            </Link>
            <button className="room-button" disabled={pending}>
              {pending ? 'Creating account…' : 'Create account'}
            </button>
          </div>
        </form>
        <aside className="room-panel h-fit p-6">
          <ShieldCheck className="text-accent" size={24} />
          <h2 className="mt-4 text-sm font-semibold">
            Scope &amp; constraints
          </h2>
          <dl className="mt-5 space-y-5 text-xs">
            <div>
              <dt className="text-muted">Provider</dt>
              <dd className="mt-1 font-semibold">{values.provider}</dd>
            </div>
            <div>
              <dt className="text-muted">Billing source</dt>
              <dd className="mt-1 font-semibold">
                {values.sourceType === 'DEMO'
                  ? 'Synthetic demo data'
                  : 'User-uploaded CSV'}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Normalized currency</dt>
              <dd className="mt-1 font-mono">USD · integer cents</dd>
            </div>
          </dl>
          <p className="mt-6 border-t border-line pt-4 text-xs leading-6 text-muted">
            Provider and source are fixed after creation to preserve record
            identity. You can rename or archive an account while retaining its
            history.
          </p>
        </aside>
      </div>
    </div>
  );
}

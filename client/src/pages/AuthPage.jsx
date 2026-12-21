import { useState } from 'react';
import { ArrowRight, LoaderCircle, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout.jsx';
import AuthField from '../components/AuthField.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { validateAuth } from '../utils/auth-validation.js';

export default function AuthPage({ registration = false }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({
    email: '',
    password: '',
    displayName: '',
    workspaceName: '',
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const change = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    setError('');
  };
  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    const validation = validateAuth(values, registration);
    setErrors(validation);
    if (Object.keys(validation).length) return;
    setPending(true);
    setError('');
    try {
      const input = { email: values.email.trim(), password: values.password };
      if (registration) {
        input.displayName = values.displayName.trim();
        input.workspaceName = values.workspaceName.trim();
      }
      await auth[registration ? 'register' : 'login'](input);
      navigate('/dashboard', { replace: true });
    } catch (failure) {
      setErrors(failure.fields || {});
      setError(
        failure.status
          ? failure.message
          : 'We could not connect. Check your connection and try again.',
      );
    } finally {
      setPending(false);
    }
  };
  return (
    <AuthLayout>
      <div className="mb-7">
        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Your cloud, in
          perspective
        </span>
        <h2 className="mt-6 text-[32px] font-semibold leading-tight tracking-[-0.04em] text-ink">
          {registration ? 'Start with clarity.' : 'Welcome back.'}
        </h2>
        <p className="mt-3 text-sm leading-6 text-muted">
          {registration
            ? 'Create your account and a workspace to call your own.'
            : 'Sign in to your CloudLedger workspace.'}
        </p>
      </div>
      <form
        noValidate
        onSubmit={submit}
        className="space-y-5"
        aria-label={registration ? 'Create account' : 'Sign in'}
      >
        {registration && (
          <>
            <AuthField
              label="Full name"
              name="displayName"
              autoComplete="name"
              placeholder="Alex Morgan"
              value={values.displayName}
              onChange={change}
              error={errors.displayName}
              maxLength={80}
              disabled={pending}
            />
            <AuthField
              label="Workspace name"
              name="workspaceName"
              autoComplete="organization"
              placeholder="Acme workspace"
              value={values.workspaceName}
              onChange={change}
              error={errors.workspaceName}
              maxLength={80}
              disabled={pending}
            />
          </>
        )}
        <AuthField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={values.email}
          onChange={change}
          error={errors.email}
          maxLength={254}
          disabled={pending}
        />
        <AuthField
          label="Password"
          name="password"
          type="password"
          autoComplete={registration ? 'new-password' : 'current-password'}
          placeholder={
            registration ? 'Create a strong password' : 'Enter your password'
          }
          hint={
            registration
              ? 'At least 12 characters. Up to 72 UTF-8 bytes; spaces are welcome.'
              : undefined
          }
          value={values.password}
          onChange={change}
          error={errors.password}
          disabled={pending}
        />
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-6 text-red-800"
          >
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="auth-button flex w-full items-center justify-center gap-3"
        >
          {pending ? (
            <>
              <LoaderCircle size={17} className="animate-spin" />
              {registration ? 'Creating your account…' : 'Signing in…'}
            </>
          ) : (
            <>
              {registration ? 'Create account' : 'Sign in'}
              <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>
      <div className="mt-7 border-t border-line pt-6">
        <p className="text-center text-xs text-muted">
          {registration ? 'Already have an account?' : 'New to CloudLedger?'}{' '}
          <Link
            to={registration ? '/login' : '/register'}
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            {registration ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </div>
      <p className="mt-7 flex items-center justify-center gap-2 text-[11px] text-muted">
        <ShieldCheck size={13} /> Encrypted session cookies · Workspace-isolated
        data
      </p>
    </AuthLayout>
  );
}

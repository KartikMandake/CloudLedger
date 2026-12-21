import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function AuthField({
  label,
  name,
  error,
  hint,
  type = 'text',
  ...props
}) {
  const [visible, setVisible] = useState(false);
  const password = type === 'password';
  const describedBy =
    [error && `${name}-error`, hint && `${name}-hint`]
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block text-xs font-semibold text-ink"
      >
        {label}
      </label>
      <div className="relative">
        <input
          {...props}
          id={name}
          name={name}
          type={password && visible ? 'text' : type}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={`auth-input ${password ? 'pr-12' : ''} ${error ? 'border-red-500' : ''}`}
        />
        {password && (
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="absolute top-0 right-0 grid h-full w-12 place-items-center rounded-r-xl text-muted"
          >
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {hint && (
        <p
          id={`${name}-hint`}
          className="mt-2 text-[11px] leading-5 text-muted"
        >
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

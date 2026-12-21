import { Cloud } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Brand({ light = false }) {
  return (
    <Link
      to="/"
      aria-label="CloudLedger home"
      className={`inline-flex items-center gap-3 text-xl font-semibold tracking-tight ${light ? 'text-white' : 'text-ink'}`}
    >
      <span
        className={light ? 'text-mint' : 'rounded-xl bg-ink p-2 text-white'}
      >
        <Cloud size={24} strokeWidth={1.7} />
      </span>
      CloudLedger
    </Link>
  );
}

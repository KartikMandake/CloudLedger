import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';

export default function NotFoundPage() {
  const { status } = useAuth();
  return (
    <div className="max-w-lg">
      <p className="room-eyebrow">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">
        Page not found
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted">
        The page you requested does not exist or may have moved.
      </p>
      <Link
        to={status === 'authenticated' ? '/dashboard' : '/login'}
        className="room-button mt-6"
      >
        <ArrowLeft size={15} />
        {status === 'authenticated'
          ? 'Return to dashboard'
          : 'Return to CloudLedger'}
      </Link>
    </div>
  );
}

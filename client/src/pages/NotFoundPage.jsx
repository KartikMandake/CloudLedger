import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div>
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-3 text-slate-500">This page does not exist.</p>
      <Link
        to="/"
        className="mt-6 inline-block font-medium text-teal-700 underline"
      >
        Return to overview
      </Link>
    </div>
  );
}

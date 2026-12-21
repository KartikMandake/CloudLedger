import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';

export function useApiQuery(path) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: null });
  const key = `${path}:${revision}`;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    apiRequest(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data, error: null });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            data: null,
            error: error.status
              ? error.message
              : 'Unable to connect. Check your connection and try again.',
          });
      });
    return () => controller.abort();
  }, [path, key]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  return {
    data: result.key === key ? result.data : null,
    error: result.key === key ? result.error : null,
    loading: Boolean(path) && result.key !== key,
    reload,
  };
}

import { useEffect, useState } from 'react';
import { getHealth } from '../services/health.js';

export function useHealth() {
  const [state, setState] = useState({
    loading: true,
    data: null,
    error: null,
  });
  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ loading: false, data, error: null });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({
            loading: false,
            data: null,
            error:
              'Unable to reach the API. Check the server and API URL, then refresh.',
          });
      });
    return () => controller.abort();
  }, []);
  return state;
}

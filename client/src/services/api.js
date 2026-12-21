const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(
  /\/$/,
  '',
);

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest(path, { signal, headers, ...options } = {}) {
  const response = await fetch(`${baseUrl}/${path.replace(/^\//, '')}`, {
    ...options,
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
      : AbortSignal.timeout(10000),
    headers: { Accept: 'application/json', ...headers },
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(
      'The API returned an invalid response.',
      response.status,
      'INVALID_RESPONSE',
    );
  }
  if (!response.ok || !payload.success) {
    throw new ApiError(
      payload.message || 'Request failed.',
      response.status,
      payload.error?.code,
    );
  }
  return payload.data;
}

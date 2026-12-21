const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(
  /\/$/,
  '',
);

export class ApiError extends Error {
  constructor(message, status, code, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

let csrfToken = null;
let csrfRequest = null;
export function setCsrfToken(value) {
  csrfToken = value;
}
async function ensureCsrf() {
  if (csrfToken) return csrfToken;
  if (!csrfRequest)
    csrfRequest = apiRequest('/auth/csrf')
      .then((data) => {
        csrfToken = data.csrfToken;
        return csrfToken;
      })
      .finally(() => {
        csrfRequest = null;
      });
  return csrfRequest;
}

export async function apiRequest(
  path,
  { signal, headers, retryCsrf = true, ...options } = {},
) {
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(
    (options.method || 'GET').toUpperCase(),
  );
  const token = unsafe ? await ensureCsrf() : null;
  const response = await fetch(`${baseUrl}/${path.replace(/^\//, '')}`, {
    ...options,
    credentials: 'include',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
      : AbortSignal.timeout(10000),
    headers: {
      Accept: 'application/json',
      ...(unsafe
        ? { 'Content-Type': 'application/json', 'X-CSRF-Token': token }
        : {}),
      ...headers,
    },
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
    if (payload.error?.code === 'CSRF_INVALID' && unsafe && retryCsrf) {
      csrfToken = null;
      return apiRequest(path, {
        ...options,
        signal,
        headers,
        retryCsrf: false,
      });
    }
    if (response.status === 401 && path !== '/auth/login')
      window.dispatchEvent(new Event('cloudledger:session-expired'));
    throw new ApiError(
      payload.message || 'Request failed.',
      response.status,
      payload.error?.code,
      payload.error?.fields,
    );
  }
  return payload.data;
}

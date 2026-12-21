import { apiRequest, setCsrfToken } from './api.js';

async function submit(path, body) {
  const data = await apiRequest(path, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  setCsrfToken(data?.csrfToken || null);
  return data;
}
export const authService = {
  me: (signal) => apiRequest('/auth/me', { signal }),
  login: (input) => submit('/auth/login', input),
  register: (input) => submit('/auth/register', input),
  logout: () => submit('/auth/logout', {}),
};

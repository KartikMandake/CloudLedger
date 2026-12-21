import { apiRequest } from './api.js';

export function queryPath(path, filters = {}) {
  const params = new URLSearchParams(
    Object.entries(filters).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null,
    ),
  );
  return `${path}?${params}`;
}
export const billingApi = {
  createAccount: (body) =>
    apiRequest('/cloud-accounts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAccount: (id, body) =>
    apiRequest(`/cloud-accounts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  archive: (id) =>
    apiRequest(`/cloud-accounts/${id}/archive`, { method: 'POST', body: '{}' }),
  sync: (id) =>
    apiRequest(`/cloud-accounts/${id}/sync`, { method: 'POST', body: '{}' }),
  initialize: () =>
    apiRequest('/demo/initialize', { method: 'POST', body: '{}' }),
  preview: (body) =>
    apiRequest('/billing/import/preview', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  confirm: (body) =>
    apiRequest('/billing/import/confirm', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export const apiDownloadUrl = (filters) =>
  `${(import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')}/billing/import/template?${new URLSearchParams(filters)}`;

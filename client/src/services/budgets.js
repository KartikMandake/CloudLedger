import { apiRequest } from './api.js';

export const budgetApi = {
  create: (body) =>
    apiRequest('/budgets', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (id, body) =>
    apiRequest(`/budgets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  archive: (id) =>
    apiRequest(`/budgets/${id}`, {
      method: 'DELETE',
      body: '{}',
    }),
  evaluate: (id) =>
    apiRequest(`/budgets/${id}/evaluate`, {
      method: 'POST',
      body: '{}',
    }),
  markAlertRead: (id) =>
    apiRequest(`/budget-alerts/${id}/read`, {
      method: 'PATCH',
      body: '{}',
    }),
  markAllAlertsRead: () =>
    apiRequest('/budget-alerts/read-all', {
      method: 'PATCH',
      body: '{}',
    }),
};

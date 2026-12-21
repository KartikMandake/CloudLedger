import { apiRequest } from './api.js';

export const anomalyApi = {
  evaluate: (body = {}) =>
    apiRequest('/anomalies/evaluate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateStatus: (id, body) =>
    apiRequest(`/anomalies/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};

import { apiRequest } from './api.js';

export const optimizationApi = {
  initDemoResources: () =>
    apiRequest('/resources/demo/initialize', {
      method: 'POST',
      body: '{}',
    }),
  importResources: (body) =>
    apiRequest('/resources/import', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  evaluate: (body = {}) =>
    apiRequest('/recommendations/evaluate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateStatus: (id, body) =>
    apiRequest(`/recommendations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};

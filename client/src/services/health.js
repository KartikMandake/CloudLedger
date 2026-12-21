import { apiRequest } from './api.js';

export const getHealth = (signal) => apiRequest('/health', { signal });

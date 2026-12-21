import { demoAdapter } from './demo.adapter.js';
import { csvAdapter } from './csv.adapter.js';

export const providerAdapters = Object.freeze({
  DEMO: demoAdapter,
  CSV: csvAdapter,
});

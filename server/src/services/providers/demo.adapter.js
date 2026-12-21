import { sourceIdentity, utcToday } from '../../utils/billing.js';

export const CATALOG = {
  AWS: {
    services: [
      ['EC2', 4500],
      ['S3', 180],
      ['RDS', 3200],
      ['Lambda', 90],
      ['EBS', 250],
      ['CloudFront', 360],
    ],
    regions: ['us-east-1', 'eu-west-1'],
  },
  AZURE: {
    services: [
      ['Virtual Machines', 4000],
      ['Blob Storage', 180],
      ['Azure SQL Database', 2600],
      ['Azure Functions', 90],
    ],
    regions: ['eastus', 'westeurope'],
  },
  GCP: {
    services: [
      ['Compute Engine', 4200],
      ['Cloud Storage', 180],
      ['BigQuery', 1800],
      ['Cloud Run', 600],
    ],
    regions: ['us-central1', 'europe-west1'],
  },
};

// A deterministic non-cryptographic mixer for synthetic variation; never used for security.
function variation(seed) {
  let state = 2166136261;
  for (const letter of seed)
    state = Math.imul(state ^ letter.charCodeAt(0), 16777619) >>> 0;
  return state;
}

export function generateDemoRecords({ provider, seed, now = new Date() }) {
  const catalog = CATALOG[provider];
  if (!catalog) throw new Error('Unsupported demo provider.');
  const end = new Date(`${utcToday(now)}T00:00:00.000Z`);
  const records = [];
  for (let offset = 89; offset >= 0; offset -= 1) {
    const date = new Date(end.getTime() - offset * 86400000);
    const day = Math.floor(date.getTime() / 86400000);
    catalog.services.forEach(([service, base], serviceIndex) => {
      catalog.regions.forEach((region, regionIndex) => {
        const weekend = [0, 6].includes(date.getUTCDay());
        const weekdayBps = weekend && serviceIndex % 2 === 0 ? 7200 : 10000;
        const regionBps = regionIndex ? 11700 : 10000;
        const growthBps = 10000 + Math.max(0, day - 20089) * 2;
        const jitterBps =
          9400 + (variation(`${seed}:${day}:${service}:${region}`) % 1201);
        const spikeBps =
          day % 29 === 11 && serviceIndex === 0
            ? 38000
            : day % 37 === 6 && serviceIndex === 2
              ? 26000
              : 10000;
        const amount = [
          weekdayBps,
          regionBps,
          growthBps,
          jitterBps,
          spikeBps,
        ].reduce(
          (total, factor) => (total * BigInt(factor)) / 10000n,
          BigInt(base),
        );
        const record = {
          date,
          service,
          region,
          resourceId: `${provider.toLowerCase()}-${service.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}-${region}-01`,
          costAmountMinor: Number(amount),
          currency: 'USD',
          sourceType: 'DEMO',
          tags: {
            project: serviceIndex % 2 ? 'atlas' : 'orion',
            environment: serviceIndex % 3 ? 'production' : 'staging',
            team: serviceIndex % 2 ? 'data' : 'platform',
          },
        };
        records.push({ ...record, sourceKey: sourceIdentity(record) });
      });
    });
  }
  return records;
}

export const demoAdapter = {
  sourceType: 'DEMO',
  async loadRecords(account, options = {}) {
    return generateDemoRecords({
      provider: account.provider,
      seed: account.demoSeed,
      ...options,
    });
  },
};

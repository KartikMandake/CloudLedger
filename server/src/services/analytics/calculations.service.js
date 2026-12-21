import { bucketStart, enumerateDays } from '../../utils/analytics-dates.js';
import { utcToday } from '../../utils/billing.js';
import {
  safeInteger,
  sumMinor,
  divideRounded,
  percentageBps,
} from '../../utils/analytics-money.js';

export function observationDays(
  rows,
  scope,
  from = scope.range.from,
  to = scope.range.to,
) {
  const tagFiltered = [
    'service',
    'region',
    'project',
    'team',
    'environment',
    'projectMissing',
    'teamMissing',
    'environmentMissing',
  ].some((key) => scope.query[key]);
  const seenAccounts = new Set(rows.map((row) => String(row._id.account)));
  const expected =
    scope.query.cloudAccountId || !tagFiltered
      ? scope.accounts.map((account) => String(account._id))
      : [...seenAccounts];
  const byDate = new Map();
  for (const row of rows) {
    const key = utcToday(row._id.date);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(row);
  }
  return enumerateDays(from, to).map((date) => {
    const values = byDate.get(date) || [];
    return {
      date,
      amountMinor: values.length
        ? sumMinor(values.map((row) => row.amount))
        : null,
      observed: values.length > 0,
      observedAccountCount: values.length,
      expectedAccountCount: expected.length,
      hasAllAccountObservations:
        expected.length > 0 && values.length === expected.length,
      isCurrentDay: date === utcToday(scope.range.today),
    };
  });
}

export function summarize(result, scope) {
  const current = result.selectedStats?.[0];
  const previous = result.previousStats?.[0];
  const days = observationDays(result.selectedDaily || [], scope);
  const observed = days.filter((day) => day.observed);
  const total = current ? safeInteger(current.amount) : null;
  const prior = previous ? safeInteger(previous.amount) : null;
  const change =
    total !== null && prior !== null ? safeInteger(total - prior) : null;
  const mtd = result.mtdDaily || [];
  const highest = observed.length
    ? [...observed].sort(
        (a, b) => b.amountMinor - a.amountMinor || a.date.localeCompare(b.date),
      )[0]
    : null;
  return {
    totalAmountMinor: total,
    previousAmountMinor: prior,
    previousAvailableBillingDays: previous?.dates?.length || 0,
    absoluteChangeMinor: change,
    percentageChangeBps: percentageBps(change, prior),
    averageDailyAmountMinor:
      total === null ? null : divideRounded(total, observed.length),
    averageDenominator: 'Observed billing days, including today if selected',
    highestDay: highest
      ? { date: highest.date, amountMinor: highest.amountMinor }
      : null,
    uniqueServices: current?.services.length || 0,
    contributingProviders: current?.providers || [],
    contributingAccounts: current?.accounts.length || 0,
    recordCount: current?.count || 0,
    availableBillingDays: observed.length,
    missingBillingDays: scope.range.days - observed.length,
    incompleteAccountDays: days.filter((day) => !day.hasAllAccountObservations)
      .length,
    monthToDateAmountMinor: mtd.length
      ? sumMinor(mtd.map((row) => row.amount))
      : null,
  };
}

function groupLabel(key, dimension, scope) {
  return dimension === 'account'
    ? scope.accounts.find((account) => String(account._id) === String(key))
        ?.accountName || 'Account'
    : key === '' || key === null
      ? 'Unallocated'
      : String(key);
}
export function rankBreakdown(rows, dimension, scope) {
  const all = rows.map((row) => ({
    key: row._id === '' || row._id === null ? null : String(row._id),
    label: groupLabel(row._id, dimension, scope),
    amountMinor: safeInteger(row.amount),
    recordCount: row.count,
  }));
  const total = sumMinor(all.map((row) => row.amountMinor));
  const ranked = [...all].sort(
    (a, b) => b.amountMinor - a.amountMinor || a.label.localeCompare(b.label),
  );
  const head = ranked.slice(0, scope.query.topN);
  if (ranked.length > head.length)
    head.push({
      key: null,
      label: 'Other',
      isOther: true,
      amountMinor: sumMinor(
        ranked.slice(head.length).map((row) => row.amountMinor),
      ),
      recordCount: ranked
        .slice(head.length)
        .reduce((sum, row) => sum + row.recordCount, 0),
    });
  const items = head.map((row) => ({
    ...row,
    contributionBps: percentageBps(row.amountMinor, total),
  }));
  const direction = scope.query.order === 'asc' ? 1 : -1;
  const sorted = [...ranked].sort(
    (a, b) =>
      direction *
        (scope.query.sortBy === 'name'
          ? a.label.localeCompare(b.label)
          : a.amountMinor - b.amountMinor) || a.label.localeCompare(b.label),
  );
  const page = scope.query.page,
    limit = scope.query.limit;
  return {
    dimension,
    totalAmountMinor: total,
    observed: rows.length > 0,
    items,
    table: {
      items: sorted.slice((page - 1) * limit, page * limit).map((row) => ({
        ...row,
        contributionBps: percentageBps(row.amountMinor, total),
      })),
      pagination: {
        page,
        limit,
        total: sorted.length,
        pages: Math.ceil(sorted.length / limit),
      },
    },
  };
}

export function trendSeries(result, scope) {
  const rows = result.trendGroups || [];
  const totals = new Map();
  for (const row of rows)
    totals.set(
      String(row._id.key),
      sumMinor([totals.get(String(row._id.key)) || 0, row.amount]),
    );
  const keys = [...totals]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key]) => key);
  const top = keys.slice(
    0,
    scope.query.trendGroupBy === 'provider' ? 3 : scope.query.topN,
  );
  const series = top.map((key, index) => ({
    id: `series${index}`,
    label: key,
  }));
  if (keys.length > top.length) series.push({ id: 'other', label: 'Other' });
  const buckets = new Map();
  for (const row of rows) {
    const date = utcToday(row._id.date),
      key = String(row._id.key);
    const id = top.includes(key) ? `series${top.indexOf(key)}` : 'other';
    if (!buckets.has(date)) buckets.set(date, {});
    const values = buckets.get(date);
    values[id] = sumMinor([values[id] || 0, row.amount]);
  }
  const dates = [
    ...new Set(
      enumerateDays(scope.range.from, scope.range.to).map((date) =>
        utcToday(
          bucketStart(new Date(`${date}T00:00:00Z`), scope.query.granularity),
        ),
      ),
    ),
  ];
  let cumulative = 0;
  const points = dates.map((date) => {
    const values = buckets.get(date);
    const amount = values ? sumMinor(Object.values(values)) : null;
    if (amount !== null) cumulative = sumMinor([cumulative, amount]);
    return {
      date,
      amountMinor: amount,
      cumulativeAmountMinor: amount === null ? null : cumulative,
      ...Object.fromEntries(
        series.map((entry) => [entry.id, values?.[entry.id] ?? null]),
      ),
    };
  });
  return {
    granularity: scope.query.granularity,
    groupBy: scope.query.trendGroupBy,
    series,
    points,
    days: observationDays(result.selectedDaily || [], scope),
    cumulativeMeaning:
      'Cumulative observed expenditure; missing dates are gaps, not zero-cost confirmations.',
  };
}

export function comparison(result, scope, dimension) {
  const current = result.selectedStats?.[0],
    previous = result.previousStats?.[0];
  if (!current || !previous)
    return {
      available: false,
      dimension,
      changes: [],
      waterfall: [],
      reason:
        'Both periods require billing observations for a meaningful observed-cost comparison.',
    };
  const currentRows = result[`variance_${dimension}_current`] || [],
    previousRows = result[`variance_${dimension}_previous`] || [];
  const before = new Map(
    previousRows.map((row) => [String(row._id), row.amount]),
  );
  const after = new Map(
    currentRows.map((row) => [String(row._id), row.amount]),
  );
  const changes = [...new Set([...before.keys(), ...after.keys()])]
    .map((key) => ({
      key,
      label: key,
      previousAmountMinor: safeInteger(before.get(key) || 0),
      currentAmountMinor: safeInteger(after.get(key) || 0),
      changeAmountMinor: safeInteger(
        (after.get(key) || 0) - (before.get(key) || 0),
      ),
      percentageChangeBps: percentageBps(
        (after.get(key) || 0) - (before.get(key) || 0),
        before.get(key) || 0,
      ),
    }))
    .sort(
      (a, b) =>
        Math.abs(b.changeAmountMinor) - Math.abs(a.changeAmountMinor) ||
        a.key.localeCompare(b.key),
    );
  const displayed = changes.slice(0, scope.query.topN);
  if (changes.length > displayed.length)
    displayed.push({
      key: null,
      label: 'Other changes',
      changeAmountMinor: sumMinor(
        changes.slice(displayed.length).map((row) => row.changeAmountMinor),
      ),
    });
  let running = safeInteger(previous.amount);
  const waterfall = [
    {
      kind: 'start',
      label: 'Previous period',
      amountMinor: running,
      fromAmountMinor: 0,
      toAmountMinor: running,
    },
  ];
  for (const change of displayed) {
    const from = running;
    running = sumMinor([running, change.changeAmountMinor]);
    waterfall.push({
      ...change,
      kind: 'change',
      amountMinor: change.changeAmountMinor,
      fromAmountMinor: from,
      toAmountMinor: running,
    });
  }
  waterfall.push({
    kind: 'end',
    label: 'Selected period',
    amountMinor: safeInteger(current.amount),
    fromAmountMinor: 0,
    toAmountMinor: safeInteger(current.amount),
  });
  return {
    available: true,
    dimension,
    previousAmountMinor: safeInteger(previous.amount),
    selectedAmountMinor: safeInteger(current.amount),
    netChangeMinor: safeInteger(current.amount - previous.amount),
    changes,
    largestIncreases: changes
      .filter((row) => row.changeAmountMinor > 0)
      .slice(0, 5),
    largestDecreases: [...changes]
      .filter((row) => row.changeAmountMinor < 0)
      .sort((a, b) => a.changeAmountMinor - b.changeAmountMinor)
      .slice(0, 5),
    waterfall,
    reconciles: running === current.amount,
    interpretation:
      'Observed differences are associations, not confirmed root causes. Missing observations can affect the comparison.',
  };
}

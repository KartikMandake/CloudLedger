import {
  monthStart,
  nextMonth,
  previousMonth,
  addDays,
  enumerateDays,
  daysBetween,
} from '../../utils/analytics-dates.js';
import { utcToday } from '../../utils/billing.js';
import {
  safeInteger,
  sumMinor,
  divideRounded,
} from '../../utils/analytics-money.js';
import { observationDays } from './calculations.service.js';

export function forecastFromObservations(result, scope) {
  const today = scope.range.today,
    start = monthStart(today),
    end = addDays(nextMonth(today), -1);
  const yesterday = addDays(today, -1),
    windowStart = addDays(today, -7);
  const rows = result.forecastDaily || [];
  const all = observationDays(
    rows,
    scope,
    new Date(Math.min(start.getTime(), windowStart.getTime())),
    today,
  );
  const byDate = new Map(all.map((day) => [day.date, day]));
  const window = enumerateDays(windowStart, yesterday).map((date) =>
    byDate.get(date),
  );
  const elapsed = enumerateDays(start, yesterday).map((date) =>
    byDate.get(date),
  );
  const missingWindowDays = window
    .filter((day) => !day?.hasAllAccountObservations)
    .map((day) => day?.date);
  const missingElapsedDays = elapsed
    .filter((day) => !day?.hasAllAccountObservations)
    .map((day) => day?.date);
  const monthRows = all.filter((day) => day.date >= utcToday(start));
  const observedMtd = monthRows.some((day) => day.observed)
    ? sumMinor(
        monthRows.filter((day) => day.observed).map((day) => day.amountMinor),
      )
    : null;
  const completedMtd =
    elapsed.length === 0
      ? 0
      : elapsed.some((day) => day.observed)
        ? sumMinor(
            elapsed.filter((day) => day.observed).map((day) => day.amountMinor),
          )
        : null;
  const available =
    missingWindowDays.length === 0 &&
    missingElapsedDays.length === 0 &&
    window.length === 7;
  const runRateSum = available
    ? sumMinor(window.map((day) => day.amountMinor))
    : null;
  const remainingDays = daysBetween(today, end);
  const projected = (days) =>
    safeInteger(Number((BigInt(runRateSum) * BigInt(days) + 3n) / 7n));
  const remaining = available ? projected(remainingDays) : null;
  const total = available ? sumMinor([completedMtd, remaining]) : null;
  let cumulative = 0;
  const points = enumerateDays(start, end).map((date) => {
    const observation = byDate.get(date);
    if (observation?.observed)
      cumulative = sumMinor([cumulative, observation.amountMinor]);
    const dayNumber = new Date(`${date}T00:00:00Z`).getUTCDate();
    return {
      date,
      actualCumulativeAmountMinor: observation?.observed ? cumulative : null,
      actualDailyAmountMinor: observation?.amountMinor ?? null,
      isPartialCurrentDay:
        date === utcToday(today) && Boolean(observation?.observed),
      projectedCumulativeAmountMinor:
        available && date >= utcToday(today)
          ? sumMinor([
              completedMtd,
              projected(dayNumber - today.getUTCDate() + 1),
            ])
          : available && date === utcToday(yesterday)
            ? completedMtd
            : null,
    };
  });
  return {
    available,
    status: available ? 'ESTIMATE' : 'INSUFFICIENT_COVERAGE',
    month: {
      from: utcToday(start),
      to: utcToday(end),
      calendarDays: daysBetween(start, end),
    },
    observedMonthToDateAmountMinor: observedMtd,
    completedDayMonthToDateAmountMinor: completedMtd,
    currentDayObservedAmountMinor:
      byDate.get(utcToday(today))?.amountMinor ?? null,
    previousMonthAmountMinor: result.previousMonthStats?.length
      ? safeInteger(result.previousMonthStats[0].amount)
      : null,
    previousMonth: {
      from: utcToday(previousMonth(today)),
      to: utcToday(addDays(start, -1)),
    },
    dailyRunRateAmountMinor: available ? divideRounded(runRateSum, 7) : null,
    windowTotalAmountMinor: runRateSum,
    estimatedRemainingAmountMinor: remaining,
    forecastAmountMinor: total,
    remainingCalendarDays: remainingDays,
    window: {
      from: utcToday(windowStart),
      to: utcToday(yesterday),
      requiredDays: 7,
    },
    coverage: {
      observedWindowDays: 7 - missingWindowDays.length,
      missingWindowDays,
      missingElapsedMonthDays: missingElapsedDays,
      elapsedCompleteCalendarDays: elapsed.length,
    },
    points,
    generatedAt: scope.now.toISOString(),
    method: 'recent-seven-complete-calendar-days-v1',
    explanation:
      'Completed-day MTD + rounded(latest seven covered complete UTC days total × remaining calendar days / 7). Today is excluded from the model; full today and future days are estimated once.',
    limitations: [
      'Record presence does not certify complete provider billing.',
      'Every selected account needs observations on all seven recent days and every elapsed month day.',
      'Current-day observed spending may be partial and is shown separately, not added again to the forecast.',
      'No confidence interval or accuracy guarantee is estimated.',
    ],
  };
}

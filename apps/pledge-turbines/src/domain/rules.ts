import type { ActivityKind, ActivityLog, EmissionFactor, Pledge, PledgeCategory } from '../model';

export class RuleError extends Error {
  readonly category = 'validation' as const;
  constructor(message: string) {
    super(message);
    this.name = 'RuleError';
  }
}

export class PermissionError extends Error {
  readonly category = 'permission' as const;
  constructor(message: string) {
    super(message);
    this.name = 'PermissionError';
  }
}
import {
  AHEAD_PACE_THRESHOLD,
  BEHIND_PACE_THRESHOLD,
  CLOSE_TO_ACHIEVED_DAYS,
  DAILY_PLAUSIBILITY_LIMITS,
  DAYS_PER_YEAR,
  OFFSET_CAP,
  QUIET_DAYS,
  ROLLING_WINDOW_DAYS,
} from './config';

const DAY_MS = 86_400_000;

export function toIsoDay(dateOrIso: string | Date): string {
  const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
  return d.toISOString().slice(0, 10);
}

export function daysBetween(startIso: string, endIso: string): number {
  const a = Date.parse(`${toIsoDay(startIso)}T00:00:00Z`);
  const b = Date.parse(`${toIsoDay(endIso)}T00:00:00Z`);
  return Math.round((b - a) / DAY_MS);
}

/**
 * Rule 1: Latest emission factor version for `mode` with `validFrom <= on`.
 * Logs are priced at their own date and never re-priced when a newer factor arrives.
 */
export function factorAt(
  factors: readonly EmissionFactor[],
  mode: string,
  onIso: string,
): EmissionFactor | null {
  const targetDay = toIsoDay(onIso);
  let best: EmissionFactor | null = null;
  let bestDay = '';
  for (const f of factors) {
    if (f.mode !== mode) continue;
    const fDay = toIsoDay(f.validFrom);
    if (fDay <= targetDay && (best === null || fDay > bestDay)) {
      best = f;
      bestDay = fDay;
    }
  }
  return best;
}

/**
 * Rule 1: Emissions = quantity * factor / occupants.
 */
export function logEmissionsKg(
  log: Pick<ActivityLog, 'mode' | 'on' | 'quantity' | 'occupants' | 'kind'>,
  factors: readonly EmissionFactor[],
): number {
  const occupants = Math.max(1, log.occupants);
  const f = factorAt(factors, log.mode, log.on);
  const perUnit = f ? f.kgCo2ePerUnit : log.kind === 'offset' ? 1 : 0;
  return (log.quantity * perUnit) / occupants;
}

export type PaceBand = 'ahead' | 'on_pace' | 'behind' | 'lapsed' | 'achieved';

export interface FactorChangeImpact {
  mode: string;
  oldFactor: number;
  newFactor: number;
  validFrom: string;
  affectedLogs: number;
  hypotheticalDeltaKg: number;
}

export interface PledgeMetrics {
  pledge: Pledge;
  logCount: number;
  activityKg: number;
  rawOffsetKg: number;
  offsetCapKg: number;
  countedOffsetKg: number;
  excessOffsetKg: number;
  hitOffsetCap: boolean;
  effectiveActualKg: number;
  pledgedBudgetKg: number;
  elapsedDays: number;
  totalDays: number;
  daysLeft: number;
  allowedToDateKg: number;
  paceRatio: number;
  paceBand: PaceBand;
  rolling28DayRateKg: number;
  projectedAnnualKg: number;
  wouldAchieve: boolean;
  lastLogOn: string | null;
  daysSinceLastLog: number | null;
  isQuiet: boolean;
  projectionReliable: boolean;
  isCloseToAchieved: boolean;
  factorImpact: FactorChangeImpact | null;
}

/**
 * Rules 1, 2, 3, 4: Compute glide path, pace ratio, offset cap, rolling 28-day projection,
 * quiet flag, and newer-factor awareness for a single pledge.
 */
export function evaluatePledge(
  pledge: Pledge,
  pledgeLogs: readonly ActivityLog[],
  factors: readonly EmissionFactor[],
  nowIso: string,
): PledgeMetrics {
  const nowDay = toIsoDay(nowIso);
  const startDay = toIsoDay(pledge.startsOn);
  const endDay = toIsoDay(pledge.endsOn);
  const totalDays = Math.max(1, daysBetween(startDay, endDay));
  const rawElapsed = daysBetween(startDay, nowDay);
  const elapsedDays = Math.max(0, Math.min(totalDays, rawElapsed));
  const daysLeft = Math.max(0, totalDays - elapsedDays);

  const pledgedBudgetKg = pledge.baselineAnnualKg * (1 - pledge.reductionPct / 100);
  const allowedToDateKg = (pledgedBudgetKg * elapsedDays) / DAYS_PER_YEAR;

  let activityKg = 0;
  let rawOffsetKg = 0;
  let lastLogOn: string | null = null;
  let recentActivityKg = 0;
  let recentOffsetKg = 0;

  const windowStartDay = new Date(Date.parse(`${nowDay}T00:00:00Z`) - (ROLLING_WINDOW_DAYS - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);

  for (const log of pledgeLogs) {
    const kg = logEmissionsKg(log, factors);
    const logDay = toIsoDay(log.on);
    if (log.kind === 'offset') {
      rawOffsetKg += kg;
      if (logDay >= windowStartDay && logDay <= nowDay) recentOffsetKg += kg;
    } else {
      activityKg += kg;
      if (logDay >= windowStartDay && logDay <= nowDay) recentActivityKg += kg;
    }
    if (lastLogOn === null || logDay > lastLogOn) {
      lastLogOn = logDay;
    }
  }

  // Rule 3: Offsets count at most OFFSET_CAP (10%) of baselineAnnualKg
  const offsetCapKg = pledge.baselineAnnualKg * OFFSET_CAP;
  const countedOffsetKg = Math.min(rawOffsetKg, offsetCapKg);
  const excessOffsetKg = Math.max(0, rawOffsetKg - offsetCapKg);
  const hitOffsetCap = excessOffsetKg > 0.001;

  const effectiveActualKg = Math.max(0, activityKg - countedOffsetKg);

  // Pace ratio: allowedToDate / effectiveActual (>= 1 is ahead)
  let paceRatio: number;
  if (elapsedDays === 0) {
    paceRatio = 1;
  } else if (effectiveActualKg <= 0.0001) {
    paceRatio = allowedToDateKg > 0 ? 2.0 : 1.0;
  } else {
    paceRatio = Math.min(3.0, allowedToDateKg / effectiveActualKg);
  }

  // Rolling 28-day daily rate & annual projection
  const windowDays = Math.max(1, Math.min(ROLLING_WINDOW_DAYS, Math.max(1, elapsedDays)));
  // Pro-rate offset contribution into the rolling window only if under cap
  const effectiveRecentOffset = rawOffsetKg > 0 ? recentOffsetKg * (countedOffsetKg / rawOffsetKg) : 0;
  const recentNetKg = Math.max(0, recentActivityKg - effectiveRecentOffset);
  const rolling28DayRateKg = recentNetKg / windowDays;
  const projectedAnnualKg = effectiveActualKg + rolling28DayRateKg * daysLeft;
  const wouldAchieve = projectedAnnualKg <= pledgedBudgetKg + 0.01;

  // Rule 4: Quiet check (>= 14 days without a log)
  const daysSinceLastLog = lastLogOn ? Math.max(0, daysBetween(lastLogOn, nowDay)) : null;
  const isQuiet =
    pledge.status === 'active' &&
    ((daysSinceLastLog !== null && daysSinceLastLog >= QUIET_DAYS) ||
      (daysSinceLastLog === null && elapsedDays >= QUIET_DAYS));
  const projectionReliable = !isQuiet && pledge.status !== 'lapsed' && pledge.status !== 'withdrawn';

  // Pace band
  let paceBand: PaceBand;
  if (pledge.status === 'lapsed' || pledge.status === 'withdrawn') {
    paceBand = 'lapsed';
  } else if (pledge.status === 'achieved' || (daysLeft === 0 && wouldAchieve)) {
    paceBand = 'achieved';
  } else if (paceRatio >= AHEAD_PACE_THRESHOLD) {
    paceBand = 'ahead';
  } else if (paceRatio >= BEHIND_PACE_THRESHOLD) {
    paceBand = 'on_pace';
  } else {
    paceBand = 'behind';
  }

  const isCloseToAchieved =
    pledge.status === 'active' &&
    !isQuiet &&
    daysLeft > 0 &&
    daysLeft <= CLOSE_TO_ACHIEVED_DAYS &&
    wouldAchieve;

  // Rule 1 awareness: check if a newer emission factor exists after older logs on this pledge
  let factorImpact: FactorChangeImpact | null = null;
  const modesUsed = new Set(pledgeLogs.filter((l) => l.kind === 'activity').map((l) => l.mode));
  for (const mode of modesUsed) {
    const latest = factorAt(factors, mode, nowDay);
    if (!latest) continue;
    const latestDay = toIsoDay(latest.validFrom);
    let affectedLogs = 0;
    let deltaKg = 0;
    let earliestOldFactor: number | null = null;
    for (const log of pledgeLogs) {
      if (log.kind !== 'activity' || log.mode !== mode) continue;
      const used = factorAt(factors, mode, log.on);
      if (!used || toIsoDay(used.validFrom) >= latestDay) continue;
      if (Math.abs(used.kgCo2ePerUnit - latest.kgCo2ePerUnit) < 0.0001) continue;
      affectedLogs += 1;
      if (earliestOldFactor === null) earliestOldFactor = used.kgCo2ePerUnit;
      const occ = Math.max(1, log.occupants);
      deltaKg += ((latest.kgCo2ePerUnit - used.kgCo2ePerUnit) * log.quantity) / occ;
    }
    if (affectedLogs > 0 && earliestOldFactor !== null) {
      if (!factorImpact || Math.abs(deltaKg) > Math.abs(factorImpact.hypotheticalDeltaKg)) {
        factorImpact = {
          mode,
          oldFactor: earliestOldFactor,
          newFactor: latest.kgCo2ePerUnit,
          validFrom: latestDay,
          affectedLogs,
          hypotheticalDeltaKg: deltaKg,
        };
      }
    }
  }

  return {
    pledge,
    logCount: pledgeLogs.length,
    activityKg,
    rawOffsetKg,
    offsetCapKg,
    countedOffsetKg,
    excessOffsetKg,
    hitOffsetCap,
    effectiveActualKg,
    pledgedBudgetKg,
    elapsedDays,
    totalDays,
    daysLeft,
    allowedToDateKg,
    paceRatio,
    paceBand,
    rolling28DayRateKg,
    projectedAnnualKg,
    wouldAchieve,
    lastLogOn,
    daysSinceLastLog,
    isQuiet,
    projectionReliable,
    isCloseToAchieved,
    factorImpact,
  };
}

/**
 * Rule 4: Plausibility limit per category for daily activity quantity.
 */
export function validateActivityPlausibility(
  category: PledgeCategory,
  kind: ActivityKind,
  quantity: number,
  existingSameDayQty = 0,
): void {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new RuleError('Quantity must be greater than zero.');
  }
  if (kind === 'offset') {
    if (quantity > 50_000) {
      throw new RuleError('Single offset entry cannot exceed 50,000 kg CO2e.');
    }
    return;
  }
  const limit = DAILY_PLAUSIBILITY_LIMITS[category];
  if (existingSameDayQty + quantity > limit.max) {
    throw new RuleError(
      `Daily ${category.replace('_', ' ')} quantity (${(existingSameDayQty + quantity).toFixed(1)} ${limit.unit}) exceeds the plausibility limit of ${limit.max} ${limit.unit}/day.`,
    );
  }
}

/**
 * Rule 5: Carpool tripKey deduplication.
 * Refuses a second claim by the same person or any claim beyond the trip's occupants count.
 */
export function validateCarpoolTripKey(
  tripKey: string | null | undefined,
  occupants: number,
  ownerSub: string,
  existingLogs: readonly ActivityLog[],
): void {
  if (!Number.isInteger(occupants) || occupants < 1 || occupants > 6) {
    throw new RuleError('Occupants must be an integer between 1 and 6.');
  }
  const key = tripKey?.trim();
  if (!key) return;
  const matching = existingLogs.filter((l) => l.tripKey?.trim().toLowerCase() === key.toLowerCase());
  if (matching.length === 0) return;

  if (matching.some((l) => l.ownerSub === ownerSub)) {
    throw new RuleError(`You have already logged carpool trip "${key}".`);
  }
  const declaredOccupants = matching[0].occupants;
  if (occupants !== declaredOccupants) {
    throw new RuleError(
      `Carpool trip "${key}" was logged with ${declaredOccupants} occupants; matching claims must use ${declaredOccupants}.`,
    );
  }
  if (matching.length >= declaredOccupants) {
    throw new RuleError(
      `Carpool trip "${key}" already has ${matching.length} of ${declaredOccupants} occupant claims; no further claims allowed.`,
    );
  }
}

export interface CarpoolTripSummary {
  tripKey: string;
  on: string;
  mode: string;
  quantity: number;
  occupants: number;
  claimCount: number;
  totalAllocatedKg: number;
  singleCarTripKg: number;
  owners: string[];
}

export function summarizeCarpoolTrips(
  logs: readonly ActivityLog[],
  factors: readonly EmissionFactor[],
): CarpoolTripSummary[] {
  const byKey = new Map<string, ActivityLog[]>();
  for (const log of logs) {
    const key = log.tripKey?.trim();
    if (!key) continue;
    const list = byKey.get(key) ?? [];
    list.push(log);
    byKey.set(key, list);
  }
  const out: CarpoolTripSummary[] = [];
  for (const [tripKey, list] of byKey) {
    const first = list[0];
    const f = factorAt(factors, first.mode, first.on);
    const singleCarTripKg = first.quantity * (f?.kgCo2ePerUnit ?? 0);
    const totalAllocatedKg = list.reduce((sum, l) => sum + logEmissionsKg(l, factors), 0);
    out.push({
      tripKey,
      on: toIsoDay(first.on),
      mode: first.mode,
      quantity: first.quantity,
      occupants: first.occupants,
      claimCount: list.length,
      totalAllocatedKg,
      singleCarTripKg,
      owners: list.map((l) => l.ownerSub),
    });
  }
  return out.sort((a, b) => b.on.localeCompare(a.on));
}

export interface TeamSummary {
  team: string;
  pledgeCount: number;
  activeCount: number;
  aheadCount: number;
  behindCount: number;
  quietCount: number;
  baselineAnnualKg: number;
  pledgedBudgetKg: number;
  effectiveActualKg: number;
  projectedAnnualKg: number;
  countedOffsetKg: number;
  excessOffsetKg: number;
  meanPaceRatio: number;
}

/**
 * Rule 5: Team total adds pledges only (no double counting).
 */
export function summarizeTeams(metrics: readonly PledgeMetrics[]): TeamSummary[] {
  const map = new Map<string, PledgeMetrics[]>();
  for (const m of metrics) {
    const list = map.get(m.pledge.team) ?? [];
    list.push(m);
    map.set(m.pledge.team, list);
  }
  const summaries: TeamSummary[] = [];
  for (const [team, list] of map) {
    const active = list.filter((m) => m.pledge.status === 'active');
    const paceSum = active.reduce((s, m) => s + m.paceRatio, 0);
    summaries.push({
      team,
      pledgeCount: list.length,
      activeCount: active.length,
      aheadCount: list.filter((m) => m.paceBand === 'ahead' || m.paceBand === 'achieved').length,
      behindCount: list.filter((m) => m.paceBand === 'behind').length,
      quietCount: list.filter((m) => m.isQuiet).length,
      baselineAnnualKg: list.reduce((s, m) => s + m.pledge.baselineAnnualKg, 0),
      pledgedBudgetKg: list.reduce((s, m) => s + m.pledgedBudgetKg, 0),
      effectiveActualKg: list.reduce((s, m) => s + m.effectiveActualKg, 0),
      projectedAnnualKg: list.reduce((s, m) => s + m.projectedAnnualKg, 0),
      countedOffsetKg: list.reduce((s, m) => s + m.countedOffsetKg, 0),
      excessOffsetKg: list.reduce((s, m) => s + m.excessOffsetKg, 0),
      meanPaceRatio: active.length > 0 ? paceSum / active.length : 1,
    });
  }
  return summaries.sort((a, b) => b.meanPaceRatio - a.meanPaceRatio);
}

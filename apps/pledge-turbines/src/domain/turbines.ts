import type { DataStore } from '@x10/shared/data';
import type { Person } from '@x10/shared/identity';

import {
  limits,
  type ActivityKind,
  type ActivityLog,
  type EmissionFactor,
  type Pledge,
  type PledgeCategory,
  type PledgeStatus,
  type Schema,
} from '../model';
import {
  PermissionError,
  RuleError,
  evaluatePledge,
  factorAt,
  summarizeCarpoolTrips,
  summarizeTeams,
  toIsoDay,
  validateActivityPlausibility,
  validateCarpoolTripKey,
  type CarpoolTripSummary,
  type PledgeMetrics,
  type TeamSummary,
} from './rules';

export interface FarmSnapshot {
  nowIso: string;
  factors: EmissionFactor[];
  pledges: Pledge[];
  logs: ActivityLog[];
  metrics: PledgeMetrics[];
  teams: TeamSummary[];
  carpools: CarpoolTripSummary[];
}

export async function loadFarmSnapshot(
  store: DataStore<Schema>,
  nowIso: string = new Date().toISOString(),
): Promise<FarmSnapshot> {
  const [factors, pledges, logs] = await Promise.all([
    store.repo('EmissionFactor').list(),
    store.repo('Pledge').list(),
    store.repo('ActivityLog').list(),
  ]);

  const logsByPledge = new Map<string, ActivityLog[]>();
  for (const log of logs) {
    const list = logsByPledge.get(log.pledgeId) ?? [];
    list.push(log);
    logsByPledge.set(log.pledgeId, list);
  }

  const metrics = pledges
    .map((p) => evaluatePledge(p, logsByPledge.get(p.id) ?? [], factors, nowIso))
    .sort((a, b) => a.pledge.team.localeCompare(b.pledge.team) || b.pledge.baselineAnnualKg - a.pledge.baselineAnnualKg);

  return {
    nowIso,
    factors: [...factors].sort((a, b) => a.mode.localeCompare(b.mode) || b.validFrom.localeCompare(a.validFrom)),
    pledges,
    logs: [...logs].sort((a, b) => b.on.localeCompare(a.on)),
    metrics,
    teams: summarizeTeams(metrics),
    carpools: summarizeCarpoolTrips(logs, factors),
  };
}

export interface CreatePledgeInput {
  title: string;
  team: string;
  category: PledgeCategory;
  baselineAnnualKg: number;
  reductionPct: number;
  startsOn: string;
  endsOn: string;
}

export async function createPledge(
  store: DataStore<Schema>,
  me: Person,
  input: CreatePledgeInput,
): Promise<Pledge> {
  const title = input.title.trim();
  const team = input.team.trim();
  if (title.length < limits.title.min || title.length > limits.title.max) {
    throw new RuleError(`Pledge title must be ${limits.title.min}–${limits.title.max} characters.`);
  }
  if (team.length < limits.team.min || team.length > limits.team.max) {
    throw new RuleError(`Team name must be ${limits.team.min}–${limits.team.max} characters.`);
  }
  if (!Number.isFinite(input.baselineAnnualKg) || input.baselineAnnualKg < 50 || input.baselineAnnualKg > 50_000) {
    throw new RuleError('Annual baseline must be between 50 and 50,000 kg CO2e.');
  }
  if (!Number.isInteger(input.reductionPct) || input.reductionPct < limits.reductionPct.min || input.reductionPct > limits.reductionPct.max) {
    throw new RuleError(`Reduction target must be ${limits.reductionPct.min}–${limits.reductionPct.max}%.`);
  }
  if (toIsoDay(input.endsOn) <= toIsoDay(input.startsOn)) {
    throw new RuleError('End date must be after the start date.');
  }

  return store.repo('Pledge').create({
    ownerSub: me.sub,
    ownerName: me.displayName,
    team,
    title,
    category: input.category,
    baselineAnnualKg: Math.round(input.baselineAnnualKg),
    reductionPct: input.reductionPct,
    startsOn: new Date(`${toIsoDay(input.startsOn)}T00:00:00.000Z`).toISOString(),
    endsOn: new Date(`${toIsoDay(input.endsOn)}T00:00:00.000Z`).toISOString(),
    status: 'active',
  });
}

export async function updatePledgeStatus(
  store: DataStore<Schema>,
  me: Person,
  pledge: Pledge,
  status: PledgeStatus,
): Promise<Pledge> {
  if (pledge.ownerSub !== me.sub && !me.isAdmin) {
    throw new PermissionError('Only the pledge owner can update this pledge.');
  }
  return store.repo('Pledge').update(pledge.id, { status });
}

export interface LogActivityInput {
  pledgeId: string;
  on: string;
  mode: string;
  quantity: number;
  occupants: number;
  tripKey?: string | null;
  kind: ActivityKind;
  note?: string | null;
}

export async function logActivity(
  store: DataStore<Schema>,
  me: Person,
  input: LogActivityInput,
): Promise<ActivityLog> {
  const [pledges, factors, existingLogs] = await Promise.all([
    store.repo('Pledge').list(),
    store.repo('EmissionFactor').list(),
    store.repo('ActivityLog').list(),
  ]);

  const pledge = pledges.find((p) => p.id === input.pledgeId);
  if (!pledge) throw new RuleError('Pledge not found.');
  if (pledge.ownerSub !== me.sub) {
    throw new PermissionError('You can only log activity against your own pledges.');
  }
  if (pledge.status === 'withdrawn' || pledge.status === 'lapsed') {
    throw new RuleError('Cannot log activity to a lapsed or withdrawn pledge.');
  }

  const day = toIsoDay(input.on);
  const f = factorAt(factors, input.mode, day);
  if (!f) {
    throw new RuleError(`No emission factor for "${input.mode}" valid on ${day}.`);
  }

  // Rule 4: Daily plausibility check
  const sameDayQty = existingLogs
    .filter((l) => l.pledgeId === pledge.id && l.kind === 'activity' && toIsoDay(l.on) === day)
    .reduce((sum, l) => sum + l.quantity, 0);
  validateActivityPlausibility(pledge.category, input.kind, input.quantity, input.kind === 'activity' ? sameDayQty : 0);

  // Rule 5: Carpool tripKey check
  const cleanTripKey = input.tripKey?.trim() || null;
  validateCarpoolTripKey(cleanTripKey, input.occupants, me.sub, existingLogs);

  const cleanNote = input.note?.trim() || null;
  if (cleanNote && cleanNote.length > limits.note.max) {
    throw new RuleError(`Note must be at most ${limits.note.max} characters.`);
  }

  return store.repo('ActivityLog').create({
    pledgeId: pledge.id,
    ownerSub: me.sub,
    on: new Date(`${day}T12:00:00.000Z`).toISOString(),
    mode: input.mode,
    quantity: Math.round(input.quantity * 100) / 100,
    occupants: input.occupants,
    tripKey: cleanTripKey,
    kind: input.kind,
    note: cleanNote,
  });
}

export interface AddEmissionFactorInput {
  mode: string;
  category: PledgeCategory;
  unit: string;
  kgCo2ePerUnit: number;
  source: string;
  validFrom: string;
}

export async function addEmissionFactor(
  store: DataStore<Schema>,
  me: Person,
  input: AddEmissionFactorInput,
): Promise<EmissionFactor> {
  if (!me.isAdmin) {
    throw new PermissionError('Only the Sustainability lead can add or update emission factors.');
  }
  const mode = input.mode.trim();
  const unit = input.unit.trim();
  const source = input.source.trim();
  if (mode.length < limits.mode.min || mode.length > limits.mode.max) {
    throw new RuleError(`Mode must be ${limits.mode.min}–${limits.mode.max} characters.`);
  }
  if (unit.length < limits.unit.min || unit.length > limits.unit.max) {
    throw new RuleError(`Unit must be ${limits.unit.min}–${limits.unit.max} characters.`);
  }
  if (source.length < limits.source.min || source.length > limits.source.max) {
    throw new RuleError(`Source must be ${limits.source.min}–${limits.source.max} characters.`);
  }
  if (!Number.isFinite(input.kgCo2ePerUnit) || input.kgCo2ePerUnit < 0 || input.kgCo2ePerUnit > 500) {
    throw new RuleError('Emission factor must be between 0 and 500 kg CO2e/unit.');
  }

  return store.repo('EmissionFactor').create({
    mode,
    category: input.category,
    unit,
    kgCo2ePerUnit: Math.round(input.kgCo2ePerUnit * 10000) / 10000,
    source,
    validFrom: new Date(`${toIsoDay(input.validFrom)}T00:00:00.000Z`).toISOString(),
  });
}

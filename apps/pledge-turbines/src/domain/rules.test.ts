import { describe, expect, it } from 'vitest';

import type { ActivityLog, EmissionFactor, Pledge } from '../model';
import {
  evaluatePledge,
  factorAt,
  logEmissionsKg,
  summarizeCarpoolTrips,
  summarizeTeams,
  validateActivityPlausibility,
  validateCarpoolTripKey,
} from './rules';

const FACTORS: EmissionFactor[] = [
  {
    id: 'f-car-v1',
    mode: 'car_petrol_km',
    category: 'commute',
    unit: 'km',
    kgCo2ePerUnit: 0.192,
    source: 'DEFRA 2025 v1',
    validFrom: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'f-car-v2',
    mode: 'car_petrol_km',
    category: 'commute',
    unit: 'km',
    kgCo2ePerUnit: 0.171,
    source: 'DEFRA 2026 mid-year',
    validFrom: '2026-07-01T00:00:00.000Z',
  },
  {
    id: 'f-offset',
    mode: 'verified_offset_kg',
    category: 'commute',
    unit: 'kg',
    kgCo2ePerUnit: 1.0,
    source: 'Gold Standard',
    validFrom: '2026-01-01T00:00:00.000Z',
  },
];

const BASE_PLEDGE: Pledge = {
  id: 'p-1',
  ownerSub: 'u-1',
  ownerName: 'Sam Taylor',
  team: 'North Ridge',
  title: 'Half-car commute',
  category: 'commute',
  baselineAnnualKg: 2000,
  reductionPct: 30,
  startsOn: '2026-01-01T00:00:00.000Z',
  endsOn: '2026-12-31T00:00:00.000Z',
  status: 'active',
};

describe('Rule 1: versioned emission factors (factorAt)', () => {
  it('uses old factor before validFrom and new factor on/after boundary day', () => {
    const before = factorAt(FACTORS, 'car_petrol_km', '2026-06-30');
    const onDay = factorAt(FACTORS, 'car_petrol_km', '2026-07-01');
    const after = factorAt(FACTORS, 'car_petrol_km', '2026-08-15');

    expect(before?.kgCo2ePerUnit).toBe(0.192);
    expect(onDay?.kgCo2ePerUnit).toBe(0.171);
    expect(after?.kgCo2ePerUnit).toBe(0.171);

    const logBefore: ActivityLog = {
      id: 'l-1',
      pledgeId: 'p-1',
      ownerSub: 'u-1',
      on: '2026-06-30T09:00:00.000Z',
      mode: 'car_petrol_km',
      quantity: 100,
      occupants: 1,
      tripKey: null,
      kind: 'activity',
      note: null,
    };
    const logOnDay: ActivityLog = { ...logBefore, id: 'l-2', on: '2026-07-01T09:00:00.000Z' };
    expect(logEmissionsKg(logBefore, FACTORS)).toBeCloseTo(19.2, 4);
    expect(logEmissionsKg(logOnDay, FACTORS)).toBeCloseTo(17.1, 4);
  });

  it('never re-prices old logs when a newer factor arrives, but reports factorImpact', () => {
    const logs: ActivityLog[] = [
      {
        id: 'l-1',
        pledgeId: 'p-1',
        ownerSub: 'u-1',
        on: '2026-06-10T09:00:00.000Z',
        mode: 'car_petrol_km',
        quantity: 100,
        occupants: 1,
        tripKey: null,
        kind: 'activity',
        note: null,
      },
    ];
    const m = evaluatePledge(BASE_PLEDGE, logs, FACTORS, '2026-07-10');
    expect(m.activityKg).toBeCloseTo(19.2, 4);
    expect(m.factorImpact).not.toBeNull();
    expect(m.factorImpact?.oldFactor).toBe(0.192);
    expect(m.factorImpact?.newFactor).toBe(0.171);
    expect(m.factorImpact?.hypotheticalDeltaKg).toBeCloseTo(-2.1, 4);
  });
});

describe('Rule 2 & 4: glide path, projection, plausibility and quiet pledges', () => {
  it('computes glide path, pace ratio, and rolling 28-day projection', () => {
    // 182 days elapsed of 364; budget = 2000 * 0.70 = 1400; allowedToDate = 1400 * 182 / 365 = 698.08
    const logs: ActivityLog[] = [
      {
        id: 'l-early',
        pledgeId: 'p-1',
        ownerSub: 'u-1',
        on: '2026-04-01T00:00:00.000Z',
        mode: 'car_petrol_km',
        quantity: 2000,
        occupants: 1,
        tripKey: null,
        kind: 'activity',
        note: null,
      },
      {
        id: 'l-recent',
        pledgeId: 'p-1',
        ownerSub: 'u-1',
        on: '2026-06-25T00:00:00.000Z',
        mode: 'car_petrol_km',
        quantity: 500,
        occupants: 1,
        tripKey: null,
        kind: 'activity',
        note: null,
      },
    ];
    const m = evaluatePledge(BASE_PLEDGE, logs, FACTORS, '2026-07-02');
    expect(m.activityKg).toBeCloseTo(2500 * 0.192, 3); // 480 kg
    expect(m.allowedToDateKg).toBeCloseTo((1400 * 182) / 365, 2);
    expect(m.paceRatio).toBeGreaterThan(1.4);
    expect(m.paceBand).toBe('ahead');
    expect(m.isQuiet).toBe(false);
    expect(m.projectionReliable).toBe(true);
    // Rolling 28-day rate = (500 * 0.192) / 28 = 96 / 28 = 3.42857 kg/day
    const expectedProj = 480 + (96 / 28) * m.daysLeft;
    expect(m.projectedAnnualKg).toBeCloseTo(expectedProj, 2);
  });

  it('marks a pledge quiet and projection unreliable when no log for 14+ days', () => {
    const logs: ActivityLog[] = [
      {
        id: 'l-old',
        pledgeId: 'p-1',
        ownerSub: 'u-1',
        on: '2026-06-01T00:00:00.000Z',
        mode: 'car_petrol_km',
        quantity: 200,
        occupants: 1,
        tripKey: null,
        kind: 'activity',
        note: null,
      },
    ];
    const boundary13 = evaluatePledge(BASE_PLEDGE, logs, FACTORS, '2026-06-14');
    const boundary14 = evaluatePledge(BASE_PLEDGE, logs, FACTORS, '2026-06-15');
    expect(boundary13.isQuiet).toBe(false);
    expect(boundary13.projectionReliable).toBe(true);
    expect(boundary14.isQuiet).toBe(true);
    expect(boundary14.projectionReliable).toBe(false);
  });

  it('rejects daily quantities above category plausibility limits', () => {
    expect(() => validateActivityPlausibility('commute', 'activity', 300)).not.toThrow();
    expect(() => validateActivityPlausibility('commute', 'activity', 301)).toThrow(/plausibility limit/);
    expect(() => validateActivityPlausibility('home_energy', 'activity', 151)).toThrow(/plausibility limit/);
    expect(() => validateActivityPlausibility('cloud', 'activity', 501)).toThrow(/plausibility limit/);
    expect(() => validateActivityPlausibility('commute', 'activity', 120, 200)).toThrow(/plausibility limit/);
  });
});

describe('Rule 3: offsets capped at 10% of baseline', () => {
  it('shows offsets above 10% of baseline as excess and does not count them', () => {
    const logs: ActivityLog[] = [
      {
        id: 'l-act',
        pledgeId: 'p-1',
        ownerSub: 'u-1',
        on: '2026-06-20T00:00:00.000Z',
        mode: 'car_petrol_km',
        quantity: 2000,
        occupants: 1,
        tripKey: null,
        kind: 'activity',
        note: null,
      },
      {
        id: 'l-off',
        pledgeId: 'p-1',
        ownerSub: 'u-1',
        on: '2026-06-21T00:00:00.000Z',
        mode: 'verified_offset_kg',
        quantity: 350, // 17.5% of 2000 kg baseline; cap is 200 kg
        occupants: 1,
        tripKey: null,
        kind: 'offset',
        note: null,
      },
    ];
    const m = evaluatePledge(BASE_PLEDGE, logs, FACTORS, '2026-06-25');
    expect(m.offsetCapKg).toBe(200);
    expect(m.rawOffsetKg).toBe(350);
    expect(m.countedOffsetKg).toBe(200);
    expect(m.excessOffsetKg).toBe(150);
    expect(m.hitOffsetCap).toBe(true);
    expect(m.effectiveActualKg).toBeCloseTo(2000 * 0.192 - 200, 3);
  });
});

describe('Rule 5: carpool tripKey deduplication and team totals', () => {
  it('splits a shared carpool trip by occupants so two partners total one car trip', () => {
    const logs: ActivityLog[] = [
      {
        id: 'c-1',
        pledgeId: 'p-1',
        ownerSub: 'u-1',
        on: '2026-07-10T08:00:00.000Z',
        mode: 'car_petrol_km',
        quantity: 40,
        occupants: 2,
        tripKey: 'carpool-2026-07-10-a',
        kind: 'activity',
        note: null,
      },
      {
        id: 'c-2',
        pledgeId: 'p-2',
        ownerSub: 'u-2',
        on: '2026-07-10T08:00:00.000Z',
        mode: 'car_petrol_km',
        quantity: 40,
        occupants: 2,
        tripKey: 'carpool-2026-07-10-a',
        kind: 'activity',
        note: null,
      },
    ];
    const summaries = summarizeCarpoolTrips(logs, FACTORS);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].totalAllocatedKg).toBeCloseTo(summaries[0].singleCarTripKg, 5);
    expect(summaries[0].totalAllocatedKg).toBeCloseTo(40 * 0.171, 5);

    // Third claim beyond occupants=2 must be rejected
    expect(() => validateCarpoolTripKey('carpool-2026-07-10-a', 2, 'u-3', logs)).toThrow(/no further claims/);
    // Duplicate claim by same owner must be rejected
    expect(() => validateCarpoolTripKey('carpool-2026-07-10-a', 2, 'u-1', [logs[0]])).toThrow(/already logged/);
  });

  it('team summary adds pledges only', () => {
    const p2: Pledge = { ...BASE_PLEDGE, id: 'p-2', ownerSub: 'u-2', ownerName: 'Maya Chen', baselineAnnualKg: 1000 };
    const m1 = evaluatePledge(BASE_PLEDGE, [], FACTORS, '2026-07-10');
    const m2 = evaluatePledge(p2, [], FACTORS, '2026-07-10');
    const teams = summarizeTeams([m1, m2]);
    expect(teams).toHaveLength(1);
    expect(teams[0].baselineAnnualKg).toBe(3000);
    expect(teams[0].pledgeCount).toBe(2);
  });
});

import type { DataStore } from '@x10/shared/data';
import { addDays } from '@x10/shared/lib';
import type { SeedContext } from '@x10/shared/runtime';

import type { PledgeCategory, PledgeStatus, Schema } from './model';
import { TEAMS } from './domain/config';

/** Deterministic PRNG (Mulberry32) so seed rows never drift across runs. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SeedPledgeSpec {
  ownerSub: string;
  ownerName: string;
  team: (typeof TEAMS)[number];
  title: string;
  category: PledgeCategory;
  mode: string;
  baselineAnnualKg: number;
  reductionPct: number;
  status: PledgeStatus;
  profile: 'ahead' | 'on_pace' | 'behind' | 'quiet' | 'lapsed' | 'offset_cap' | 'close_achieved';
  carpoolPartner?: boolean;
}

/**
 * Spec seed:
 * - 28 pledges in 4 teams
 * - Factor book with two versions of petrol-car factor (changing at mid-year)
 * - 640 activity logs
 * - A carpool pair sharing 12 trips
 * - One pledge that hit the offset cap (>10% of baseline)
 * - Three quiet pledges (no log for 14+ days)
 */
export async function seed(store: DataStore<Schema>, ctx: SeedContext): Promise<void> {
  const rng = mulberry32(11042026);
  const now = ctx.now;
  const yearStart = addDays(now, -210);
  const midYearChange = addDays(now, -45); // mid-year factor update 45 days before now
  const yearEnd = addDays(now, 155);
  const closeEnd = addDays(now, 24); // within 45d for "close to achieved"

  const factorRepo = store.repo('EmissionFactor');
  const pledgeRepo = store.repo('Pledge');
  const logRepo = store.repo('ActivityLog');

  // 1. Versioned factor book (two versions of car_petrol_km changing at mid-year)
  const factorSeed = [
    { mode: 'car_petrol_km', category: 'commute' as const, unit: 'km', kgCo2ePerUnit: 0.192, source: 'DEFRA Transport Factors v1 (H1)', validFrom: addDays(yearStart, -15) },
    { mode: 'car_petrol_km', category: 'commute' as const, unit: 'km', kgCo2ePerUnit: 0.171, source: 'DEFRA Transport Factors v2 (Mid-year fleet update)', validFrom: midYearChange },
    { mode: 'car_ev_km', category: 'commute' as const, unit: 'km', kgCo2ePerUnit: 0.048, source: 'National Grid EV Factor', validFrom: addDays(yearStart, -15) },
    { mode: 'rail_km', category: 'commute' as const, unit: 'km', kgCo2ePerUnit: 0.035, source: 'Regional Rail Authority', validFrom: addDays(yearStart, -15) },
    { mode: 'bike_km', category: 'commute' as const, unit: 'km', kgCo2ePerUnit: 0.0, source: 'Zero-tailpipe active travel', validFrom: addDays(yearStart, -15) },
    { mode: 'flight_short_km', category: 'travel' as const, unit: 'km', kgCo2ePerUnit: 0.255, source: 'ICAO Short-Haul with RF', validFrom: addDays(yearStart, -15) },
    { mode: 'grid_electricity_kwh', category: 'home_energy' as const, unit: 'kWh', kgCo2ePerUnit: 0.233, source: 'Grid Carbon Intensity Bulletin', validFrom: addDays(yearStart, -15) },
    { mode: 'cloud_compute_kwh', category: 'cloud' as const, unit: 'kWh', kgCo2ePerUnit: 0.185, source: 'Cloud Sustainability Region Mix', validFrom: addDays(yearStart, -15) },
    { mode: 'beef_meal', category: 'meals' as const, unit: 'meals', kgCo2ePerUnit: 6.2, source: 'Poore & Nemecek LCA', validFrom: addDays(yearStart, -15) },
    { mode: 'plant_meal', category: 'meals' as const, unit: 'meals', kgCo2ePerUnit: 0.9, source: 'Poore & Nemecek LCA', validFrom: addDays(yearStart, -15) },
    { mode: 'verified_offset_kg', category: 'commute' as const, unit: 'kg', kgCo2ePerUnit: 1.0, source: 'Gold Standard Verified Removal', validFrom: addDays(yearStart, -15) },
  ];

  for (const f of factorSeed) {
    await factorRepo.create(f);
  }

  const [lead, sam, maya] = ctx.people;

  // 2. 28 pledges across 4 teams (7 per team)
  const specs: SeedPledgeSpec[] = [
    // North Ridge (7)
    { ownerSub: sam.sub, ownerName: sam.displayName, team: 'North Ridge', title: 'Carpool & rail commute', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 2650, reductionPct: 35, status: 'active', profile: 'ahead', carpoolPartner: true },
    { ownerSub: maya.sub, ownerName: maya.displayName, team: 'North Ridge', title: 'Shared north-corridor drive', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 2400, reductionPct: 30, status: 'active', profile: 'on_pace', carpoolPartner: true },
    { ownerSub: lead.sub, ownerName: lead.displayName, team: 'North Ridge', title: 'Rail-first regional trips', category: 'travel', mode: 'flight_short_km', baselineAnnualKg: 3800, reductionPct: 45, status: 'active', profile: 'close_achieved' },
    { ownerSub: 'p-liam', ownerName: 'Liam Okafor', team: 'North Ridge', title: 'Heat-pump off-peak shift', category: 'home_energy', mode: 'grid_electricity_kwh', baselineAnnualKg: 1950, reductionPct: 25, status: 'active', profile: 'behind' },
    { ownerSub: 'p-nora', ownerName: 'Nora Lindqvist', team: 'North Ridge', title: 'Rightsize nightly ETL', category: 'cloud', mode: 'cloud_compute_kwh', baselineAnnualKg: 1450, reductionPct: 40, status: 'active', profile: 'ahead' },
    { ownerSub: 'p-dev', ownerName: 'Dev Patel', team: 'North Ridge', title: 'Plant-forward weekday lunches', category: 'meals', mode: 'beef_meal', baselineAnnualKg: 820, reductionPct: 50, status: 'active', profile: 'quiet' },
    { ownerSub: 'p-claire', ownerName: 'Claire Moreau', team: 'North Ridge', title: 'Bike twice a week', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 1700, reductionPct: 20, status: 'lapsed', profile: 'lapsed' },

    // Harbour Grid (7)
    { ownerSub: 'p-owen', ownerName: 'Owen Gallagher', team: 'Harbour Grid', title: 'Cut solo highway miles', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 3100, reductionPct: 30, status: 'active', profile: 'offset_cap' },
    { ownerSub: 'p-hana', ownerName: 'Hana Takahashi', team: 'Harbour Grid', title: 'EV charging on wind tariff', category: 'commute', mode: 'car_ev_km', baselineAnnualKg: 1200, reductionPct: 35, status: 'active', profile: 'ahead' },
    { ownerSub: 'p-tariq', ownerName: 'Tariq Mansour', team: 'Harbour Grid', title: 'Consolidate client flights', category: 'travel', mode: 'flight_short_km', baselineAnnualKg: 4200, reductionPct: 40, status: 'active', profile: 'behind' },
    { ownerSub: 'p-elena', ownerName: 'Elena Costa', team: 'Harbour Grid', title: 'Home office solar timer', category: 'home_energy', mode: 'grid_electricity_kwh', baselineAnnualKg: 1650, reductionPct: 30, status: 'active', profile: 'on_pace' },
    { ownerSub: 'p-ben', ownerName: 'Ben Kowalski', team: 'Harbour Grid', title: 'Trim dev cluster idle hours', category: 'cloud', mode: 'cloud_compute_kwh', baselineAnnualKg: 2300, reductionPct: 35, status: 'active', profile: 'close_achieved' },
    { ownerSub: 'p-priya', ownerName: 'Priya Nair', team: 'Harbour Grid', title: 'Low-carbon canteen choices', category: 'meals', mode: 'beef_meal', baselineAnnualKg: 760, reductionPct: 45, status: 'active', profile: 'ahead' },
    { ownerSub: 'p-jules', ownerName: 'Jules Mercier', team: 'Harbour Grid', title: 'Ferry & cycle harbour link', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 2050, reductionPct: 25, status: 'active', profile: 'quiet' },

    // Solstice Ops (7)
    { ownerSub: 'p-freya', ownerName: 'Freya Holm', team: 'Solstice Ops', title: 'Retire short-haul hops', category: 'travel', mode: 'flight_short_km', baselineAnnualKg: 3500, reductionPct: 50, status: 'active', profile: 'ahead' },
    { ownerSub: 'p-mateo', ownerName: 'Mateo Silva', team: 'Solstice Ops', title: 'Park-and-ride suburban leg', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 2750, reductionPct: 30, status: 'active', profile: 'behind' },
    { ownerSub: 'p-sara', ownerName: 'Sara Al-Rashid', team: 'Solstice Ops', title: 'Winter thermostat setback', category: 'home_energy', mode: 'grid_electricity_kwh', baselineAnnualKg: 2100, reductionPct: 25, status: 'active', profile: 'on_pace' },
    { ownerSub: 'p-kofi', ownerName: 'Kofi Mensah', team: 'Solstice Ops', title: 'Spot-instance batch windows', category: 'cloud', mode: 'cloud_compute_kwh', baselineAnnualKg: 2900, reductionPct: 35, status: 'active', profile: 'ahead' },
    { ownerSub: 'p-ingrid', ownerName: 'Ingrid Solberg', team: 'Solstice Ops', title: 'Zero-beef team offsites', category: 'meals', mode: 'beef_meal', baselineAnnualKg: 940, reductionPct: 60, status: 'active', profile: 'close_achieved' },
    { ownerSub: 'p-leo', ownerName: 'Leo Vance', team: 'Solstice Ops', title: 'Hybrid two-day commute cap', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 1850, reductionPct: 30, status: 'active', profile: 'on_pace' },
    { ownerSub: 'p-zoe', ownerName: 'Zoe Papadopoulos', team: 'Solstice Ops', title: 'Cold-water laundry & drying', category: 'home_energy', mode: 'grid_electricity_kwh', baselineAnnualKg: 1350, reductionPct: 20, status: 'lapsed', profile: 'lapsed' },

    // Meridian Data (7)
    { ownerSub: 'p-arjun', ownerName: 'Arjun Verma', team: 'Meridian Data', title: 'Prune stale warehouse tables', category: 'cloud', mode: 'cloud_compute_kwh', baselineAnnualKg: 3300, reductionPct: 40, status: 'active', profile: 'ahead' },
    { ownerSub: 'p-mei', ownerName: 'Mei-Ling Zhou', team: 'Meridian Data', title: 'Train pass over ring-road', category: 'commute', mode: 'car_petrol_km', baselineAnnualKg: 2500, reductionPct: 40, status: 'active', profile: 'on_pace' },
    { ownerSub: 'p-callum', ownerName: 'Callum Fraser', team: 'Meridian Data', title: 'Quarterly summit via video', category: 'travel', mode: 'flight_short_km', baselineAnnualKg: 4050, reductionPct: 35, status: 'active', profile: 'behind' },
    { ownerSub: 'p-amara', ownerName: 'Amara Diallo', team: 'Meridian Data', title: 'Smart-plug home lab shutdown', category: 'home_energy', mode: 'grid_electricity_kwh', baselineAnnualKg: 1800, reductionPct: 30, status: 'active', profile: 'ahead' },
    { ownerSub: 'p-tomas', ownerName: 'Tomas Novak', team: 'Meridian Data', title: 'Seasonal plant meal swap', category: 'meals', mode: 'beef_meal', baselineAnnualKg: 890, reductionPct: 45, status: 'active', profile: 'on_pace' },
    { ownerSub: 'p-rachel', ownerName: 'Rachel Kim', team: 'Meridian Data', title: 'Region-shifted ML training', category: 'cloud', mode: 'cloud_compute_kwh', baselineAnnualKg: 2600, reductionPct: 30, status: 'active', profile: 'quiet' },
    { ownerSub: 'p-hugo', ownerName: 'Hugo Alvarez', team: 'Meridian Data', title: 'Shared shuttle & rail link', category: 'commute', mode: 'rail_km', baselineAnnualKg: 1400, reductionPct: 25, status: 'active', profile: 'ahead' },
  ];

  const createdPledges: { id: string; spec: SeedPledgeSpec }[] = [];
  for (const spec of specs) {
    const endsOn = spec.profile === 'close_achieved' ? closeEnd : yearEnd;
    const startsOn = spec.profile === 'close_achieved' ? addDays(closeEnd, -365) : yearStart;
    const p = await pledgeRepo.create({
      ownerSub: spec.ownerSub,
      ownerName: spec.ownerName,
      team: spec.team,
      title: spec.title,
      category: spec.category,
      baselineAnnualKg: spec.baselineAnnualKg,
      reductionPct: spec.reductionPct,
      startsOn,
      endsOn,
      status: spec.status,
    });
    createdPledges.push({ id: p.id, spec });
  }

  // Factor lookup for generating realistic quantities targeting each pledge's profile
  const unitFactor: Record<string, number> = {
    car_petrol_km: 0.185,
    car_ev_km: 0.048,
    rail_km: 0.035,
    flight_short_km: 0.255,
    grid_electricity_kwh: 0.233,
    cloud_compute_kwh: 0.185,
    beef_meal: 6.2,
  };

  // 3. Build exactly 640 activity logs deterministically
  // First: 12 shared carpool trips (24 logs total) between Sam Taylor and Maya Chen
  const carpoolPair = createdPledges.filter((c) => c.spec.carpoolPartner);
  let totalLogs = 0;

  if (carpoolPair.length === 2) {
    for (let i = 0; i < 12; i++) {
      const daysAgo = 5 + i * 11; // spans both before and after mid-year factor change (-45d)
      const tripDate = addDays(now, -daysAgo);
      const distanceKm = 34 + Math.round(rng() * 14);
      const tripKey = `carpool-north-${String(i + 1).padStart(2, '0')}`;
      for (const partner of carpoolPair) {
        await logRepo.create({
          pledgeId: partner.id,
          ownerSub: partner.spec.ownerSub,
          on: tripDate,
          mode: 'car_petrol_km',
          quantity: distanceKm,
          occupants: 2,
          tripKey,
          kind: 'activity',
          note: 'Shared north-corridor carpool',
        });
        totalLogs += 1;
      }
    }
  }

  // Next: Offset cap pledge (Owen Gallagher) gets 2 offset logs totalling 16% of baseline (500 kg > 310 kg cap)
  const offsetCapEntry = createdPledges.find((c) => c.spec.profile === 'offset_cap');
  if (offsetCapEntry) {
    await logRepo.create({
      pledgeId: offsetCapEntry.id,
      ownerSub: offsetCapEntry.spec.ownerSub,
      on: addDays(now, -62),
      mode: 'verified_offset_kg',
      quantity: 280,
      occupants: 1,
      tripKey: null,
      kind: 'offset',
      note: 'Q2 verified biochar removal certificate',
    });
    await logRepo.create({
      pledgeId: offsetCapEntry.id,
      ownerSub: offsetCapEntry.spec.ownerSub,
      on: addDays(now, -12),
      mode: 'verified_offset_kg',
      quantity: 220,
      occupants: 1,
      tripKey: null,
      kind: 'offset',
      note: 'Q3 reforestation offset bundle (exceeds 10% cap)',
    });
    totalLogs += 2;
  }

  // Remaining logs: 640 - totalLogs = 614 logs distributed across the 28 pledges (21-22 logs each)
  const remaining = 640 - totalLogs;
  const basePerPledge = Math.floor(remaining / createdPledges.length);
  let extra = remaining % createdPledges.length;

  for (let idx = 0; idx < createdPledges.length; idx++) {
    const { id, spec } = createdPledges[idx];
    const count = basePerPledge + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;

    const elapsedDays = spec.profile === 'close_achieved' ? 341 : 210;
    const budget = spec.baselineAnnualKg * (1 - spec.reductionPct / 100);
    const allowedToDate = (budget * elapsedDays) / 365;

    // Target actual emissions based on profile
    const mult =
      spec.profile === 'ahead'
        ? 0.72 + rng() * 0.14
        : spec.profile === 'close_achieved'
          ? 0.80 + rng() * 0.08
          : spec.profile === 'on_pace'
            ? 0.96 + rng() * 0.12
            : spec.profile === 'behind'
              ? 1.28 + rng() * 0.24
              : spec.profile === 'offset_cap'
                ? 1.18
                : spec.profile === 'quiet'
                  ? 0.92
                  : 0.65; // lapsed

    // Subtract approx carpool share if carpool partner
    const existingApprox = spec.carpoolPartner ? 44 : 0;
    const targetKg = Math.max(40, allowedToDate * mult - existingApprox);
    const kgPerLog = targetKg / Math.max(1, count);
    const perUnit = unitFactor[spec.mode] ?? 0.2;

    // Determine date span for logs (quiet pledges stop 18-24 days ago; lapsed stop 45 days ago)
    const minDaysAgo =
      spec.profile === 'quiet'
        ? 18 + (idx % 7)
        : spec.profile === 'lapsed'
          ? 48
          : 1;
    const maxDaysAgo = Math.min(200, elapsedDays - 4);

    for (let j = 0; j < count; j++) {
      const frac = count === 1 ? 0.5 : j / (count - 1);
      const daysAgo = Math.round(maxDaysAgo - frac * (maxDaysAgo - minDaysAgo));
      const jitter = 0.82 + rng() * 0.36;
      let qty = (kgPerLog * jitter) / perUnit;
      // Keep well within plausibility limits
      if (spec.category === 'commute') qty = Math.min(240, Math.max(6, qty));
      if (spec.category === 'home_energy') qty = Math.min(120, Math.max(4, qty));
      if (spec.category === 'cloud') qty = Math.min(420, Math.max(10, qty));
      if (spec.category === 'meals') qty = Math.min(14, Math.max(1, Math.round(qty)));
      if (spec.category === 'travel') qty = Math.min(4500, Math.max(80, qty));

      await logRepo.create({
        pledgeId: id,
        ownerSub: spec.ownerSub,
        on: addDays(now, -daysAgo),
        mode: spec.mode,
        quantity: Math.round(qty * 10) / 10,
        occupants: 1,
        tripKey: null,
        kind: 'activity',
        note: j === count - 1 ? 'Routine logged period' : null,
      });
      totalLogs += 1;
    }
  }
}

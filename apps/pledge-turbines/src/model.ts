/**
 * App data types and runtime entity definitions. Keep in step with rayfin/data/*.ts.
 * Dates are ISO strings in the app; optional fields are `| null`.
 */
import type { EntityDefs } from '@x10/shared/data';
import { AppMarkerDef, PersonDef, type AppMarker, type Person } from '@x10/shared/identity';

export const PLEDGE_CATEGORIES = ['commute', 'travel', 'home_energy', 'cloud', 'meals'] as const;
export type PledgeCategory = (typeof PLEDGE_CATEGORIES)[number];

export const PLEDGE_STATUSES = ['active', 'achieved', 'lapsed', 'withdrawn'] as const;
export type PledgeStatus = (typeof PLEDGE_STATUSES)[number];

export const ACTIVITY_KINDS = ['activity', 'offset'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const limits = {
  mode: { min: 2, max: 40 },
  unit: { min: 1, max: 20 },
  source: { min: 2, max: 120 },
  team: { min: 2, max: 40 },
  title: { min: 3, max: 100 },
  reductionPct: { min: 5, max: 90 },
  occupants: { min: 1, max: 6 },
  tripKey: { max: 40 },
  note: { max: 200 },
} as const;

export interface EmissionFactor {
  id: string;
  mode: string;
  category: PledgeCategory;
  unit: string;
  kgCo2ePerUnit: number;
  source: string;
  validFrom: string;
}

export interface Pledge {
  id: string;
  ownerSub: string;
  ownerName: string;
  team: string;
  title: string;
  category: PledgeCategory;
  baselineAnnualKg: number;
  reductionPct: number;
  startsOn: string;
  endsOn: string;
  status: PledgeStatus;
}

export interface ActivityLog {
  id: string;
  pledgeId: string;
  ownerSub: string;
  on: string;
  mode: string;
  quantity: number;
  occupants: number;
  tripKey: string | null;
  kind: ActivityKind;
  note: string | null;
}

export type Schema = {
  Person: Person;
  AppMarker: AppMarker;
  EmissionFactor: EmissionFactor;
  Pledge: Pledge;
  ActivityLog: ActivityLog;
};

export const defs: EntityDefs<Schema> = {
  Person: PersonDef,
  AppMarker: AppMarkerDef,
  EmissionFactor: {
    name: 'EmissionFactor',
    fields: {
      id: 'uuid',
      mode: 'text',
      category: 'text',
      unit: 'text',
      kgCo2ePerUnit: 'decimal',
      source: 'text',
      validFrom: 'date',
    },
  },
  Pledge: {
    name: 'Pledge',
    fields: {
      id: 'uuid',
      ownerSub: 'text',
      ownerName: 'text',
      team: 'text',
      title: 'text',
      category: 'text',
      baselineAnnualKg: 'decimal',
      reductionPct: 'int',
      startsOn: 'date',
      endsOn: 'date',
      status: 'text',
    },
  },
  ActivityLog: {
    name: 'ActivityLog',
    fields: {
      id: 'uuid',
      pledgeId: 'uuid',
      ownerSub: 'text',
      on: 'date',
      mode: 'text',
      quantity: 'decimal',
      occupants: 'int',
      tripKey: 'text',
      kind: 'text',
      note: 'text',
    },
  },
};

import { date, decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

import type { PledgeCategory } from './EmissionFactor.js';

export const PLEDGE_STATUSES = ['active', 'achieved', 'lapsed', 'withdrawn'] as const;
export type PledgeStatus = (typeof PLEDGE_STATUSES)[number];

/**
 * Personal sustainability pledge owned by a single pledger.
 * Readable by all authenticated users (team totals need it); writes restricted to ownerSub.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.ownerSub),
})
@role('authenticated', 'update', {
  policy: (claims, item) => claims.sub.eq(item.ownerSub),
  exclude: ['ownerSub'],
})
@role('authenticated', 'delete', {
  policy: (claims, item) => claims.sub.eq(item.ownerSub),
})
export class Pledge {
  @uuid() id!: string;
  @text({ min: 1, max: 60 }) ownerSub!: string;
  @text({ min: 1, max: 100 }) ownerName!: string;
  @text({ min: 2, max: 40 }) team!: string;
  @text({ min: 3, max: 100 }) title!: string;
  @set('commute', 'travel', 'home_energy', 'cloud', 'meals') category!: PledgeCategory;
  @decimal() baselineAnnualKg!: number;
  @int() reductionPct!: number;
  @date() startsOn!: Date;
  @date() endsOn!: Date;
  @set('active', 'achieved', 'lapsed', 'withdrawn') status!: PledgeStatus;
}

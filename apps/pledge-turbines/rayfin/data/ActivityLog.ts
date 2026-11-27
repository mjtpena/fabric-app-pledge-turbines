import { date, decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

export const ACTIVITY_KINDS = ['activity', 'offset'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/**
 * Activity or offset log linked to a pledge.
 * Readable by all authenticated users (team totals & carpool tripKey checks); writes restricted to ownerSub.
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
export class ActivityLog {
  @uuid() id!: string;
  @uuid() pledgeId!: string;
  @text({ min: 1, max: 60 }) ownerSub!: string;
  @date() on!: Date;
  @text({ min: 2, max: 40 }) mode!: string;
  @decimal() quantity!: number;
  @int() occupants!: number;
  @text({ max: 40, optional: true }) tripKey?: string;
  @set('activity', 'offset') kind!: ActivityKind;
  @text({ max: 200, optional: true }) note?: string;
}

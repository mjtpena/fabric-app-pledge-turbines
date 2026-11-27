import { date, decimal, entity, role, set, text, uuid } from '@microsoft/rayfin-core';

export const PLEDGE_CATEGORIES = ['commute', 'travel', 'home_energy', 'cloud', 'meals'] as const;
export type PledgeCategory = (typeof PLEDGE_CATEGORIES)[number];

/**
 * Versioned emission factors. Readable by all authenticated users;
 * only sustainability leads (admins) may create or edit versions (enforced in src/domain).
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', ['create', 'update', 'delete'])
export class EmissionFactor {
  @uuid() id!: string;
  @text({ min: 2, max: 40 }) mode!: string;
  @set('commute', 'travel', 'home_energy', 'cloud', 'meals') category!: PledgeCategory;
  @text({ min: 1, max: 20 }) unit!: string;
  @decimal() kgCo2ePerUnit!: number;
  @text({ min: 2, max: 120 }) source!: string;
  @date() validFrom!: Date;
}

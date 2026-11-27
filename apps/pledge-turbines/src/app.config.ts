/**
 * App configuration. No React imports here: tools/seed-fabric.mjs loads this file in Node.
 */
import type { Persona } from '@x10/shared/identity';
import type { AppConfig } from '@x10/shared/runtime';

import { defs, type Schema } from './model';
import { seed } from './seed';

export const personas: Persona[] = [
  { sub: 'demo-lead', name: 'Alex Rivera', email: 'alex@example.com', isAdmin: true, role: 'Sustainability lead' },
  { sub: 'demo-sam', name: 'Sam Taylor', email: 'sam@example.com', isAdmin: false, role: 'Pledger (North Ridge)' },
  { sub: 'demo-maya', name: 'Maya Chen', email: 'maya@example.com', isAdmin: false, role: 'Pledger (Carpool partner)' },
];

export const config: AppConfig<Schema> = {
  appId: 'pledge-turbines',
  title: 'Pledge Turbines',
  tagline: 'Sustainability pledges measured in kg CO2e',
  accent: 'jade',
  logoPaths: [
    'M12 11v10',
    'M8.5 21h7',
    'M12 11L12 3',
    'M12 11L19 15',
    'M12 11L5 15',
  ],
  defs,
  personas,
  seed,
  nav: [
    { to: '/', label: 'Wind farm', end: true },
    { to: '/hub', label: 'Hub' },
    { to: '/anemometer', label: 'Anemometer' },
    { to: '/factors', label: 'Factor book' },
    { to: '/yield', label: 'Yield report' },
    { to: '/about', label: 'About' },
  ],
};

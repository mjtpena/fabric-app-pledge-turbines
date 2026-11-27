import type { ThemeColors } from '@x10/shared/ui';

import type { PledgeCategory } from '../model';
import type { FarmLens } from '../domain/today';
import type { PledgeMetrics } from '../domain/rules';

export interface FarmPalette {
  isDark: boolean;
  skyTop: string;
  skyMid: string;
  horizonGlow: string;
  hillFar: string;
  hillNear: string;
  meadowBase: string;
  grassBlade: string;
  windStreak: string;
  towerBody: string;
  towerShadow: string;
  nacelle: string;
  blade: string;
  focusRing: string;
  labelBg: string;
  labelFg: string;
  paceAhead: string;
  paceOn: string;
  paceBehind: string;
  paceQuiet: string;
  paceLapsed: string;
  beaconLight: string;
  categoryColors: Record<PledgeCategory, string>;
  teamColors: Record<string, string>;
}

/**
 * Blue-hour wind farm palette for both dark (deep twilight) and light (crisp winter dawn).
 * Strictly avoids red+green pairing: uses jade accent, ice-blue, warm amber/ochre, and slate.
 */
export function buildFarmPalette(colors: ThemeColors): FarmPalette {
  const isDark = colors.dark;

  if (isDark) {
    return {
      isDark: true,
      skyTop: '#081326',
      skyMid: '#122747',
      horizonGlow: '#4d7ea8',
      hillFar: '#102136',
      hillNear: '#0d1d2b',
      meadowBase: '#0b1922',
      grassBlade: '#1f4440',
      windStreak: '#a6d8e8',
      towerBody: '#dce7ef',
      towerShadow: '#8ba3b8',
      nacelle: '#eef5fa',
      blade: '#f3f8fc',
      focusRing: '#4cc38a',
      labelBg: 'rgba(11, 23, 38, 0.84)',
      labelFg: '#edf4f9',
      paceAhead: '#3dd68c',
      paceOn: '#5eb8e6',
      paceBehind: '#f0a243',
      paceQuiet: '#8d9cb0',
      paceLapsed: '#566476',
      beaconLight: '#ff9642',
      categoryColors: {
        commute: '#3dd68c',
        travel: '#63b3ed',
        home_energy: '#f0b44c',
        cloud: '#a78bfa',
        meals: '#4fd1c5',
      },
      teamColors: {
        'North Ridge': '#3dd68c',
        'Harbour Grid': '#63b3ed',
        'Solstice Ops': '#f0b44c',
        'Meridian Data': '#a78bfa',
      },
    };
  }

  // Light theme: crisp blue-hour winter dawn with pale horizon band
  return {
    isDark: false,
    skyTop: '#26466d',
    skyMid: '#5882ab',
    horizonGlow: '#d7e8f4',
    hillFar: '#4c6d82',
    hillNear: '#3d5e66',
    meadowBase: '#335356',
    grassBlade: '#4f7a72',
    windStreak: '#e6f3fa',
    towerBody: '#f5f8fb',
    towerShadow: '#9db1c2',
    nacelle: '#ffffff',
    blade: '#ffffff',
    focusRing: '#18794e',
    labelBg: 'rgba(255, 255, 255, 0.90)',
    labelFg: '#102131',
    paceAhead: '#29a383',
    paceOn: '#3b8ec2',
    paceBehind: '#d97706',
    paceQuiet: '#718096',
    paceLapsed: '#64748b',
    beaconLight: '#f97316',
    categoryColors: {
      commute: '#29a383',
      travel: '#2b7cb3',
      home_energy: '#c98216',
      cloud: '#7c5cbf',
      meals: '#2c9aa0',
    },
    teamColors: {
      'North Ridge': '#29a383',
      'Harbour Grid': '#2b7cb3',
      'Solstice Ops': '#c98216',
      'Meridian Data': '#7c5cbf',
    },
  };
}

export function turbineColorForLens(
  m: PledgeMetrics,
  lens: FarmLens,
  palette: FarmPalette,
): string {
  switch (lens) {
    case 'pace':
      if (m.paceBand === 'lapsed') return palette.paceLapsed;
      if (m.isQuiet) return palette.paceQuiet;
      if (m.paceBand === 'ahead' || m.paceBand === 'achieved') return palette.paceAhead;
      if (m.paceBand === 'on_pace') return palette.paceOn;
      return palette.paceBehind;
    case 'category':
      return palette.categoryColors[m.pledge.category];
    case 'team':
      return palette.teamColors[m.pledge.team] ?? palette.paceOn;
    case 'baseline':
      if (m.pledge.baselineAnnualKg >= 3000) return palette.paceBehind;
      if (m.pledge.baselineAnnualKg >= 1800) return palette.paceOn;
      return palette.paceAhead;
    case 'reduction':
      if (m.pledge.reductionPct >= 40) return palette.paceAhead;
      if (m.pledge.reductionPct >= 30) return palette.paceOn;
      return palette.paceBehind;
  }
}

/** Deterministic angular velocity (rad/s) for a turbine rotor based on pace ratio. */
export function rotorSpeedRadPerSec(m: PledgeMetrics): number {
  if (m.paceBand === 'lapsed') return 0;
  if (m.isQuiet) return 0.25;
  if (m.paceBand === 'ahead' || m.paceBand === 'achieved') {
    return 1.65 + Math.min(0.9, (m.paceRatio - 1) * 0.8);
  }
  if (m.paceBand === 'on_pace') return 0.95;
  return 0.42; // behind pace turns slowly
}

/** Normalized tower height (0..1) from baselineAnnualKg (500..4500 kg). */
export function normalizedTowerHeight(baselineAnnualKg: number): number {
  return Math.max(0.18, Math.min(1, (baselineAnnualKg - 500) / 3800));
}

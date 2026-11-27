import type { PledgeCategory } from '../model';

/** Spec rules and constants for Pledge Turbines (Day 11.4). */
export const OFFSET_CAP = 0.10; // Offsets count at most 10% of annual baseline
export const QUIET_DAYS = 14; // No log for 14+ days marks projection unreliable
export const ROLLING_WINDOW_DAYS = 28; // Rolling daily rate window for annual projection
export const BEHIND_PACE_THRESHOLD = 0.85; // Behind pace by more than 15% (paceRatio < 0.85)
export const AHEAD_PACE_THRESHOLD = 1.05; // Ahead of pace (>= 1.05)
export const CLOSE_TO_ACHIEVED_DAYS = 45; // Within 45 days of end date and on track
export const DAYS_PER_YEAR = 365;

/** Daily plausibility limits per category (spec rule 4). */
export const DAILY_PLAUSIBILITY_LIMITS: Record<PledgeCategory, { max: number; unit: string }> = {
  commute: { max: 300, unit: 'km' },
  travel: { max: 20_000, unit: 'km' },
  home_energy: { max: 150, unit: 'kWh' },
  cloud: { max: 500, unit: 'kWh' },
  meals: { max: 20, unit: 'meals' },
};

export const CATEGORY_LABELS: Record<PledgeCategory, string> = {
  commute: 'Commute',
  travel: 'Travel',
  home_energy: 'Home energy',
  cloud: 'Cloud',
  meals: 'Meals',
};

export const MODE_LABELS: Record<string, string> = {
  car_petrol_km: 'Petrol car',
  car_ev_km: 'Electric car',
  rail_km: 'Regional rail',
  bike_km: 'Bicycle / walk',
  flight_short_km: 'Short-haul flight',
  grid_electricity_kwh: 'Grid electricity',
  cloud_compute_kwh: 'Cloud compute',
  beef_meal: 'High-impact meal',
  plant_meal: 'Plant-based meal',
  verified_offset_kg: 'Verified carbon offset',
};

export const TEAMS = ['North Ridge', 'Harbour Grid', 'Solstice Ops', 'Meridian Data'] as const;
export type TeamName = (typeof TEAMS)[number];

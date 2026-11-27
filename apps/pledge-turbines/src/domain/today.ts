import type { TodayItem } from '@x10/shared/ui';

import { BEHIND_PACE_THRESHOLD, MODE_LABELS } from './config';
import type { FarmSnapshot } from './turbines';

export type FarmLens = 'pace' | 'category' | 'team' | 'baseline' | 'reduction';
export type FarmRole = 'lead' | 'pledger';

export interface FarmTodayItem extends TodayItem {
  targetLens: FarmLens;
  focusPledgeId: string;
}

/**
 * Ranked Today items (3–5 clickable items) per spec:
 * 1. Pledges behind pace by >15% (paceRatio < 0.85)
 * 2. Quiet pledges (no log for 14+ days)
 * 3. New emission factors that change a pledge
 * 4. Offset cap hit
 * 5. Pledges close to achieved
 */
export function buildTodayItems(
  snapshot: FarmSnapshot,
  role: FarmRole,
  viewerSub: string,
): FarmTodayItem[] {
  const pool =
    role === 'pledger'
      ? snapshot.metrics.filter((m) => m.pledge.ownerSub === viewerSub)
      : snapshot.metrics;
  const scoped = pool.length > 0 ? pool : snapshot.metrics;

  const items: FarmTodayItem[] = [];
  const used = new Set<string>();

  // 1. Worst behind-pace pledges (>15% behind)
  const behind = scoped
    .filter((m) => m.pledge.status === 'active' && !m.isQuiet && m.paceRatio < BEHIND_PACE_THRESHOLD)
    .sort((a, b) => a.paceRatio - b.paceRatio);
  for (const m of behind.slice(0, 2)) {
    used.add(m.pledge.id);
    const pctBehind = Math.round((1 - m.paceRatio) * 100);
    items.push({
      id: `behind-${m.pledge.id}`,
      title: `${m.pledge.title} is ${pctBehind}% behind pace`,
      meta: `${m.pledge.ownerName} · ${m.pledge.team} · ${Math.round(m.effectiveActualKg)} / ${Math.round(m.allowedToDateKg)} kg`,
      severity: 'bad',
      value: `${m.paceRatio.toFixed(2)}×`,
      lens: 'Pace',
      targetLens: 'pace',
      focusPledgeId: m.pledge.id,
    });
  }

  // 2. Quiet pledges (no log for 14+ days)
  const quiet = scoped
    .filter((m) => m.isQuiet && !used.has(m.pledge.id))
    .sort((a, b) => (b.daysSinceLastLog ?? 99) - (a.daysSinceLastLog ?? 99));
  if (quiet.length > 0) {
    const q = quiet[0];
    used.add(q.pledge.id);
    items.push({
      id: `quiet-${q.pledge.id}`,
      title: `${q.pledge.title} quiet for ${q.daysSinceLastLog ?? 14}d`,
      meta: `${quiet.length} quiet ${quiet.length === 1 ? 'pledge' : 'pledges'} · projection unreliable`,
      severity: 'warn',
      value: 'Quiet',
      lens: 'Pace',
      targetLens: 'pace',
      focusPledgeId: q.pledge.id,
    });
  }

  // 3. New emission factor affecting a pledge
  const affected = scoped
    .filter((m) => m.factorImpact !== null && !used.has(m.pledge.id))
    .sort((a, b) => Math.abs(b.factorImpact!.hypotheticalDeltaKg) - Math.abs(a.factorImpact!.hypotheticalDeltaKg));
  if (affected.length > 0) {
    const a = affected[0];
    used.add(a.pledge.id);
    const imp = a.factorImpact!;
    const modeLabel = MODE_LABELS[imp.mode] ?? imp.mode;
    items.push({
      id: `factor-${a.pledge.id}`,
      title: `New ${modeLabel.toLowerCase()} factor affects ${a.pledge.ownerName}`,
      meta: `${imp.oldFactor} → ${imp.newFactor} kg/unit from ${imp.validFrom} (${imp.affectedLogs} prior logs kept)`,
      severity: 'info',
      value: `${imp.hypotheticalDeltaKg > 0 ? '+' : ''}${Math.round(imp.hypotheticalDeltaKg)} kg`,
      lens: 'Category',
      targetLens: 'category',
      focusPledgeId: a.pledge.id,
    });
  }

  // 4. Offset cap hit
  const capped = scoped.filter((m) => m.hitOffsetCap && !used.has(m.pledge.id));
  if (capped.length > 0 && items.length < 5) {
    const c = capped[0];
    used.add(c.pledge.id);
    items.push({
      id: `offset-${c.pledge.id}`,
      title: `${c.pledge.title} hit the 10% offset cap`,
      meta: `${Math.round(c.excessOffsetKg)} kg CO2e offset above cap shown, not counted`,
      severity: 'warn',
      value: '10% cap',
      lens: 'Reduction',
      targetLens: 'reduction',
      focusPledgeId: c.pledge.id,
    });
  }

  // 5. Close to achieved
  const close = scoped
    .filter((m) => m.isCloseToAchieved && !used.has(m.pledge.id))
    .sort((a, b) => a.daysLeft - b.daysLeft);
  if (close.length > 0 && items.length < 5) {
    const c = close[0];
    used.add(c.pledge.id);
    items.push({
      id: `close-${c.pledge.id}`,
      title: `${c.pledge.title} close to achieved`,
      meta: `${c.daysLeft}d left · projected ${Math.round(c.projectedAnnualKg)} / ${Math.round(c.pledgedBudgetKg)} kg`,
      severity: 'ok',
      value: `${c.daysLeft}d left`,
      lens: 'Pace',
      targetLens: 'pace',
      focusPledgeId: c.pledge.id,
    });
  }

  // Fallback if viewing a pledger with few alerts
  if (items.length < 3) {
    for (const m of scoped) {
      if (used.has(m.pledge.id)) continue;
      used.add(m.pledge.id);
      items.push({
        id: `watch-${m.pledge.id}`,
        title: `${m.pledge.title} (${m.pledge.team})`,
        meta: `Pace ${m.paceRatio.toFixed(2)}× · ${Math.round(m.effectiveActualKg)} kg logged`,
        severity: m.paceBand === 'ahead' ? 'ok' : m.paceBand === 'behind' ? 'bad' : 'info',
        value: `−${m.pledge.reductionPct}%`,
        lens: 'Pace',
        targetLens: 'pace',
        focusPledgeId: m.pledge.id,
      });
      if (items.length >= 3) break;
    }
  }

  return items.slice(0, 5);
}

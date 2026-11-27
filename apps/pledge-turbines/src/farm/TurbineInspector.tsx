import { X, Wind, BookOpen } from 'lucide-react';
import { Badge, FloatingPanel, IconButton, LinkButton, Meter } from '@x10/shared/ui';

import { CATEGORY_LABELS, MODE_LABELS } from '../domain/config';
import type { PledgeMetrics } from '../domain/rules';

export interface TurbineInspectorProps {
  metric: PledgeMetrics;
  onClose(): void;
}

export function TurbineInspector({ metric, onClose }: TurbineInspectorProps) {
  const { pledge } = metric;

  const paceTone =
    metric.paceBand === 'ahead' || metric.paceBand === 'achieved'
      ? 'ok'
      : metric.paceBand === 'on_pace'
        ? 'info'
        : metric.paceBand === 'behind'
          ? 'bad'
          : 'neutral';

  const paceLabel =
    metric.paceBand === 'ahead'
      ? 'Ahead of pace'
      : metric.paceBand === 'achieved'
        ? 'Achieved'
        : metric.paceBand === 'on_pace'
          ? 'On pace'
          : metric.paceBand === 'behind'
            ? 'Behind pace'
            : 'Lapsed';

  return (
    <FloatingPanel
      title={`${pledge.team} · ${CATEGORY_LABELS[pledge.category]}`}
      actions={<IconButton label="Close turbine inspector" icon={<X size={15} />} onClick={onClose} size="sm" />}
      className="w-[min(340px,calc(100vw-2rem))]"
    >
      <div className="space-y-3" data-testid="turbine-inspector">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-fg leading-snug">{pledge.title}</h3>
            <p className="text-xs text-muted">{pledge.ownerName}</p>
          </div>
          <Badge tone={paceTone}>{paceLabel}</Badge>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface-sunken px-2.5 py-2 text-xs">
          <div>
            <div className="text-faint">Pace</div>
            <div className="font-mono font-semibold text-fg num">{metric.paceRatio.toFixed(2)}×</div>
          </div>
          <div>
            <div className="text-faint">Baseline</div>
            <div className="font-mono font-semibold text-fg num">{Math.round(pledge.baselineAnnualKg)} kg</div>
          </div>
          <div>
            <div className="text-faint">Target cut</div>
            <div className="font-mono font-semibold text-fg num">−{pledge.reductionPct}%</div>
          </div>
        </div>

        <Meter
          label={`Actual vs budget (${Math.round(metric.effectiveActualKg)} / ${Math.round(metric.pledgedBudgetKg)} kg)`}
          value={Math.min(metric.effectiveActualKg, metric.pledgedBudgetKg)}
          max={Math.max(1, metric.pledgedBudgetKg)}
          tone={paceTone}
          size="sm"
        />

        <div className="space-y-1 text-xs text-muted">
          <div className="flex justify-between gap-2">
            <span>Allowed to date</span>
            <span className="font-mono text-fg num">{Math.round(metric.allowedToDateKg)} kg</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Year-end projection</span>
            <span className="font-mono text-fg num">
              {Math.round(metric.projectedAnnualKg)} kg{' '}
              {!metric.projectionReliable && (
                <span className="text-warn-text font-sans font-medium">(unreliable)</span>
              )}
            </span>
          </div>
          {metric.rawOffsetKg > 0 && (
            <div className="flex justify-between gap-2">
              <span>Offsets counted (10% cap)</span>
              <span className="font-mono text-fg num">
                {Math.round(metric.countedOffsetKg)} / {Math.round(metric.rawOffsetKg)} kg
              </span>
            </div>
          )}
        </div>

        {metric.isQuiet && (
          <div className="rounded-md border border-warn-line bg-warn-soft px-2.5 py-1.5 text-xs text-warn-text">
            Quiet for {metric.daysSinceLastLog ?? 14} days — projection marked unreliable until new activity is logged.
          </div>
        )}

        {metric.hitOffsetCap && (
          <div className="rounded-md border border-warn-line bg-warn-soft px-2.5 py-1.5 text-xs text-warn-text">
            {Math.round(metric.excessOffsetKg)} kg CO2e of logged offsets exceed the 10% baseline cap and are not counted.
          </div>
        )}

        {metric.factorImpact && (
          <div className="rounded-md border border-info-line bg-info-soft px-2.5 py-1.5 text-xs text-info-text">
            New {MODE_LABELS[metric.factorImpact.mode] ?? metric.factorImpact.mode} factor ({metric.factorImpact.newFactor} kg/unit from {metric.factorImpact.validFrom}). Prior {metric.factorImpact.affectedLogs} logs stay at {metric.factorImpact.oldFactor}.
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <LinkButton to={`/anemometer?pledge=${pledge.id}`} size="sm" variant="primary" icon={<Wind size={14} />}>
            Log activity
          </LinkButton>
          <LinkButton to="/factors" size="sm" variant="secondary" icon={<BookOpen size={14} />}>
            Factor book
          </LinkButton>
        </div>
      </div>
    </FloatingPanel>
  );
}

import { useMemo, useState } from 'react';
import {
  Badge,
  FilterSelect,
  SearchInput,
  Table,
  TableWrap,
  Td,
  Th,
  Toolbar,
  Tr,
} from '@x10/shared/ui';

import { CATEGORY_LABELS, TEAMS } from '../domain/config';
import type { PledgeMetrics } from '../domain/rules';
import { PLEDGE_CATEGORIES } from '../model';

export interface FarmListProps {
  metrics: PledgeMetrics[];
  focusPledgeId: string | null;
  onSelect(pledgeId: string): void;
}

export function FarmList({ metrics, focusPledgeId, onSelect }: FarmListProps) {
  const [query, setQuery] = useState('');
  const [team, setTeam] = useState('all');
  const [category, setCategory] = useState('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return metrics.filter((m) => {
      if (team !== 'all' && m.pledge.team !== team) return false;
      if (category !== 'all' && m.pledge.category !== category) return false;
      if (!q) return true;
      return (
        m.pledge.title.toLowerCase().includes(q) ||
        m.pledge.ownerName.toLowerCase().includes(q) ||
        m.pledge.team.toLowerCase().includes(q)
      );
    });
  }, [metrics, query, team, category]);

  return (
    <div className="space-y-3" data-testid="farm-list-table">
      <Toolbar>
        <SearchInput
          value={query}
          onChange={setQuery}
          label="Search pledges"
          placeholder="Filter by pledge, person, or team…"
        />
        <FilterSelect
          label="Team"
          value={team}
          onChange={setTeam}
          options={[{ value: 'all', label: 'All teams' }, ...TEAMS.map((t) => ({ value: t, label: t }))]}
        />
        <FilterSelect
          label="Category"
          value={category}
          onChange={setCategory}
          options={[
            { value: 'all', label: 'All categories' },
            ...PLEDGE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
          ]}
        />
      </Toolbar>

      <TableWrap label="Sustainability pledges table">
        <Table stickyHeader>
          <thead>
            <tr>
              <Th>Pledge</Th>
              <Th>Team</Th>
              <Th>Category</Th>
              <Th numeric>Baseline (kg)</Th>
              <Th numeric>Cut</Th>
              <Th numeric>Actual (kg)</Th>
              <Th numeric>Pace</Th>
              <Th numeric>Projection (kg)</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((m) => {
              const tone =
                m.paceBand === 'ahead' || m.paceBand === 'achieved'
                  ? 'ok'
                  : m.paceBand === 'on_pace'
                    ? 'info'
                    : m.paceBand === 'behind'
                      ? 'bad'
                      : 'neutral';
              return (
                <Tr
                  key={m.pledge.id}
                  selected={focusPledgeId === m.pledge.id}
                  onClick={() => onSelect(m.pledge.id)}
                  data-testid={`pledge-row-${m.pledge.id}`}
                  data-pace={m.paceRatio.toFixed(2)}
                >
                  <Td>
                    <div className="font-medium text-fg">{m.pledge.title}</div>
                    <div className="text-xs text-muted">{m.pledge.ownerName}</div>
                  </Td>
                  <Td>{m.pledge.team}</Td>
                  <Td>{CATEGORY_LABELS[m.pledge.category]}</Td>
                  <Td numeric>{Math.round(m.pledge.baselineAnnualKg).toLocaleString()}</Td>
                  <Td numeric>−{m.pledge.reductionPct}%</Td>
                  <Td numeric>
                    {Math.round(m.effectiveActualKg).toLocaleString()}
                    {m.hitOffsetCap && (
                      <span className="ml-1 text-xs text-warn-text font-sans" title="Excess offsets above 10% cap not counted">
                        (+{Math.round(m.excessOffsetKg)} capped)
                      </span>
                    )}
                  </Td>
                  <Td numeric>{m.paceRatio.toFixed(2)}×</Td>
                  <Td numeric>
                    {Math.round(m.projectedAnnualKg).toLocaleString()}
                    {!m.projectionReliable && (
                      <span className="ml-1 text-xs text-warn-text font-sans">Unreliable</span>
                    )}
                  </Td>
                  <Td>
                    <Badge tone={m.isQuiet ? 'warn' : tone}>
                      {m.isQuiet ? 'Quiet' : m.paceBand.replace('_', ' ')}
                    </Badge>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>
    </div>
  );
}

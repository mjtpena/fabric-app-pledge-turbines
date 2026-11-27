import { useCallback, useMemo } from 'react';
import { Printer } from 'lucide-react';
import { AppShell, useApp } from '@x10/shared/runtime';
import { useAsync } from '@x10/shared/lib';
import { SimpleBarChart } from '@x10/shared/charts';
import {
  Badge,
  Button,
  DataState,
  PageHeader,
  Section,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Tr,
} from '@x10/shared/ui';

import type { Schema } from '../model';
import { loadFarmSnapshot } from '../domain/turbines';

export function YieldReportPage() {
  const { store } = useApp<Schema>();
  const loader = useCallback(() => loadFarmSnapshot(store), [store]);
  const state = useAsync(loader, [loader]);

  const totals = useMemo(() => {
    if (!state.data) return null;
    const m = state.data.metrics;
    const baseline = m.reduce((s, x) => s + x.pledge.baselineAnnualKg, 0);
    const budget = m.reduce((s, x) => s + x.pledgedBudgetKg, 0);
    const actual = m.reduce((s, x) => s + x.effectiveActualKg, 0);
    const projected = m.reduce((s, x) => s + x.projectedAnnualKg, 0);
    const excessOffsets = m.reduce((s, x) => s + x.excessOffsetKg, 0);
    const quiet = m.filter((x) => x.isQuiet).length;
    return { baseline, budget, actual, projected, excessOffsets, quiet };
  }, [state.data]);

  const chartData = useMemo(
    () =>
      (state.data?.teams ?? []).map((t) => ({
        team: t.team,
        Budget: Math.round(t.pledgedBudgetKg),
        Projected: Math.round(t.projectedAnnualKg),
      })),
    [state.data],
  );

  const offsetCapped = useMemo(
    () => (state.data ? state.data.metrics.filter((m) => m.hitOffsetCap) : []),
    [state.data],
  );

  return (
    <AppShell>
      <div className="space-y-6 py-6">
        <PageHeader
          title="Yield report"
          subtitle="Team sustainability totals, carpool deduplication ledger, and offset cap audit."
          actions={
            <Button
              variant="secondary"
              icon={<Printer size={15} />}
              className="x-noprint"
              onClick={() => window.print()}
            >
              Print report
            </Button>
          }
        />

        <DataState state={state}>
          {(data) =>
            totals ? (
              <div className="space-y-6">
                <StatStrip columns={4}>
                  <Stat
                    label="Annual baseline"
                    value={`${Math.round(totals.baseline).toLocaleString()} kg`}
                    hint={`${data.metrics.length} pledges`}
                  />
                  <Stat
                    label="Pledged budget"
                    value={`${Math.round(totals.budget).toLocaleString()} kg`}
                    tone="brand"
                  />
                  <Stat
                    label="Projected year-end"
                    value={`${Math.round(totals.projected).toLocaleString()} kg`}
                    tone={totals.projected <= totals.budget ? 'ok' : 'warn'}
                    hint={totals.quiet > 0 ? `${totals.quiet} quiet (unreliable)` : 'All reporting'}
                  />
                  <Stat
                    label="Excess offsets (uncounted)"
                    value={`${Math.round(totals.excessOffsets).toLocaleString()} kg`}
                    tone={totals.excessOffsets > 0 ? 'warn' : 'neutral'}
                    hint="Above 10% cap"
                  />
                </StatStrip>

                <SimpleBarChart
                  title="Team pledged budget vs projected year-end (kg CO2e)"
                  summary="Bar chart comparing each team's annual pledged emissions budget with its rolling 28-day year-end projection."
                  data={chartData}
                  xKey="team"
                  series={[
                    { key: 'Budget', label: 'Pledged budget (kg)' },
                    { key: 'Projected', label: 'Projected year-end (kg)' },
                  ]}
                  height={240}
                />

                <Section title="Team totals">
                  <TableWrap label="Team sustainability totals">
                    <Table>
                      <thead>
                        <tr>
                          <Th>Team</Th>
                          <Th numeric>Pledges</Th>
                          <Th numeric>Baseline (kg)</Th>
                          <Th numeric>Budget (kg)</Th>
                          <Th numeric>Actual (kg)</Th>
                          <Th numeric>Projected (kg)</Th>
                          <Th numeric>Mean pace</Th>
                          <Th>Quiet</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.teams.map((t) => (
                          <Tr key={t.team}>
                            <Td className="font-medium text-fg">{t.team}</Td>
                            <Td numeric>{t.pledgeCount}</Td>
                            <Td numeric>{Math.round(t.baselineAnnualKg).toLocaleString()}</Td>
                            <Td numeric>{Math.round(t.pledgedBudgetKg).toLocaleString()}</Td>
                            <Td numeric>{Math.round(t.effectiveActualKg).toLocaleString()}</Td>
                            <Td numeric>{Math.round(t.projectedAnnualKg).toLocaleString()}</Td>
                            <Td numeric>{t.meanPaceRatio.toFixed(2)}×</Td>
                            <Td>
                              {t.quietCount > 0 ? (
                                <Badge tone="warn">{t.quietCount} quiet</Badge>
                              ) : (
                                <Badge tone="ok">All active</Badge>
                              )}
                            </Td>
                          </Tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                </Section>

                <Section title={`Carpool deduplication ledger (${data.carpools.length} shared trips)`}>
                  <TableWrap label="Shared carpool trips">
                    <Table density="compact">
                      <thead>
                        <tr>
                          <Th>Trip key</Th>
                          <Th>Date</Th>
                          <Th numeric>Distance</Th>
                          <Th numeric>Claims / Occupants</Th>
                          <Th numeric>Single car (kg)</Th>
                          <Th numeric>Combined allocated (kg)</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.carpools.map((c) => (
                          <Tr key={c.tripKey}>
                            <Td className="font-mono text-xs">{c.tripKey}</Td>
                            <Td className="font-mono text-xs">{c.on}</Td>
                            <Td numeric>{c.quantity} km</Td>
                            <Td numeric>
                              {c.claimCount} / {c.occupants}
                            </Td>
                            <Td numeric>{c.singleCarTripKg.toFixed(2)}</Td>
                            <Td numeric>{c.totalAllocatedKg.toFixed(2)}</Td>
                          </Tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                </Section>

                {offsetCapped.length > 0 && (
                  <Section title="Offset cap audit (10% of baseline)">
                    <TableWrap label="Pledges hitting the offset cap">
                      <Table density="compact">
                        <thead>
                          <tr>
                            <Th>Pledge</Th>
                            <Th numeric>10% cap (kg)</Th>
                            <Th numeric>Logged offsets (kg)</Th>
                            <Th numeric>Counted (kg)</Th>
                            <Th numeric>Uncounted excess (kg)</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {offsetCapped.map((m) => (
                            <Tr key={m.pledge.id}>
                              <Td>
                                <span className="font-medium text-fg">{m.pledge.title}</span>
                                <span className="ml-2 text-xs text-muted">{m.pledge.ownerName}</span>
                              </Td>
                              <Td numeric>{Math.round(m.offsetCapKg)}</Td>
                              <Td numeric>{Math.round(m.rawOffsetKg)}</Td>
                              <Td numeric>{Math.round(m.countedOffsetKg)}</Td>
                              <Td numeric className="text-warn-text font-semibold">
                                {Math.round(m.excessOffsetKg)}
                              </Td>
                            </Tr>
                          ))}
                        </tbody>
                      </Table>
                    </TableWrap>
                  </Section>
                )}
              </div>
            ) : null
          }
        </DataState>
      </div>
    </AppShell>
  );
}

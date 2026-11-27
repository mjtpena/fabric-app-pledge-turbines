import { useCallback, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Plus } from 'lucide-react';
import { AppShell, useApp } from '@x10/shared/runtime';
import { addDays, useAsync } from '@x10/shared/lib';
import {
  Badge,
  Button,
  Card,
  DataState,
  EmptyState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { CATEGORY_LABELS, TEAMS } from '../domain/config';
import { toIsoDay } from '../domain/rules';
import { createPledge, loadFarmSnapshot, updatePledgeStatus } from '../domain/turbines';
import { PLEDGE_CATEGORIES, type PledgeCategory, type Schema } from '../model';

/** Estimate annual baseline kg CO2e from weekly/annual activity inputs. */
function estimateBaselineKg(category: PledgeCategory, input: number): number {
  switch (category) {
    case 'commute':
      // km/week * 48 weeks * 0.171 kg/km
      return Math.round(input * 48 * 0.171);
    case 'travel':
      // short-haul flight km/year * 0.255 kg/km
      return Math.round(input * 0.255);
    case 'home_energy':
      // kWh/month * 12 * 0.233 kg/kWh
      return Math.round(input * 12 * 0.233);
    case 'cloud':
      // kWh/month * 12 * 0.185 kg/kWh
      return Math.round(input * 12 * 0.185);
    case 'meals':
      // high-impact meals/week * 50 * 6.2 kg/meal
      return Math.round(input * 50 * 6.2);
  }
}

const CALC_PROMPTS: Record<PledgeCategory, { label: string; unit: string; defaultVal: number }> = {
  commute: { label: 'Current solo car commute', unit: 'km / week', defaultVal: 220 },
  travel: { label: 'Current annual flights', unit: 'km / year', defaultVal: 9500 },
  home_energy: { label: 'Current home electricity', unit: 'kWh / month', defaultVal: 650 },
  cloud: { label: 'Current team cloud compute', unit: 'kWh / month', defaultVal: 900 },
  meals: { label: 'Current high-impact meals', unit: 'meals / week', defaultVal: 5 },
};

export function HubPage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadFarmSnapshot(store), [store]);
  const state = useAsync(loader, [loader]);

  const [title, setTitle] = useState('');
  const [team, setTeam] = useState<string>(TEAMS[0]);
  const [category, setCategory] = useState<PledgeCategory>('commute');
  const [calcInput, setCalcInput] = useState<string>(String(CALC_PROMPTS.commute.defaultVal));
  const [baselineOverride, setBaselineOverride] = useState<string>('');
  const [reductionPct, setReductionPct] = useState<string>('30');
  const [startsOn, setStartsOn] = useState(() => toIsoDay(new Date()));
  const [endsOn, setEndsOn] = useState(() => toIsoDay(addDays(new Date(), 365)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const computedBaseline = useMemo(
    () => estimateBaselineKg(category, Math.max(0, Number(calcInput) || 0)),
    [category, calcInput],
  );
  const effectiveBaseline = baselineOverride.trim() ? Number(baselineOverride) : computedBaseline;
  const targetPct = Math.max(5, Math.min(90, Math.round(Number(reductionPct) || 30)));
  const annualBudgetKg = Math.round(effectiveBaseline * (1 - targetPct / 100));
  const annualSavingsKg = Math.max(0, Math.round(effectiveBaseline - annualBudgetKg));

  const myPledges = useMemo(
    () => (state.data ? state.data.metrics.filter((m) => m.pledge.ownerSub === me.sub) : []),
    [state.data, me.sub],
  );

  const handleCategoryChange = (next: PledgeCategory) => {
    setCategory(next);
    setCalcInput(String(CALC_PROMPTS[next].defaultVal));
    setBaselineOverride('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await createPledge(store, me, {
        title,
        team,
        category,
        baselineAnnualKg: effectiveBaseline,
        reductionPct: targetPct,
        startsOn,
        endsOn,
      });
      setTitle('');
      setBaselineOverride('');
      await state.reload();
      setToast('Pledge erected on the wind farm.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save pledge.');
    } finally {
      setBusy(false);
    }
  };

  const prompt = CALC_PROMPTS[category];

  return (
    <AppShell>
      <div className="space-y-6 py-6">
        <PageHeader
          title="Hub"
          subtitle="Sign a personal sustainability pledge with a transparent annual baseline."
        />

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <Card>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <Calculator size={16} className="text-accent-11" />
                  <span>New pledge &amp; baseline calculator</span>
                </div>

                {error && <InlineError error={error} />}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Pledge title" htmlFor="pledge-title" required>
                    <Input
                      id="pledge-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Rail three days a week"
                      required
                    />
                  </Field>
                  <Field label="Team" htmlFor="pledge-team" required>
                    <Select id="pledge-team" value={team} onChange={(e) => setTeam(e.target.value)}>
                      {TEAMS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Category" htmlFor="pledge-category" required>
                    <Select
                      id="pledge-category"
                      value={category}
                      onChange={(e) => handleCategoryChange(e.target.value as PledgeCategory)}
                    >
                      {PLEDGE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={`${prompt.label} (${prompt.unit})`} htmlFor="pledge-calc">
                    <Input
                      id="pledge-calc"
                      type="number"
                      min={0}
                      step="any"
                      value={calcInput}
                      onChange={(e) => {
                        setCalcInput(e.target.value);
                        setBaselineOverride('');
                      }}
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Annual baseline (kg CO2e)"
                    htmlFor="pledge-baseline"
                    hint={`Calculated: ${computedBaseline.toLocaleString()} kg/yr`}
                  >
                    <Input
                      id="pledge-baseline"
                      type="number"
                      min={50}
                      max={50000}
                      value={baselineOverride || String(computedBaseline)}
                      onChange={(e) => setBaselineOverride(e.target.value)}
                    />
                  </Field>
                  <Field label="Pledged reduction (%)" htmlFor="pledge-reduction" hint="5–90%">
                    <Input
                      id="pledge-reduction"
                      type="number"
                      min={5}
                      max={90}
                      value={reductionPct}
                      onChange={(e) => setReductionPct(e.target.value)}
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Starts on" htmlFor="pledge-start">
                    <Input
                      id="pledge-start"
                      type="date"
                      value={startsOn}
                      onChange={(e) => setStartsOn(e.target.value)}
                    />
                  </Field>
                  <Field label="Ends on" htmlFor="pledge-end">
                    <Input
                      id="pledge-end"
                      type="date"
                      value={endsOn}
                      onChange={(e) => setEndsOn(e.target.value)}
                    />
                  </Field>
                </div>

                <StatStrip bare columns={3}>
                  <Stat label="Annual baseline" value={`${effectiveBaseline.toLocaleString()} kg`} />
                  <Stat label="Pledged budget" value={`${annualBudgetKg.toLocaleString()} kg`} tone="brand" />
                  <Stat label="Target saving" value={`−${annualSavingsKg.toLocaleString()} kg`} tone="ok" />
                </StatStrip>

                <div className="flex justify-end pt-1">
                  <Button type="submit" variant="primary" busy={busy} icon={<Plus size={15} />}>
                    Sign pledge
                  </Button>
                </div>
              </form>
            </Card>
          </div>

          <div className="min-w-0 lg:col-span-5 space-y-4">
            <Section title={`Your pledges (${myPledges.length})`}>
              <DataState
                state={state}
                isEmpty={() => myPledges.length === 0}
                empty={
                  <EmptyState title="No pledges signed yet" icon={<CheckCircle2 size={20} />}>
                    Use the baseline calculator to sign your first sustainability pledge.
                  </EmptyState>
                }
              >
                {() => (
                  <TableWrap label="Your pledges">
                    <Table density="compact">
                      <thead>
                        <tr>
                          <Th>Pledge</Th>
                          <Th numeric>Budget</Th>
                          <Th numeric>Pace</Th>
                          <Th>Status</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {myPledges.map((m) => (
                          <Tr key={m.pledge.id}>
                            <Td>
                              <div className="font-medium text-fg">{m.pledge.title}</div>
                              <div className="text-xs text-muted">{m.pledge.team}</div>
                            </Td>
                            <Td numeric>{Math.round(m.pledgedBudgetKg)} kg</Td>
                            <Td numeric>{m.paceRatio.toFixed(2)}×</Td>
                            <Td>
                              <div className="flex items-center gap-2">
                                <Badge tone={m.pledge.status === 'active' ? 'ok' : 'neutral'}>
                                  {m.pledge.status}
                                </Badge>
                                {m.pledge.status === 'active' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={async () => {
                                      await updatePledgeStatus(store, me, m.pledge, 'withdrawn');
                                      await state.reload();
                                      setToast('Pledge withdrawn.');
                                    }}
                                  >
                                    Withdraw
                                  </Button>
                                )}
                              </div>
                            </Td>
                          </Tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                )}
              </DataState>
            </Section>
          </div>
        </div>
      </div>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </AppShell>
  );
}

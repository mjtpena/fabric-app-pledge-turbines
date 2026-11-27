import { useCallback, useMemo, useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { AppShell, useApp } from '@x10/shared/runtime';
import { useAsync } from '@x10/shared/lib';
import {
  Badge,
  Button,
  Card,
  DataState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { CATEGORY_LABELS, MODE_LABELS } from '../domain/config';
import { toIsoDay } from '../domain/rules';
import { addEmissionFactor, loadFarmSnapshot } from '../domain/turbines';
import { PLEDGE_CATEGORIES, type PledgeCategory, type Schema } from '../model';

export function FactorBookPage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadFarmSnapshot(store), [store]);
  const state = useAsync(loader, [loader]);

  const [mode, setMode] = useState('car_petrol_km');
  const [category, setCategory] = useState<PledgeCategory>('commute');
  const [unit, setUnit] = useState('km');
  const [kgPerUnit, setKgPerUnit] = useState('0.165');
  const [source, setSource] = useState('DEFRA Transport Factors Update');
  const [validFrom, setValidFrom] = useState(() => toIsoDay(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const affectedPledges = useMemo(
    () => (state.data ? state.data.metrics.filter((m) => m.factorImpact !== null) : []),
    [state.data],
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await addEmissionFactor(store, me, {
        mode,
        category,
        unit,
        kgCo2ePerUnit: Number(kgPerUnit),
        source,
        validFrom,
      });
      await state.reload();
      setToast(`Published factor version for ${mode} effective ${validFrom}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish factor.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6 py-6">
        <PageHeader
          title="Factor book"
          subtitle="Versioned emission factors. Historical logs stay priced at the factor valid on their date."
        />

        <DataState state={state}>
          {(data) => (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-8 space-y-6">
                <Section title={`Published versions (${data.factors.length})`}>
                  <TableWrap label="Versioned emission factors">
                    <Table stickyHeader>
                      <thead>
                        <tr>
                          <Th>Mode</Th>
                          <Th>Category</Th>
                          <Th numeric>kg CO2e / unit</Th>
                          <Th>Valid from</Th>
                          <Th>Source</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.factors.map((f, idx, arr) => {
                          const isLatest = !arr.some(
                            (other, oIdx) =>
                              oIdx !== idx &&
                              other.mode === f.mode &&
                              toIsoDay(other.validFrom) > toIsoDay(f.validFrom),
                          );
                          return (
                            <Tr key={f.id}>
                              <Td>
                                <div className="font-medium text-fg">{MODE_LABELS[f.mode] ?? f.mode}</div>
                                <div className="font-mono text-xs text-muted">{f.mode}</div>
                              </Td>
                              <Td>{CATEGORY_LABELS[f.category]}</Td>
                              <Td numeric>
                                {f.kgCo2ePerUnit.toFixed(3)} / {f.unit}
                              </Td>
                              <Td>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-xs">{toIsoDay(f.validFrom)}</span>
                                  <Badge tone={isLatest ? 'ok' : 'neutral'} size="sm">
                                    {isLatest ? 'Current' : 'Prior'}
                                  </Badge>
                                </div>
                              </Td>
                              <Td className="text-xs text-muted">{f.source}</Td>
                            </Tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  </TableWrap>
                </Section>

                {affectedPledges.length > 0 && (
                  <Section title={`Pledges spanning a factor update (${affectedPledges.length})`}>
                    <TableWrap label="Pledges affected by newer emission factors">
                      <Table density="compact">
                        <thead>
                          <tr>
                            <Th>Pledge</Th>
                            <Th>Mode</Th>
                            <Th numeric>Old → New</Th>
                            <Th numeric>Prior logs</Th>
                            <Th numeric>Hypothetical Δ</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {affectedPledges.map((m) => (
                            <Tr key={m.pledge.id}>
                              <Td>
                                <span className="font-medium text-fg">{m.pledge.title}</span>
                                <span className="ml-2 text-xs text-muted">{m.pledge.ownerName}</span>
                              </Td>
                              <Td className="font-mono text-xs">{m.factorImpact!.mode}</Td>
                              <Td numeric>
                                {m.factorImpact!.oldFactor} → {m.factorImpact!.newFactor}
                              </Td>
                              <Td numeric>{m.factorImpact!.affectedLogs}</Td>
                              <Td numeric>
                                {m.factorImpact!.hypotheticalDeltaKg > 0 ? '+' : ''}
                                {m.factorImpact!.hypotheticalDeltaKg.toFixed(1)} kg
                              </Td>
                            </Tr>
                          ))}
                        </tbody>
                      </Table>
                    </TableWrap>
                  </Section>
                )}
              </div>

              <div className="min-w-0 lg:col-span-4">
                {me.isAdmin ? (
                  <Card>
                    <form onSubmit={handleAdd} className="space-y-3.5">
                      <div className="text-sm font-semibold text-fg">Publish factor version</div>
                      {error && <InlineError error={error} />}
                      <Field label="Mode key" htmlFor="fb-mode" required>
                        <Input id="fb-mode" value={mode} onChange={(e) => setMode(e.target.value)} />
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Category" htmlFor="fb-cat">
                          <Select
                            id="fb-cat"
                            value={category}
                            onChange={(e) => setCategory(e.target.value as PledgeCategory)}
                          >
                            {PLEDGE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {CATEGORY_LABELS[c]}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Unit" htmlFor="fb-unit" required>
                          <Input id="fb-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
                        </Field>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="kg CO2e / unit" htmlFor="fb-kg" required>
                          <Input
                            id="fb-kg"
                            type="number"
                            step="0.001"
                            min={0}
                            value={kgPerUnit}
                            onChange={(e) => setKgPerUnit(e.target.value)}
                          />
                        </Field>
                        <Field label="Valid from" htmlFor="fb-from" required>
                          <Input
                            id="fb-from"
                            type="date"
                            value={validFrom}
                            onChange={(e) => setValidFrom(e.target.value)}
                          />
                        </Field>
                      </div>
                      <Field label="Source citation" htmlFor="fb-source" required>
                        <Input id="fb-source" value={source} onChange={(e) => setSource(e.target.value)} />
                      </Field>
                      <Button type="submit" variant="primary" busy={busy} icon={<Plus size={15} />} className="w-full">
                        Publish version
                      </Button>
                    </form>
                  </Card>
                ) : (
                  <Card>
                    <div className="flex items-start gap-2.5 text-sm text-muted">
                      <BookOpen size={16} className="mt-0.5 shrink-0 text-accent-11" />
                      <span>Only the Sustainability lead can publish new emission factor versions.</span>
                    </div>
                  </Card>
                )}
              </div>
            </div>
          )}
        </DataState>
      </div>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </AppShell>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, Wind } from 'lucide-react';
import { AppShell, useApp } from '@x10/shared/runtime';
import { useAsync } from '@x10/shared/lib';
import {
  Badge,
  Button,
  Callout,
  Card,
  DataState,
  EmptyState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  SegmentedControl,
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

import { DAILY_PLAUSIBILITY_LIMITS, MODE_LABELS, OFFSET_CAP } from '../domain/config';
import { factorAt, logEmissionsKg, toIsoDay } from '../domain/rules';
import { loadFarmSnapshot, logActivity } from '../domain/turbines';
import type { ActivityKind, Schema } from '../model';

const QUICK_PRESETS: { label: string; mode: string; quantity: number; occupants: number; kind: ActivityKind }[] = [
  { label: 'Solo commute · 28 km', mode: 'car_petrol_km', quantity: 28, occupants: 1, kind: 'activity' },
  { label: '2-person carpool · 38 km', mode: 'car_petrol_km', quantity: 38, occupants: 2, kind: 'activity' },
  { label: 'Regional rail · 40 km', mode: 'rail_km', quantity: 40, occupants: 1, kind: 'activity' },
  { label: 'Home energy · 18 kWh', mode: 'grid_electricity_kwh', quantity: 18, occupants: 1, kind: 'activity' },
  { label: 'Cloud batch · 65 kWh', mode: 'cloud_compute_kwh', quantity: 65, occupants: 1, kind: 'activity' },
  { label: 'Verified offset · 50 kg', mode: 'verified_offset_kg', quantity: 50, occupants: 1, kind: 'offset' },
];

export function AnemometerPage() {
  const { store, me } = useApp<Schema>();
  const [params] = useSearchParams();
  const loader = useCallback(() => loadFarmSnapshot(store), [store]);
  const state = useAsync(loader, [loader]);

  const myPledges = useMemo(
    () => (state.data ? state.data.metrics.filter((m) => m.pledge.ownerSub === me.sub && m.pledge.status === 'active') : []),
    [state.data, me.sub],
  );

  const [pledgeId, setPledgeId] = useState('');
  const [kind, setKind] = useState<ActivityKind>('activity');
  const [mode, setMode] = useState('car_petrol_km');
  const [on, setOn] = useState(() => toIsoDay(new Date()));
  const [quantity, setQuantity] = useState('32');
  const [occupants, setOccupants] = useState('1');
  const [tripKey, setTripKey] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const requested = params.get('pledge');
    if (requested && myPledges.some((m) => m.pledge.id === requested)) {
      setPledgeId(requested);
    } else if (!pledgeId && myPledges.length > 0) {
      setPledgeId(myPledges[0].pledge.id);
    }
  }, [params, myPledges, pledgeId]);

  const selectedMetric = myPledges.find((m) => m.pledge.id === pledgeId) ?? null;

  const uniqueModes = useMemo(() => {
    if (!state.data) return [];
    const seen = new Set<string>();
    const list: { mode: string; unit: string }[] = [];
    for (const f of state.data.factors) {
      if (seen.has(f.mode)) continue;
      seen.add(f.mode);
      list.push({ mode: f.mode, unit: f.unit });
    }
    return list;
  }, [state.data]);

  const activeFactor = useMemo(
    () => (state.data ? factorAt(state.data.factors, mode, on) : null),
    [state.data, mode, on],
  );

  const previewKg = useMemo(() => {
    const qty = Math.max(0, Number(quantity) || 0);
    const occ = Math.max(1, Math.min(6, Math.round(Number(occupants) || 1)));
    return activeFactor ? (qty * activeFactor.kgCo2ePerUnit) / occ : 0;
  }, [quantity, occupants, activeFactor]);

  const recentMyLogs = useMemo(
    () => (state.data ? state.data.logs.filter((l) => l.ownerSub === me.sub).slice(0, 14) : []),
    [state.data, me.sub],
  );

  const applyPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    setKind(preset.kind);
    setMode(preset.mode);
    setQuantity(String(preset.quantity));
    setOccupants(String(preset.occupants));
    if (preset.occupants > 1 && !tripKey) {
      setTripKey(`carpool-${on}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pledgeId) return;
    setError(null);
    setBusy(true);
    try {
      await logActivity(store, me, {
        pledgeId,
        on,
        mode,
        quantity: Number(quantity),
        occupants: Math.round(Number(occupants) || 1),
        tripKey: tripKey.trim() || null,
        kind,
        note: note.trim() || null,
      });
      setNote('');
      await state.reload();
      setToast(`Logged ${previewKg.toFixed(1)} kg CO2e (${kind}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log activity.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6 py-6">
        <PageHeader
          title="Anemometer"
          subtitle="Log activity or verified offsets in two taps with versioned emission factors."
        />

        <DataState
          state={state}
          isEmpty={() => myPledges.length === 0}
          empty={
            <EmptyState title="No active pledges to log against" icon={<Wind size={20} />}>
              Sign a pledge in the Hub first, or switch persona to an active pledger.
            </EmptyState>
          }
        >
          {(data) => (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-7 space-y-4">
                <Card>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-fg">Quick presets</span>
                      <SegmentedControl
                        label="Log kind"
                        size="sm"
                        value={kind}
                        onChange={(v) => {
                          setKind(v as ActivityKind);
                          if (v === 'offset') setMode('verified_offset_kg');
                        }}
                        options={[
                          { value: 'activity', label: 'Activity' },
                          { value: 'offset', label: 'Offset (10% cap)' },
                        ]}
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_PRESETS.map((p) => (
                        <Button
                          key={p.label}
                          type="button"
                          size="sm"
                          variant="subtle"
                          onClick={() => applyPreset(p)}
                        >
                          {p.label}
                        </Button>
                      ))}
                    </div>

                    {error && <InlineError error={error} />}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Pledge" htmlFor="log-pledge" required>
                        <Select id="log-pledge" value={pledgeId} onChange={(e) => setPledgeId(e.target.value)}>
                          {myPledges.map((m) => (
                            <option key={m.pledge.id} value={m.pledge.id}>
                              {m.pledge.title} ({m.pledge.team})
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Activity date" htmlFor="log-date" required>
                        <Input id="log-date" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
                      </Field>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <Field label="Mode" htmlFor="log-mode" required>
                        <Select id="log-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                          {uniqueModes.map((m) => (
                            <option key={m.mode} value={m.mode}>
                              {MODE_LABELS[m.mode] ?? m.mode} ({m.unit})
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field
                        label={`Quantity (${activeFactor?.unit ?? 'units'})`}
                        htmlFor="log-qty"
                        hint={
                          selectedMetric && kind === 'activity'
                            ? `Max ${DAILY_PLAUSIBILITY_LIMITS[selectedMetric.pledge.category].max}/day`
                            : undefined
                        }
                        required
                      >
                        <Input
                          id="log-qty"
                          type="number"
                          step="any"
                          min={0.1}
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                        />
                      </Field>
                      <Field label="Occupants (1–6)" htmlFor="log-occ">
                        <Input
                          id="log-occ"
                          type="number"
                          min={1}
                          max={6}
                          value={occupants}
                          onChange={(e) => setOccupants(e.target.value)}
                        />
                      </Field>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label="Carpool trip key (optional)"
                        htmlFor="log-tripkey"
                        hint="Shared key splits emissions by occupants"
                      >
                        <Input
                          id="log-tripkey"
                          value={tripKey}
                          onChange={(e) => setTripKey(e.target.value)}
                          placeholder="e.g. carpool-north-13"
                        />
                      </Field>
                      <Field label="Note (optional)" htmlFor="log-note">
                        <Input
                          id="log-note"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Short context"
                        />
                      </Field>
                    </div>

                    {kind === 'offset' && selectedMetric && (
                      <Callout tone="warn" title="Offsets are capped at 10% of annual baseline">
                        Cap for this pledge is {Math.round(selectedMetric.pledge.baselineAnnualKg * OFFSET_CAP)} kg CO2e
                        ({Math.round(selectedMetric.countedOffsetKg)} kg already counted). Excess offsets are shown but do not count.
                      </Callout>
                    )}

                    <StatStrip bare columns={3}>
                      <Stat
                        label="Factor on date"
                        value={activeFactor ? `${activeFactor.kgCo2ePerUnit} kg/${activeFactor.unit}` : 'Missing'}
                        hint={activeFactor ? `Valid from ${toIsoDay(activeFactor.validFrom)}` : undefined}
                      />
                      <Stat
                        label="Share"
                        value={`1 / ${Math.max(1, Math.round(Number(occupants) || 1))}`}
                        icon={<Users size={14} />}
                      />
                      <Stat
                        label={kind === 'offset' ? 'Offset entry' : 'Allocated CO2e'}
                        value={`${previewKg.toFixed(2)} kg`}
                        tone={kind === 'offset' ? 'warn' : 'brand'}
                      />
                    </StatStrip>

                    <div className="flex justify-end">
                      <Button type="submit" variant="primary" busy={busy} icon={<Wind size={15} />}>
                        Record reading
                      </Button>
                    </div>
                  </form>
                </Card>
              </div>

              <div className="min-w-0 lg:col-span-5">
                <Section title={`Your recent readings (${recentMyLogs.length})`}>
                  <TableWrap label="Recent activity logs">
                    <Table density="compact">
                      <thead>
                        <tr>
                          <Th>Date</Th>
                          <Th>Mode</Th>
                          <Th numeric>Qty</Th>
                          <Th numeric>kg CO2e</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentMyLogs.map((l) => (
                          <Tr key={l.id}>
                            <Td className="font-mono text-xs">{toIsoDay(l.on)}</Td>
                            <Td>
                              <div className="text-xs font-medium text-fg">{MODE_LABELS[l.mode] ?? l.mode}</div>
                              {l.tripKey && (
                                <Badge tone="info" size="sm">
                                  {l.tripKey} (÷{l.occupants})
                                </Badge>
                              )}
                              {l.kind === 'offset' && (
                                <Badge tone="warn" size="sm">
                                  Offset
                                </Badge>
                              )}
                            </Td>
                            <Td numeric>{l.quantity}</Td>
                            <Td numeric>{logEmissionsKg(l, data.factors).toFixed(1)}</Td>
                          </Tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                </Section>
              </div>
            </div>
          )}
        </DataState>
      </div>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </AppShell>
  );
}

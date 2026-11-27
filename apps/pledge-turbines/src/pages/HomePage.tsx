import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react';
import { AppShell, useApp } from '@x10/shared/runtime';
import { useAsync, usePolling } from '@x10/shared/lib';
import {
  Dialog,
  IconButton,
  Kbd,
  Legend,
  LensBar,
  StageMessage,
  StagePage,
  TodayPanel,
  ViewAsSwitch,
  ViewToggle,
  supportsWebGL,
  useHotkeys,
  useIsDesktop,
  useReducedMotion,
  useThemeColors,
  type LegendItem,
  type LensOption,
} from '@x10/shared/ui';

import type { Schema } from '../model';
import { loadFarmSnapshot } from '../domain/turbines';
import { buildTodayItems, type FarmLens, type FarmRole, type FarmTodayItem } from '../domain/today';
import { FarmList } from '../farm/FarmList';
import { buildFarmPalette } from '../farm/theme';
import { TurbineInspector } from '../farm/TurbineInspector';
import type { WindFarmApi } from '../farm/WindFarmCanvas';
import { WindFarmSvg } from '../farm/WindFarmSvg';

const WindFarmCanvas = lazy(() => import('../farm/WindFarmCanvas'));

const LENSES: LensOption<FarmLens>[] = [
  { value: 'pace', label: 'Pace', description: 'Rotor speed and nacelle beacons by glide-path pace ratio' },
  { value: 'category', label: 'Category', description: 'Commute, travel, home energy, cloud, and meals' },
  { value: 'team', label: 'Team', description: 'Four team turbine rows across the ridge' },
  { value: 'baseline', label: 'Baseline', description: 'Tower height scaled by annual baseline kg CO2e' },
  { value: 'reduction', label: 'Reduction', description: 'Pledged annual reduction target (%)' },
];

const ROLES: { value: FarmRole; label: string }[] = [
  { value: 'lead', label: 'Lead' },
  { value: 'pledger', label: 'Pledger' },
];

export function HomePage() {
  const { store, me } = useApp<Schema>();
  const colors = useThemeColors();
  const palette = useMemo(() => buildFarmPalette(colors), [colors]);
  const reduced = useReducedMotion();
  const isDesktop = useIsDesktop();

  const [view, setView] = useState<'stage' | 'list'>('stage');
  const [lens, setLens] = useState<FarmLens>('pace');
  const [role, setRole] = useState<FarmRole>(me.isAdmin ? 'lead' : 'pledger');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [sideOpen, setSideOpen] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const apiRef = useRef<WindFarmApi | null>(null);

  useEffect(() => {
    setRole(me.isAdmin ? 'lead' : 'pledger');
  }, [me.isAdmin]);

  const loader = useCallback(() => loadFarmSnapshot(store), [store]);
  const state = useAsync(loader, [loader]);
  usePolling(state.reload, 5000);

  const snapshot = state.data ?? null;

  const effectiveRole: FarmRole = me.isAdmin ? role : 'pledger';
  const effectiveViewerSub = effectiveRole === 'pledger' && me.isAdmin ? 'demo-sam' : me.sub;

  const today = useMemo(
    () => (snapshot ? buildTodayItems(snapshot, effectiveRole, effectiveViewerSub) : []),
    [snapshot, effectiveRole, effectiveViewerSub],
  );

  const focusedMetric = useMemo(
    () => (snapshot && focusId ? snapshot.metrics.find((m) => m.pledge.id === focusId) ?? null : null),
    [snapshot, focusId],
  );

  const use3D = supportsWebGL() && !webglFailed;

  const clearFocus = useCallback(() => {
    setFocusId(null);
    apiRef.current?.resetView();
  }, []);

  useHotkeys({
    escape: () => {
      if (shortcutsOpen) setShortcutsOpen(false);
      else clearFocus();
    },
    'shift+?': () => setShortcutsOpen((o) => !o),
  });

  const legendItems = useMemo<LegendItem[]>(() => {
    switch (lens) {
      case 'pace':
        return [
          { label: 'Ahead (≥ 1.05×)', color: palette.paceAhead, shape: 'dot' },
          { label: 'On pace (0.85–1.04×)', color: palette.paceOn, shape: 'dot' },
          { label: 'Behind (< 0.85×, beacon)', color: palette.paceBehind, shape: 'dot' },
          { label: 'Quiet (14d+ no log)', color: palette.paceQuiet, shape: 'ring' },
          { label: 'Lapsed (feathered)', color: palette.paceLapsed, shape: 'square' },
        ];
      case 'category':
        return [
          { label: 'Commute', color: palette.categoryColors.commute, shape: 'dot' },
          { label: 'Travel', color: palette.categoryColors.travel, shape: 'dot' },
          { label: 'Home energy', color: palette.categoryColors.home_energy, shape: 'dot' },
          { label: 'Cloud', color: palette.categoryColors.cloud, shape: 'dot' },
          { label: 'Meals', color: palette.categoryColors.meals, shape: 'dot' },
        ];
      case 'team':
        return [
          { label: 'North Ridge', color: palette.teamColors['North Ridge'], shape: 'dot' },
          { label: 'Harbour Grid', color: palette.teamColors['Harbour Grid'], shape: 'dot' },
          { label: 'Solstice Ops', color: palette.teamColors['Solstice Ops'], shape: 'dot' },
          { label: 'Meridian Data', color: palette.teamColors['Meridian Data'], shape: 'dot' },
        ];
      case 'baseline':
        return [
          { label: '≥ 3,000 kg/yr (tall)', color: palette.paceBehind, shape: 'square' },
          { label: '1,800–2,999 kg/yr', color: palette.paceOn, shape: 'square' },
          { label: '< 1,800 kg/yr', color: palette.paceAhead, shape: 'square' },
        ];
      case 'reduction':
        return [
          { label: '≥ 40% cut', color: palette.paceAhead, shape: 'dot' },
          { label: '30–39% cut', color: palette.paceOn, shape: 'dot' },
          { label: '< 30% cut', color: palette.paceBehind, shape: 'dot' },
        ];
    }
  }, [lens, palette]);

  const handleTodaySelect = (item: FarmTodayItem) => {
    setLens(item.targetLens);
    setFocusId(item.focusPledgeId);
    if (view === 'list') setView('stage');
  };

  const quietCount = snapshot ? snapshot.metrics.filter((m) => m.isQuiet).length : 0;
  const aheadCount = snapshot ? snapshot.metrics.filter((m) => m.paceBand === 'ahead' || m.paceBand === 'achieved').length : 0;
  const metaText = snapshot
    ? `${snapshot.metrics.length} turbines · ${snapshot.teams.length} teams · ${aheadCount} ahead · ${quietCount} quiet`
    : 'Loading wind farm…';

  const stageBg = `linear-gradient(180deg, ${palette.skyTop} 0%, ${palette.skyMid} 54%, ${palette.horizonGlow} 72%, ${palette.meadowBase} 100%)`;

  const stageNode =
    state.loading && !snapshot ? (
      <StageMessage title="Surveying the ridge…">Loading pledges, activity logs, and versioned emission factors.</StageMessage>
    ) : state.error ? (
      <StageMessage title="Unable to load Wind Farm">{state.error.message}</StageMessage>
    ) : !snapshot ? null : (
      <div className="relative h-full w-full">
        {use3D ? (
          <Suspense
            fallback={
              <WindFarmSvg
                snapshot={snapshot}
                lens={lens}
                focusPledgeId={focusId}
                reduced={reduced}
                label="Blue-hour wind farm showing 28 sustainability pledge turbines"
                onPickPledge={setFocusId}
              />
            }
          >
            <WindFarmCanvas
              snapshot={snapshot}
              lens={lens}
              focusPledgeId={focusId}
              shiftPx={isDesktop && sideOpen ? 312 : 0}
              reduced={reduced}
              label="Blue-hour wind farm showing 28 sustainability pledge turbines"
              onPickPledge={setFocusId}
              onError={() => setWebglFailed(true)}
              apiRef={apiRef}
            />
          </Suspense>
        ) : (
          <WindFarmSvg
            snapshot={snapshot}
            lens={lens}
            focusPledgeId={focusId}
            reduced={reduced}
            label="Blue-hour wind farm showing 28 sustainability pledge turbines"
            onPickPledge={setFocusId}
          />
        )}

        {focusedMetric && (
          <div className="pointer-events-auto absolute left-4 top-28 z-20 sm:left-6 sm:top-32">
            <TurbineInspector metric={focusedMetric} onClose={clearFocus} />
          </div>
        )}
      </div>
    );

  return (
    <AppShell immersive>
      <StagePage
        label="Blue-hour wind farm"
        view={view}
        background={stageBg}
        title="Wind farm at blue hour"
        meta={metaText}
        breadcrumb={
          focusedMetric
            ? [
                { label: 'Wind farm', onClick: clearFocus },
                { label: focusedMetric.pledge.team },
                { label: focusedMetric.pledge.title },
              ]
            : [{ label: 'Wind farm', onClick: clearFocus }, { label: 'All 4 teams' }]
        }
        topRight={
          <div className="flex items-center gap-1.5">
            {view === 'stage' && use3D && isDesktop && (
              <div className="flex items-center gap-0.5 rounded-lg border border-line bg-surface/80 p-0.5 backdrop-blur-md">
                <IconButton label="Zoom in" icon={<Plus size={14} />} size="sm" onClick={() => apiRef.current?.zoom(0.84)} />
                <IconButton label="Zoom out" icon={<Minus size={14} />} size="sm" onClick={() => apiRef.current?.zoom(1.18)} />
                <IconButton label="Rotate left" icon={<RotateCcw size={14} />} size="sm" onClick={() => apiRef.current?.rotateBy(-0.28)} />
                <IconButton label="Rotate right" icon={<RotateCw size={14} />} size="sm" onClick={() => apiRef.current?.rotateBy(0.28)} />
              </div>
            )}
            <IconButton
              label="Keyboard shortcuts"
              icon={<HelpCircle size={15} />}
              size="sm"
              variant="secondary"
              onClick={() => setShortcutsOpen(true)}
            />
            <ViewToggle
              value={view}
              onChange={setView}
              stageLabel="Farm"
              listLabel="List"
              glass={view === 'stage'}
            />
          </div>
        }
        lenses={<LensBar lenses={LENSES} value={lens} onChange={setLens} />}
        legend={<Legend title="Turbine key" items={legendItems} collapsible />}
        bottomRight={
          me.isAdmin ? (
            <ViewAsSwitch options={ROLES} value={role} onChange={setRole} />
          ) : undefined
        }
        side={
          <TodayPanel
            bare
            items={today}
            activeId={focusId ? today.find((t) => t.focusPledgeId === focusId)?.id ?? null : null}
            onSelect={(it) => handleTodaySelect(it as FarmTodayItem)}
          />
        }
        sideTitle="Today"
        sideCount={today.length}
        sideOpen={sideOpen}
        onSideOpenChange={setSideOpen}
        stage={stageNode}
        list={
          snapshot ? (
            <FarmList
              metrics={snapshot.metrics}
              focusPledgeId={focusId}
              onSelect={(id) => {
                setFocusId(id);
                setView('stage');
              }}
            />
          ) : null
        }
      />

      <Dialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard shortcuts">
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between py-1">
            <span className="text-muted">Switch lens (Pace, Category, Team, Baseline, Reduction)</span>
            <span className="flex gap-1"><Kbd>1</Kbd>–<Kbd>5</Kbd></span>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-muted">Toggle View as (Lead / Pledger)</span>
            <Kbd>V</Kbd>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-muted">Clear focused turbine / reset camera</span>
            <Kbd>Esc</Kbd>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-muted">Show shortcuts</span>
            <Kbd>?</Kbd>
          </div>
        </div>
      </Dialog>
    </AppShell>
  );
}

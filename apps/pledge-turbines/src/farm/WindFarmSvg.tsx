import { useMemo } from 'react';
import { useThemeColors } from '@x10/shared/ui';

import { TEAMS } from '../domain/config';
import type { PledgeMetrics } from '../domain/rules';
import type { FarmLens } from '../domain/today';
import type { FarmSnapshot } from '../domain/turbines';
import {
  buildFarmPalette,
  normalizedTowerHeight,
  rotorSpeedRadPerSec,
  turbineColorForLens,
} from './theme';

export interface WindFarmSvgProps {
  snapshot: FarmSnapshot;
  lens: FarmLens;
  focusPledgeId: string | null;
  reduced: boolean;
  label: string;
  onPickPledge(pledgeId: string | null): void;
}

/**
 * Crisp blue-hour SVG fallback (?nowebgl or WebGL unavailable).
 * Encodes the exact same 28 turbines, 4 team rows, baseline tower heights,
 * pace-ratio blade rotation speeds, pulsing behind-pace aviation lights,
 * feathered lapsed blades, and drifting wind streaks.
 */
export function WindFarmSvg({
  snapshot,
  lens,
  focusPledgeId,
  reduced,
  label,
  onPickPledge,
}: WindFarmSvgProps) {
  const colors = useThemeColors();
  const p = useMemo(() => buildFarmPalette(colors), [colors]);

  const rows = useMemo(() => {
    const byTeam = new Map<string, PledgeMetrics[]>();
    for (const t of TEAMS) byTeam.set(t, []);
    for (const m of snapshot.metrics) {
      const list = byTeam.get(m.pledge.team) ?? [];
      list.push(m);
      byTeam.set(m.pledge.team, list);
    }
    return [...byTeam.entries()].filter(([, list]) => list.length > 0);
  }, [snapshot.metrics]);

  const W = 1040;
  const H = 620;

  return (
    <div
      className="relative h-full w-[calc(100%-var(--side-w,0px))] select-none overflow-hidden"
      data-testid="wind-farm-svg"
      data-renderer="svg"
    >
      <style>{`
        @keyframes pt-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes pt-pulse { 0%, 100% { opacity: 0.3; transform: scale(0.85); } 50% { opacity: 1; transform: scale(1.35); } }
        @keyframes pt-wind { from { transform: translateX(-180px); opacity: 0; } 20% { opacity: 0.32; } 80% { opacity: 0.32; } to { transform: translateX(1160px); opacity: 0; } }
      `}</style>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={label}
        className="h-full w-full"
        onClick={(e) => {
          if (e.target === e.currentTarget) onPickPledge(null);
        }}
      >
        <defs>
          <linearGradient id="pt-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.skyTop} />
            <stop offset="48%" stopColor={p.skyMid} />
            <stop offset="66%" stopColor={p.horizonGlow} />
            <stop offset="76%" stopColor={p.hillFar} />
            <stop offset="100%" stopColor={p.meadowBase} />
          </linearGradient>
          <linearGradient id="pt-horizon-glow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.horizonGlow} stopOpacity="0" />
            <stop offset="50%" stopColor={p.horizonGlow} stopOpacity={p.isDark ? '0.45' : '0.65'} />
            <stop offset="100%" stopColor={p.horizonGlow} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Blue-hour sky */}
        <rect x={0} y={0} width={W} height={H} fill="url(#pt-sky)" />
        <rect x={0} y={240} width={W} height={110} fill="url(#pt-horizon-glow)" />

        {/* Distant rolling hills */}
        <path
          d={`M0 340 Q 220 302, 460 326 T 1040 315 L 1040 ${H} L 0 ${H} Z`}
          fill={p.hillFar}
          opacity={0.92}
        />
        <path
          d={`M0 375 Q 310 342, 620 368 T 1040 356 L 1040 ${H} L 0 ${H} Z`}
          fill={p.hillNear}
        />
        <path
          d={`M0 430 Q 280 408, 560 426 T 1040 416 L 1040 ${H} L 0 ${H} Z`}
          fill={p.meadowBase}
        />

        {/* Shared wind streak layer */}
        {!reduced &&
          [110, 155, 195, 240, 290, 345].map((y, idx) => (
            <line
              key={y}
              x1={0}
              y1={y}
              x2={90 + (idx % 3) * 45}
              y2={y - 3}
              stroke={p.windStreak}
              strokeWidth={1.4}
              strokeLinecap="round"
              style={{
                animation: `pt-wind ${9 + idx * 1.7}s linear ${-idx * 2.1}s infinite`,
              }}
            />
          ))}

        {/* 4 team rows of turbines */}
        {rows.map(([teamName, list], rowIdx) => {
          const baseY = 345 + rowIdx * 66;
          const rowScale = 0.72 + rowIdx * 0.11;
          const marginX = 95;
          const usableW = W - marginX * 2;

          return (
            <g key={teamName}>
              {/* Subtle team ridge line + label */}
              <line
                x1={marginX - 28}
                y1={baseY + 4}
                x2={W - marginX + 28}
                y2={baseY + 4}
                stroke={p.windStreak}
                strokeOpacity={0.14}
                strokeDasharray="4 6"
              />
              <text
                x={24}
                y={baseY + 3}
                fill={p.isDark ? '#b9d2e6' : '#e6f2fa'}
                fontSize={11}
                fontWeight={600}
                letterSpacing="0.06em"
                style={{ textTransform: 'uppercase' }}
              >
                {teamName}
              </text>

              {list.map((m, colIdx) => {
                const step = list.length > 1 ? usableW / (list.length - 1) : 0;
                const x = marginX + colIdx * step + (rowIdx % 2 === 0 ? -10 : 10);
                const hNorm = normalizedTowerHeight(m.pledge.baselineAnnualKg);
                const towerH = (44 + hNorm * 68) * rowScale;
                const bladeR = (17 + hNorm * 16) * rowScale;
                const col = turbineColorForLens(m, lens, p);
                const focused = focusPledgeId === m.pledge.id;
                const speed = rotorSpeedRadPerSec(m);
                const spinDurSec = speed > 0 ? (Math.PI * 2) / speed : 0;
                const hubY = baseY - towerH;

                return (
                  <g
                    key={m.pledge.id}
                    data-testid={`turbine-node-${m.pledge.id}`}
                    data-pledge-id={m.pledge.id}
                    data-pace={m.paceRatio.toFixed(2)}
                    data-pace-band={m.paceBand}
                    role="button"
                    tabIndex={0}
                    aria-label={`${m.pledge.title} (${m.pledge.ownerName}, ${m.pledge.team}, pace ${m.paceRatio.toFixed(2)}x)`}
                    className="cursor-pointer outline-none"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPickPledge(m.pledge.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onPickPledge(m.pledge.id);
                      }
                    }}
                  >
                    {/* Focus pad */}
                    <ellipse
                      cx={x}
                      cy={baseY}
                      rx={focused ? 16 * rowScale : 10 * rowScale}
                      ry={focused ? 5.5 * rowScale : 3.5 * rowScale}
                      fill={col}
                      fillOpacity={focused ? 0.52 : 0.22}
                      stroke={col}
                      strokeWidth={focused ? 2 : 1}
                    />

                    {/* Tapered mast */}
                    <polygon
                      points={`${x - 3.6 * rowScale},${baseY} ${x + 3.6 * rowScale},${baseY} ${x + 1.5 * rowScale},${hubY} ${x - 1.5 * rowScale},${hubY}`}
                      fill={p.towerBody}
                      stroke={p.towerShadow}
                      strokeWidth={0.6}
                    />

                    {/* Lens color collar */}
                    <rect
                      x={x - 2.3 * rowScale}
                      y={hubY + 7 * rowScale}
                      width={4.6 * rowScale}
                      height={9 * rowScale}
                      rx={1}
                      fill={col}
                    />

                    {/* Aviation warning beacon for behind-pace turbines */}
                    {m.paceBand === 'behind' && (
                      <g>
                        <circle
                          cx={x}
                          cy={hubY - 4.5 * rowScale}
                          r={4.2 * rowScale}
                          fill={p.beaconLight}
                          fillOpacity={0.35}
                          style={
                            reduced
                              ? undefined
                              : {
                                  transformOrigin: `${x}px ${hubY - 4.5 * rowScale}px`,
                                  animation: 'pt-pulse 1.8s ease-in-out infinite',
                                }
                          }
                        />
                        <circle cx={x} cy={hubY - 4.5 * rowScale} r={2.2 * rowScale} fill={p.beaconLight} />
                      </g>
                    )}

                    {/* Rotating 3-blade rotor */}
                    <g
                      style={{
                        transformOrigin: `${x}px ${hubY}px`,
                        animation:
                          !reduced && spinDurSec > 0
                            ? `pt-spin ${spinDurSec.toFixed(2)}s linear infinite`
                            : undefined,
                      }}
                    >
                      {[0, 120, 240].map((deg) => (
                        <g key={deg} transform={`rotate(${deg + colIdx * 23} ${x} ${hubY})`}>
                          <path
                            d={`M ${x - 1.2 * rowScale} ${hubY} L ${x + 1.4 * rowScale} ${hubY} L ${x + 0.4 * rowScale} ${hubY - bladeR} L ${x - 0.5 * rowScale} ${hubY - bladeR} Z`}
                            fill={m.paceBand === 'lapsed' ? p.towerShadow : p.blade}
                            opacity={m.paceBand === 'lapsed' ? 0.65 : 0.96}
                          />
                        </g>
                      ))}
                      <circle cx={x} cy={hubY} r={2.8 * rowScale} fill={col} stroke={p.nacelle} strokeWidth={1} />
                    </g>

                    {/* Focused label pill */}
                    {focused && (
                      <g transform={`translate(${x}, ${hubY - bladeR - 14})`}>
                        <rect
                          x={-68}
                          y={-13}
                          width={136}
                          height={22}
                          rx={6}
                          fill={p.labelBg}
                          stroke={col}
                          strokeWidth={1.2}
                        />
                        <text
                          x={0}
                          y={2}
                          textAnchor="middle"
                          fill={p.labelFg}
                          fontSize={10.5}
                          fontWeight={600}
                        >
                          {m.pledge.title.length > 20 ? `${m.pledge.title.slice(0, 19)}…` : m.pledge.title}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

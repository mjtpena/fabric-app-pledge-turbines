/** Default export so Three.js is lazy-loaded into a separate chunk. */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useThemeColors } from '@x10/shared/ui';

import type { FarmLens } from '../domain/today';
import type { FarmSnapshot } from '../domain/turbines';
import { buildFarmPalette } from './theme';
import { WindFarmScene } from './WindFarmScene';

export interface WindFarmApi {
  zoom(factor: number): void;
  rotateBy(rad: number): void;
  resetView(): void;
}

export interface WindFarmCanvasProps {
  snapshot: FarmSnapshot;
  lens: FarmLens;
  focusPledgeId: string | null;
  shiftPx: number;
  reduced: boolean;
  label: string;
  onPickPledge(pledgeId: string | null): void;
  onError(message: string): void;
  apiRef?: Ref<WindFarmApi | null>;
}

export default function WindFarmCanvas({
  snapshot,
  lens,
  focusPledgeId,
  shiftPx,
  reduced,
  label,
  onPickPledge,
  onError,
  apiRef,
}: WindFarmCanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<WindFarmScene | null>(null);
  const [ready, setReady] = useState(false);
  const colors = useThemeColors();

  const pickRef = useRef(onPickPledge);
  pickRef.current = onPickPledge;
  const errRef = useRef(onError);
  errRef.current = onError;

  useEffect(() => {
    const s = new WindFarmScene(host.current!, {
      onPickPledge: (id) => pickRef.current(id),
      onReady: () => setReady(true),
      onError: (msg) => errRef.current(msg),
    });
    scene.current = s;
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.setTheme(buildFarmPalette(colors));
  }, [colors]);

  useEffect(() => {
    scene.current?.setData(snapshot, lens);
  }, [snapshot, lens]);

  useEffect(() => {
    scene.current?.setFocus(focusPledgeId);
  }, [focusPledgeId]);

  useEffect(() => {
    scene.current?.setShift(shiftPx);
  }, [shiftPx]);

  useEffect(() => {
    scene.current?.setReduced(reduced);
  }, [reduced]);

  useImperativeHandle(
    apiRef,
    () => ({
      zoom: (f: number) => scene.current?.zoom(f),
      rotateBy: (rad: number) => scene.current?.rotateBy(rad),
      resetView: () => scene.current?.resetView(),
    }),
    [],
  );

  return (
    <div
      ref={host}
      role="group"
      aria-label={label}
      className="absolute inset-0 overflow-hidden"
      data-testid="wind-farm-canvas"
      data-renderer="webgl"
      data-ready={ready ? 'true' : 'false'}
    />
  );
}

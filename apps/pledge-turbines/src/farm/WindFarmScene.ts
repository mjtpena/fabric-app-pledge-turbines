import * as THREE from 'three';

import { TEAMS } from '../domain/config';
import type { PledgeMetrics } from '../domain/rules';
import type { FarmLens } from '../domain/today';
import type { FarmSnapshot } from '../domain/turbines';
import {
  normalizedTowerHeight,
  rotorSpeedRadPerSec,
  turbineColorForLens,
  type FarmPalette,
} from './theme';

export interface WindFarmCallbacks {
  onPickPledge(pledgeId: string | null): void;
  onReady(): void;
  onError(message: string): void;
}

interface TurbineRig {
  pledgeId: string;
  metric: PledgeMetrics;
  group: THREE.Group;
  rotor: THREE.Group;
  collarMat: THREE.MeshStandardMaterial;
  padMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshBasicMaterial | null;
  beaconHalo: THREE.Mesh | null;
  speed: number;
  basePos: THREE.Vector3;
  height: number;
}

interface WindStreak {
  mesh: THREE.Mesh;
  speed: number;
  baseY: number;
  phase: number;
}

function terrainHeight(x: number, z: number): number {
  return Math.sin(x * 0.14) * 0.32 + Math.cos(z * 0.18) * 0.26 + Math.sin((x + z) * 0.08) * 0.22;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class WindFarmScene {
  private host: HTMLElement;
  private cb: WindFarmCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.2, 180);
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private turbinesGroup = new THREE.Group();
  private rigs: TurbineRig[] = [];
  private hitMeshes: THREE.Object3D[] = [];
  private windStreaks: WindStreak[] = [];
  private grassMesh: THREE.InstancedMesh | null = null;
  private grassBaseMatrices: { x: number; y: number; z: number; rotY: number; scaleY: number; phase: number }[] = [];
  private terrainMat: THREE.MeshStandardMaterial | null = null;
  private grassMat: THREE.MeshStandardMaterial | null = null;
  private streakMat: THREE.MeshBasicMaterial | null = null;
  private skyMesh: THREE.Mesh | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private dirLight: THREE.DirectionalLight | null = null;

  private palette: FarmPalette | null = null;
  private snapshot: FarmSnapshot | null = null;
  private lens: FarmLens = 'pace';
  private focusId: string | null = null;
  private shiftPx = 0;
  private reduced = false;

  // Orbit state
  private theta = 0.22;
  private phi = 1.18;
  private radius = 24.5;
  private target = new THREE.Vector3(0, 1.8, 0);
  private desiredTarget = new THREE.Vector3(0, 1.8, 0);
  private desiredRadius = 24.5;
  private dragging = false;
  private dragMoved = false;
  private lastX = 0;
  private lastY = 0;

  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private disposed = false;
  private resizeObs: ResizeObserver | null = null;
  private dummy = new THREE.Object3D();

  constructor(host: HTMLElement, cb: WindFarmCallbacks) {
    this.host = host;
    this.cb = cb;

    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
      this.host.appendChild(this.renderer.domElement);
      this.renderer.domElement.style.display = 'block';
      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
      this.renderer.domElement.style.cursor = 'grab';
    } catch (err) {
      this.cb.onError(err instanceof Error ? err.message : 'WebGL initialization failed');
      return;
    }

    this.buildEnvironment();
    this.scene.add(this.turbinesGroup);
    this.bindEvents();
    this.handleResize();
    this.cb.onReady();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private buildEnvironment(): void {
    // Lights
    this.hemiLight = new THREE.HemisphereLight('#a6c8e8', '#14262b', 1.15);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight('#dceeff', 1.35);
    this.dirLight.position.set(16, 22, 14);
    this.scene.add(this.dirLight);

    // Sky backdrop dome with blue-hour horizon band shader
    const skyGeo = new THREE.SphereGeometry(95, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#081326') },
        midColor: { value: new THREE.Color('#122747') },
        horizonColor: { value: new THREE.Color('#4d7ea8') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          float band = exp(-pow((h - 0.035) * 7.5, 2.0));
          vec3 base = mix(midColor, topColor, smoothstep(0.0, 0.55, max(0.0, h)));
          vec3 col = mix(base, horizonColor, clamp(band * 0.92, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    // Rolling field terrain
    const terrainGeo = new THREE.PlaneGeometry(76, 56, 48, 36);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, terrainHeight(x, z));
    }
    terrainGeo.computeVertexNormals();
    this.terrainMat = new THREE.MeshStandardMaterial({
      color: '#0b1922',
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    });
    const terrain = new THREE.Mesh(terrainGeo, this.terrainMat);
    this.scene.add(terrain);

    // 360 instanced grass blades for texture
    const bladeGeo = new THREE.ConeGeometry(0.045, 0.42, 3);
    bladeGeo.translate(0, 0.21, 0);
    this.grassMat = new THREE.MeshStandardMaterial({
      color: '#1f4440',
      roughness: 0.85,
      metalness: 0.05,
    });
    const grassCount = 360;
    this.grassMesh = new THREE.InstancedMesh(bladeGeo, this.grassMat, grassCount);
    const rng = mulberry32(4211);
    for (let i = 0; i < grassCount; i++) {
      const x = (rng() - 0.5) * 34;
      const z = (rng() - 0.5) * 22;
      const y = terrainHeight(x, z);
      const rotY = rng() * Math.PI * 2;
      const scaleY = 0.65 + rng() * 0.9;
      const phase = rng() * Math.PI * 2;
      this.grassBaseMatrices.push({ x, y, z, rotY, scaleY, phase });
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, rotY, 0.12);
      this.dummy.scale.set(1, scaleY, 1);
      this.dummy.updateMatrix();
      this.grassMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.grassMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.grassMesh);

    // Shared wind streak layer drifting left to right
    this.streakMat = new THREE.MeshBasicMaterial({
      color: '#a6d8e8',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const streakRng = mulberry32(9904);
    for (let i = 0; i < 18; i++) {
      const len = 2.4 + streakRng() * 3.2;
      const geo = new THREE.PlaneGeometry(len, 0.045);
      const mesh = new THREE.Mesh(geo, this.streakMat);
      const baseY = 1.6 + streakRng() * 5.2;
      mesh.position.set((streakRng() - 0.5) * 34, baseY, (streakRng() - 0.5) * 18);
      this.scene.add(mesh);
      this.windStreaks.push({
        mesh,
        speed: 2.2 + streakRng() * 1.8,
        baseY,
        phase: streakRng() * Math.PI * 2,
      });
    }
  }

  private rebuildTurbines(): void {
    // Dispose previous rigs
    for (const rig of this.rigs) {
      this.turbinesGroup.remove(rig.group);
      rig.collarMat.dispose();
      rig.padMat.dispose();
      rig.beaconMat?.dispose();
    }
    this.rigs = [];
    this.hitMeshes = [];

    if (!this.snapshot || !this.palette) return;
    const p = this.palette;

    // Group metrics by team into 4 rows
    const byTeam = new Map<string, PledgeMetrics[]>();
    for (const t of TEAMS) byTeam.set(t, []);
    for (const m of this.snapshot.metrics) {
      const list = byTeam.get(m.pledge.team) ?? [];
      list.push(m);
      byTeam.set(m.pledge.team, list);
    }

    const towerMat = new THREE.MeshStandardMaterial({
      color: p.towerBody,
      roughness: 0.35,
      metalness: 0.18,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: p.blade,
      roughness: 0.28,
      metalness: 0.12,
    });

    const teamEntries = [...byTeam.entries()].filter(([, list]) => list.length > 0);
    const rowSpacing = 4.5;
    const colSpacing = 3.1;

    teamEntries.forEach(([, list], rowIdx) => {
      const z = (rowIdx - (teamEntries.length - 1) / 2) * rowSpacing;
      list.forEach((m, colIdx) => {
        const x = (colIdx - (list.length - 1) / 2) * colSpacing + (rowIdx % 2 === 0 ? -0.45 : 0.45);
        const y = terrainHeight(x, z);
        const hNorm = normalizedTowerHeight(m.pledge.baselineAnnualKg);
        const towerH = 1.9 + hNorm * 3.1;
        const bladeLen = 0.78 + hNorm * 0.72;

        const group = new THREE.Group();
        group.position.set(x, y, z);

        // Ground focus pad ring
        const padGeo = new THREE.RingGeometry(0.42, 0.56, 24);
        padGeo.rotateX(-Math.PI / 2);
        const lensCol = turbineColorForLens(m, this.lens, p);
        const padMat = new THREE.MeshBasicMaterial({
          color: lensCol,
          transparent: true,
          opacity: this.focusId === m.pledge.id ? 0.92 : 0.28,
          side: THREE.DoubleSide,
        });
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.y = 0.04;
        group.add(pad);

        // Tapered tower mast
        const mastGeo = new THREE.CylinderGeometry(0.065, 0.145, towerH, 12);
        const mast = new THREE.Mesh(mastGeo, towerMat);
        mast.position.y = towerH / 2;
        mast.userData.pledgeId = m.pledge.id;
        group.add(mast);
        this.hitMeshes.push(mast);

        // Colored lens collar band near top of tower
        const collarGeo = new THREE.CylinderGeometry(0.078, 0.086, 0.34, 12);
        const collarMat = new THREE.MeshStandardMaterial({
          color: lensCol,
          emissive: lensCol,
          emissiveIntensity: p.isDark ? 0.45 : 0.18,
          roughness: 0.3,
        });
        const collar = new THREE.Mesh(collarGeo, collarMat);
        collar.position.y = towerH - 0.42;
        collar.userData.pledgeId = m.pledge.id;
        group.add(collar);
        this.hitMeshes.push(collar);

        // Nacelle housing
        const nacGeo = new THREE.BoxGeometry(0.22, 0.2, 0.56);
        const nacelle = new THREE.Mesh(nacGeo, towerMat);
        nacelle.position.set(0, towerH + 0.04, -0.06);
        nacelle.userData.pledgeId = m.pledge.id;
        group.add(nacelle);
        this.hitMeshes.push(nacelle);

        // Aviation light on behind-pace nacelles
        let beaconMat: THREE.MeshBasicMaterial | null = null;
        let beaconHalo: THREE.Mesh | null = null;
        if (m.paceBand === 'behind') {
          beaconMat = new THREE.MeshBasicMaterial({ color: p.beaconLight });
          const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), beaconMat);
          beacon.position.set(0, towerH + 0.2, -0.22);
          group.add(beacon);

          const haloMat = new THREE.MeshBasicMaterial({
            color: p.beaconLight,
            transparent: true,
            opacity: 0.38,
            depthWrite: false,
          });
          beaconHalo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), haloMat);
          beaconHalo.position.copy(beacon.position);
          group.add(beaconHalo);
        }

        // Rotor hub + 3 blades
        const rotor = new THREE.Group();
        rotor.position.set(0, towerH + 0.04, 0.25);

        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 10), collarMat);
        nose.rotateX(Math.PI / 2);
        nose.position.z = 0.08;
        rotor.add(nose);

        const isFeathered = m.paceBand === 'lapsed';
        const bladeGeo = new THREE.BoxGeometry(0.065, bladeLen, 0.022);
        bladeGeo.translate(0, bladeLen / 2, 0);

        for (let b = 0; b < 3; b++) {
          const arm = new THREE.Group();
          arm.rotation.z = (b * Math.PI * 2) / 3 + (colIdx * 0.45);
          const blade = new THREE.Mesh(bladeGeo, bladeMat);
          if (isFeathered) {
            blade.rotation.y = Math.PI / 3; // feathered pitch
          }
          blade.userData.pledgeId = m.pledge.id;
          arm.add(blade);
          rotor.add(arm);
          this.hitMeshes.push(blade);
        }

        group.add(rotor);
        this.turbinesGroup.add(group);

        this.rigs.push({
          pledgeId: m.pledge.id,
          metric: m,
          group,
          rotor,
          collarMat,
          padMat,
          beaconMat,
          beaconHalo,
          speed: rotorSpeedRadPerSec(m),
          basePos: new THREE.Vector3(x, y, z),
          height: towerH,
        });
      });
    });

    this.applyFocusVisuals();
  }

  private applyLensColors(): void {
    if (!this.palette) return;
    const p = this.palette;
    for (const rig of this.rigs) {
      const c = turbineColorForLens(rig.metric, this.lens, p);
      rig.collarMat.color.set(c);
      rig.collarMat.emissive.set(c);
      rig.collarMat.emissiveIntensity = p.isDark ? 0.48 : 0.2;
      rig.padMat.color.set(c);
    }
  }

  private applyFocusVisuals(): void {
    for (const rig of this.rigs) {
      const focused = rig.pledgeId === this.focusId;
      rig.padMat.opacity = focused ? 0.96 : this.focusId ? 0.14 : 0.3;
      rig.group.scale.setScalar(focused ? 1.07 : 1);
    }
    if (this.focusId) {
      const rig = this.rigs.find((r) => r.pledgeId === this.focusId);
      if (rig) {
        this.desiredTarget.set(rig.basePos.x, rig.basePos.y + rig.height * 0.55, rig.basePos.z);
        this.desiredRadius = 11.5;
        return;
      }
    }
    this.desiredTarget.set(0, 1.8, 0);
    this.desiredRadius = 24.5;
  }

  setTheme(palette: FarmPalette): void {
    this.palette = palette;
    if (this.skyMesh) {
      const mat = this.skyMesh.material as THREE.ShaderMaterial;
      mat.uniforms.topColor.value.set(palette.skyTop);
      mat.uniforms.midColor.value.set(palette.skyMid);
      mat.uniforms.horizonColor.value.set(palette.horizonGlow);
    }
    this.terrainMat?.color.set(palette.meadowBase);
    this.grassMat?.color.set(palette.grassBlade);
    this.streakMat?.color.set(palette.windStreak);
    if (this.hemiLight) {
      this.hemiLight.color.set(palette.isDark ? '#a6c8e8' : '#ffffff');
      this.hemiLight.groundColor.set(palette.meadowBase);
      this.hemiLight.intensity = palette.isDark ? 1.15 : 1.45;
    }
    if (this.rigs.length > 0) {
      this.rebuildTurbines();
    }
  }

  setData(snapshot: FarmSnapshot, lens: FarmLens): void {
    const dataChanged = this.snapshot !== snapshot;
    this.snapshot = snapshot;
    this.lens = lens;
    if (dataChanged || this.rigs.length === 0) {
      this.rebuildTurbines();
    } else {
      this.applyLensColors();
    }
  }

  setFocus(pledgeId: string | null): void {
    this.focusId = pledgeId;
    this.applyFocusVisuals();
  }

  setShift(shiftPx: number): void {
    this.shiftPx = shiftPx;
    this.updateCameraOffset();
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced;
  }

  zoom(factor: number): void {
    this.desiredRadius = Math.max(8, Math.min(40, this.desiredRadius * factor));
  }

  rotateBy(rad: number): void {
    this.theta += rad;
  }

  resetView(): void {
    this.theta = 0.22;
    this.phi = 1.18;
    this.desiredRadius = 24.5;
    this.desiredTarget.set(0, 1.8, 0);
  }

  private updateCameraOffset(): void {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    if (this.shiftPx > 0) {
      this.camera.setViewOffset(w, h, this.shiftPx * 0.48, 0, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  private handleResize = (): void => {
    if (!this.renderer) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateCameraOffset();
    this.renderer.setSize(w, h, false);
  };

  private bindEvents(): void {
    const el = this.renderer?.domElement;
    if (!el) return;

    this.resizeObs = new ResizeObserver(this.handleResize);
    this.resizeObs.observe(this.host);

    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragMoved = false;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (this.renderer) this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.theta -= dx * 0.0055;
    this.phi = Math.max(0.45, Math.min(1.44, this.phi - dy * 0.0045));
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.renderer) this.renderer.domElement.style.cursor = 'grab';
    if (!this.dragMoved) {
      this.pickAt(e.clientX, e.clientY);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.zoom(e.deltaY > 0 ? 1.08 : 0.92);
  };

  private pickAt(clientX: number, clientY: number): void {
    if (!this.renderer) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.pledgeId as string | undefined;
      if (id) {
        this.cb.onPickPledge(id);
        return;
      }
    }
    this.cb.onPickPledge(null);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (document.hidden) return;

    // Smooth camera lerp
    this.target.lerp(this.desiredTarget, 0.08);
    this.radius += (this.desiredRadius - this.radius) * 0.08;
    const sinPhi = Math.sin(this.phi);
    this.camera.position.set(
      this.target.x + this.radius * sinPhi * Math.sin(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * sinPhi * Math.cos(this.theta),
    );
    this.camera.lookAt(this.target);

    if (!this.reduced) {
      this.elapsed += dt;

      // Spin turbine rotors at pace-ratio speed & pulse behind-pace beacons
      for (const rig of this.rigs) {
        if (rig.speed > 0) {
          rig.rotor.rotation.z -= rig.speed * dt;
        }
        if (rig.beaconHalo) {
          const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3.6 + rig.basePos.x);
          rig.beaconHalo.scale.setScalar(0.85 + pulse * 0.65);
          (rig.beaconHalo.material as THREE.MeshBasicMaterial).opacity = 0.18 + pulse * 0.45;
        }
      }

      // Drift shared wind streak layer left-to-right
      for (const s of this.windStreaks) {
        s.mesh.position.x += s.speed * dt;
        s.mesh.position.y = s.baseY + Math.sin(this.elapsed * 1.1 + s.phase) * 0.14;
        if (s.mesh.position.x > 19) s.mesh.position.x = -19;
      }

      // Gentle wind sway on instanced grass blades
      if (this.grassMesh) {
        for (let i = 0; i < this.grassBaseMatrices.length; i++) {
          const g = this.grassBaseMatrices[i];
          const sway = 0.14 + Math.sin(this.elapsed * 2.1 + g.phase + g.x * 0.25) * 0.09;
          this.dummy.position.set(g.x, g.y, g.z);
          this.dummy.rotation.set(0, g.rotY, sway);
          this.dummy.scale.set(1, g.scaleY, 1);
          this.dummy.updateMatrix();
          this.grassMesh.setMatrixAt(i, this.dummy.matrix);
        }
        this.grassMesh.instanceMatrix.needsUpdate = true;
      }
    }

    this.renderer?.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObs?.disconnect();
    const el = this.renderer?.domElement;
    if (el) {
      el.removeEventListener('pointerdown', this.onPointerDown);
      el.removeEventListener('wheel', this.onWheel);
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer?.dispose();
    if (el && el.parentElement === this.host) {
      this.host.removeChild(el);
    }
  }
}

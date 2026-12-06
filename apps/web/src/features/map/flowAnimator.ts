import type { Map as MlMap } from 'maplibre-gl';

/**
 * Battery-friendly "marching dashes" along the route.
 *
 * Cost model and what keeps it low:
 * - No worker work per frame: the dash phases are FLOW_PHASES pre-built layers with fixed dash
 *   patterns, and a step only swaps which one is opaque. Constant opacity is a paint-only change
 *   (changing line-dasharray would re-lay-out the source on every step), and MapLibre skips line
 *   layers at opacity 0 entirely.
 * - Few frames: STEP_MS = 100 ms (10 repaints/s) instead of 60 fps.
 * - Only while someone is looking: the animation runs for IDLE_MS after the route appears or the
 *   user touches the map, then freezes (the dashes stay, showing the direction). Any interaction
 *   wakes it up. It also stops while the route is off-screen, the tab is hidden, the battery is low
 *   and not charging, data saver is on, or the user prefers reduced motion.
 */
export const FLOW_PHASES = 8;
export const FLOW_PERIOD = 7;
export const flowLayerId = (i: number) => `bce-route-flow-${i}`;
export const FLOW_LAYER_IDS = Array.from({ length: FLOW_PHASES }, (_, i) => flowLayerId(i));
const STEP_MS = 100;
export const IDLE_MS = 8000;

/** Dash 3 + gap 4 (in line widths), shifted forward along the line by `offset` (0–7). */
export function flowDashArray(offset: number): number[] {
  const o = ((offset % FLOW_PERIOD) + FLOW_PERIOD) % FLOW_PERIOD;
  return o <= 4 ? [0, o, 3, 4 - o] : [o - 4, 4, 7 - o, 0];
}
export const flowPhaseDash = (i: number) => flowDashArray((i * FLOW_PERIOD) / FLOW_PHASES);

type BatteryLike = { charging: boolean; level: number; addEventListener: (t: string, f: () => void) => void };

export class FlowAnimator {
  private enabled = false;
  private opacity = 0.9;
  private phase = 0;
  private shown = -1;
  private raf = 0;
  private last = 0;
  private activeUntil = 0;
  private bbox: [number, number, number, number] | null = null;
  private lowPower = false;
  private readonly reducedMotion: boolean;
  private readonly unsubs: Array<() => void> = [];

  constructor(private readonly map: MlMap) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) this.lowPower = true;
    const getBattery = (navigator as unknown as { getBattery?: () => Promise<BatteryLike> }).getBattery;
    getBattery?.call(navigator).then((b) => {
      const update = () => {
        this.lowPower = !!conn?.saveData || (!b.charging && b.level <= 0.2);
        this.kick();
      };
      b.addEventListener('chargingchange', update);
      b.addEventListener('levelchange', update);
      update();
    }, () => undefined);

    const wake = () => this.poke();
    for (const ev of ['mousedown', 'touchstart', 'wheel', 'movestart', 'moveend'] as const) {
      this.map.on(ev, wake);
      this.unsubs.push(() => this.map.off(ev, wake));
    }
    // pointer movement over the map counts as "looking at it"; throttled by poke()
    const canvas = this.map.getCanvasContainer();
    canvas.addEventListener('pointermove', wake, { passive: true });
    this.unsubs.push(() => canvas.removeEventListener('pointermove', wake));
    const onVis = () => (document.hidden ? this.stop() : this.kick());
    document.addEventListener('visibilitychange', onVis);
    this.unsubs.push(() => document.removeEventListener('visibilitychange', onVis));
  }

  /** Route geometry bounds, for the off-screen check; null = no route. */
  setRoute(bbox: [number, number, number, number] | null) {
    this.bbox = bbox;
    this.poke();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.shown = -1;
    this.render();
    this.poke();
  }

  setOpacity(v: number) {
    if (v === this.opacity) return;
    this.opacity = v;
    this.shown = -1;
    this.render();
  }

  /** Layers were re-created (basemap switch): draw the current phase again. */
  refresh() {
    this.shown = -1;
    this.render();
    this.kick();
  }

  /** The user is interacting: keep (or start) animating for IDLE_MS. */
  poke() {
    const now = performance.now();
    // cheap enough for pointermove: only a timestamp unless the loop needs restarting
    this.activeUntil = now + IDLE_MS;
    this.kick();
  }

  /** For tests and diagnostics. */
  get running() {
    return this.raf !== 0;
  }

  destroy() {
    this.stop();
    this.unsubs.forEach((f) => f());
  }

  private canAnimate() {
    return this.enabled && !!this.bbox && !this.reducedMotion && !this.lowPower && !document.hidden && this.onScreen();
  }

  private onScreen() {
    if (!this.bbox) return false;
    const b = this.map.getBounds();
    const [w, s, e, n] = this.bbox;
    return !(e < b.getWest() || w > b.getEast() || n < b.getSouth() || s > b.getNorth());
  }

  private kick() {
    if (this.raf || !this.canAnimate() || performance.now() > this.activeUntil) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick = (t: number) => {
    this.raf = 0;
    if (!this.canAnimate() || performance.now() > this.activeUntil) return; // freeze on the current phase
    if (t - this.last >= STEP_MS) {
      this.last = t;
      this.phase = (this.phase + 1) % FLOW_PHASES;
      this.render();
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Only the layers whose opacity changes are touched (paint-only, no re-layout). */
  private render() {
    if (!this.map.getLayer(flowLayerId(0))) return;
    const target = this.enabled ? this.phase : -1;
    if (this.shown === target && target !== -1) return;
    for (let i = 0; i < FLOW_PHASES; i++) {
      const want = i === target ? this.opacity : 0;
      if (this.shown === -1 || i === this.shown || i === target) this.map.setPaintProperty(flowLayerId(i), 'line-opacity', want);
    }
    this.shown = target;
  }
}

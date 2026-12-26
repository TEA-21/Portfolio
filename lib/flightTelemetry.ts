/**
 * lib/flightTelemetry.ts
 *
 * Shared zero-re-render 3D flight camera telemetry engine.
 * Synchronizes the WebGL2 starfield/black-hole fly-through, CSS-3D floating stations
 * (Hero, Staggered Bio + Portrait, Footer), and the Three.js 3D Solar System camera
 * to a single unified Z-axis trajectory driven by native scrolling.
 */

export interface FlightTelemetryState {
  /** Instantaneous normalized native scroll progress [0..1] */
  rawProgress: number;
  /** Frame-rate-independent exponentially damped scroll progress [0..1] */
  progress: number;
  /** Unified 3D world camera Z coordinate [0 -> -105] */
  cameraZ: number;
  /** Subtle lateral S-curve camera banking [-1.5..1.5] */
  bankX: number;
  /** Subtle vertical horizon pitch drift [-0.8..0.8] */
  bankY: number;
  /** Smoothed instantaneous forward travel speed (drives radial warp streaks) */
  velocity: number;
  /** Normalized cursor position in [-1..1] (0 = center) */
  targetPointerX: number;
  targetPointerY: number;
  pointerX: number;
  pointerY: number;
  /** Accessibility flag synced with prefers-reduced-motion */
  reducedMotion: boolean;
  /** True when the flight controller loop is actively ticking */
  isMounted: boolean;
  /** True once CosmicBackground WebGL2 canvas has painted its first frame (or fallback active) */
  cosmicBgReady: boolean;
  /** True once PlanetarySolarSystem shaders & warmup draw have completed */
  solarReady: boolean;
}

export const STATION_Z = {
  HERO: 0,
  BLACK_HOLE: -24,
  BIO_COPY: -53,
  BIO_PORTRAIT: -60,
  SOLAR_SYSTEM: -105,
} as const;

export const FLIGHT_STOPS = {
  HERO: 0.0,
  BLACK_HOLE: 0.24,
  BIO_FOCUS: 0.50,
  SOLAR_ARRIVAL: 0.94,
} as const;

export const flightTelemetry: FlightTelemetryState = {
  rawProgress: 0,
  progress: 0,
  cameraZ: 0,
  bankX: 0,
  bankY: 0,
  velocity: 0,
  targetPointerX: 0,
  targetPointerY: 0,
  pointerX: 0,
  pointerY: 0,
  reducedMotion: false,
  isMounted: false,
  cosmicBgReady: false,
  solarReady: false,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Piecewise smooth Z-axis flight curve with generous reading/exploring dwell plateaus:
 * - 0.00 -> 0.16: Depart Hero (z: 0 -> -14)
 * - 0.16 -> 0.36: Accelerate & punch through Relativistic Black Hole (z: -14 -> -44)
 * - 0.36 -> 0.44: Glide into Bio focal depth (z: -44 -> -52.5)
 * - 0.44 -> 0.58: Calm Bio reading dwell plateau (z: -52.5 -> -56.2)
 * - 0.58 -> 0.72: Sweep past Bio & Portrait edges (z: -56.2 -> -78)
 * - 0.72 -> 0.90: Approach live 3D Planetary Solar System (z: -78 -> -103.5)
 * - 0.90 -> 1.00: Orbital arrival dwell & Footer reveal (z: -103.5 -> -105)
 */
export function mapProgressToCameraZ(p: number): number {
  const t = clamp(p, 0, 1);

  const knotsP = [0.0, 0.16, 0.25, 0.36, 0.44, 0.58, 0.72, 0.90, 1.0];
  const knotsZ = [0.0, -14.0, -24.0, -44.0, -52.5, -56.2, -78.0, -103.5, -105.0];

  for (let i = 0; i < knotsP.length - 1; i++) {
    const p0 = knotsP[i];
    const p1 = knotsP[i + 1];
    if (t <= p1) {
      const localT = (t - p0) / (p1 - p0);
      // Blend linear + smoothstep so segment transitions feel fluid with zero hard corners
      const eased = localT * 0.55 + smoothstep(0, 1, localT) * 0.45;
      return knotsZ[i] + (knotsZ[i + 1] - knotsZ[i]) * eased;
    }
  }
  return -105.0;
}

/**
 * Computes normalized Solar System approach progress [0..1] from unified flight progress.
 * Begins emerging smoothly as Bio sweeps behind the camera (p = 0.65) and settles at p = 0.92.
 */
export function getSolarApproachProgress(p: number): number {
  return smoothstep(0.65, 0.92, p);
}

/**
 * Programmatically glides the native scroll runway to any normalized flight progress [0..1].
 */
export function scrollToFlightProgress(targetProgress: number, behavior: ScrollBehavior = "smooth"): void {
  if (typeof window === "undefined") return;
  const maxScroll = Math.max(
    document.documentElement.scrollHeight - window.innerHeight,
    1
  );
  const clamped = clamp(targetProgress, 0, 1);
  window.scrollTo({
    top: clamped * maxScroll,
    behavior,
  });
}

type FlightSubscriber = (state: FlightTelemetryState) => void;
const subscribers = new Set<FlightSubscriber>();

/**
 * Subscribe to telemetry ticks (eliminates duplicate rAF polling loops).
 */
export function subscribeFlightTelemetry(fn: FlightSubscriber): () => void {
  subscribers.add(fn);
  fn(flightTelemetry);
  return () => {
    subscribers.delete(fn);
  };
}

/**
 * Returns true when scroll damping, velocity, and pointer parallax have settled.
 */
export function isFlightTelemetrySettled(): boolean {
  return (
    Math.abs(flightTelemetry.rawProgress - flightTelemetry.progress) < 0.0004 &&
    flightTelemetry.velocity < 0.002 &&
    Math.abs(flightTelemetry.targetPointerX - flightTelemetry.pointerX) < 0.0005 &&
    Math.abs(flightTelemetry.targetPointerY - flightTelemetry.pointerY) < 0.0005
  );
}

/**
 * Advances the damped flight camera state by `dt` seconds.
 * Called once per animation frame by the top-level 3D Flight Stage orchestrator.
 */
export function stepFlightTelemetry(dt: number): void {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
  const prevProgress = flightTelemetry.progress;

  // Responsive yet weighty camera damping
  const scrollAlpha = flightTelemetry.reducedMotion
    ? 1.0
    : 1.0 - Math.exp(-8.5 * safeDt);
  const pointerAlpha = 1.0 - Math.exp(-7.0 * safeDt);

  flightTelemetry.progress +=
    (flightTelemetry.rawProgress - flightTelemetry.progress) * scrollAlpha;

  if (Math.abs(flightTelemetry.rawProgress - flightTelemetry.progress) < 0.0004) {
    flightTelemetry.progress = flightTelemetry.rawProgress;
  }

  flightTelemetry.pointerX +=
    (flightTelemetry.targetPointerX - flightTelemetry.pointerX) * pointerAlpha;
  if (Math.abs(flightTelemetry.targetPointerX - flightTelemetry.pointerX) < 0.0005) {
    flightTelemetry.pointerX = flightTelemetry.targetPointerX;
  }

  flightTelemetry.pointerY +=
    (flightTelemetry.targetPointerY - flightTelemetry.pointerY) * pointerAlpha;
  if (Math.abs(flightTelemetry.targetPointerY - flightTelemetry.pointerY) < 0.0005) {
    flightTelemetry.pointerY = flightTelemetry.targetPointerY;
  }

  const instVelocity = Math.abs(flightTelemetry.progress - prevProgress) / safeDt;
  const velAlpha = 1.0 - Math.exp(-6.0 * safeDt);
  const targetVel = flightTelemetry.reducedMotion ? 0 : Math.min(instVelocity * 1.45, 1.5);
  flightTelemetry.velocity += (targetVel - flightTelemetry.velocity) * velAlpha;
  if (flightTelemetry.velocity < 0.002 && targetVel === 0) {
    flightTelemetry.velocity = 0;
  }

  flightTelemetry.cameraZ = mapProgressToCameraZ(flightTelemetry.progress);

  if (flightTelemetry.reducedMotion) {
    flightTelemetry.bankX = 0;
    flightTelemetry.bankY = 0;
  } else {
    const p = flightTelemetry.progress;
    // Gentle S-curve cinematic banking peaking during transit corridors, settling near 0 at stations
    const transitEnvelope = Math.sin(p * Math.PI);
    flightTelemetry.bankX = Math.sin(p * Math.PI * 2.0) * 1.15 * transitEnvelope;
    flightTelemetry.bankY = Math.sin(p * Math.PI * 3.0) * 0.45 * transitEnvelope;
  }

  subscribers.forEach((fn) => fn(flightTelemetry));
}

"use client";

/**
 * components/canvas/PlanetarySolarSystem.tsx
 *
 * Photorealistic Sci-Fi Cinema 3D Hierarchical Solar System Engine (60 FPS Balanced):
 * - 4-Layer Central Supernova Sun: convective solar granulation + sunspots + Eddington limb
 *   darkening, chromospheric prominence flare arches, feathered BackSide volumetric corona,
 *   and camera-aligned optical glow halo with understated 6-point JWST diffraction spikes.
 * - 5 Distinct Topic Planets with varied scales, authentic axial tilts, analytic surface bump
 *   relief, Mie/Rayleigh twilight terminators, volcanic nightglow rifts, oceanic night-side
 *   city lights + independent drifting cloud shell, crystalline polar auroras, and multi-band
 *   Saturnian/icy ring systems with soft-penumbra planetary shadows.
 * - 12 Project Moons across 4 procedural tangent-space normal-mapped biomes (Lunar Basalt,
 *   Cryo-Europa Ice, Sulfur Volcanic Io, Hazy Titan) with parent planetshine & real-time
 *   planetary eclipse shadow cones.
 * - GPU-driven comet-tapered orbital wakes & Keplerian interplanetary ecliptic space dust.
 * - Zero per-frame allocations, clean WebGL disposal, and GPU-composited projected DOM labels.
 */

import React, { useRef, useMemo, useEffect, useState, useCallback } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { ALL_PROJECTS } from "@/lib/projects";
import { playHoverSound, playSelectSound, playTransitionSound } from "@/lib/audio";
import { usePortfolioStore, usePortfolioStoreApi } from "@/lib/store";
import { flightTelemetry, getSolarApproachProgress } from "@/lib/flightTelemetry";
import { createMoonBiomeAtlas } from "./solar/celestialTextures";
import { computeLabelVisibility, type LabelCandidate, type ScreenOccluder } from "./solar/labelLayout";
import {
  SOLAR_CORE_VERTEX,
  SOLAR_CORE_FRAGMENT,
  SOLAR_CORONA_VERTEX,
  SOLAR_CORONA_FRAGMENT,
  SOLAR_FLARE_VERTEX,
  SOLAR_FLARE_FRAGMENT,
  SOLAR_HALO_VERTEX,
  SOLAR_HALO_FRAGMENT,
  PLANET_VERTEX,
  PLANET_FRAGMENT,
  PLANET_CLOUDS_VERTEX,
  PLANET_CLOUDS_FRAGMENT,
  ATMOSPHERE_VERTEX,
  ATMOSPHERE_FRAGMENT,
  RING_VERTEX,
  RING_FRAGMENT,
  MOON_VERTEX,
  MOON_FRAGMENT,
  ORBIT_WAKE_VERTEX,
  ORBIT_WAKE_FRAGMENT,
  ECLIPTIC_DUST_VERTEX,
  ECLIPTIC_DUST_FRAGMENT,
} from "./solar/celestialShaders";

// ---------------------------------------------------------------------------
// 1. Celestial Configuration & Archetype Definitions
// ---------------------------------------------------------------------------

export interface TopicSystemConfig {
  id: string;
  name: string;
  colorHex: string;
  sunsetHex: string;
  orbitRadius: number;
  orbitSpeed: number;
  phase: number;
  planetType: number; // 0: Jovian, 1: Volcanic, 2: Saturnian Gold, 3: Oceanic Terra, 4: Crystalline Ice
  radius: number;
  axialTilt: number; // radians
  axialRoll: number; // radians
  spinSpeed: number;
  hasRing?: boolean;
  ringStyle?: number; // 0: Golden Saturnian, 1: Crystalline Ice
  hasCloudLayer?: boolean;
}

export const TOPIC_SYSTEMS: TopicSystemConfig[] = [
  {
    id: "ai-agentic",
    name: "AI & ML",
    colorHex: "#8b5cf6",
    sunsetHex: "#d8b4fe",
    orbitRadius: 9.6,
    orbitSpeed: 0.09,
    phase: 0,
    planetType: 0,
    radius: 1.04,
    axialTilt: 0.14,
    axialRoll: 0.06,
    spinSpeed: 0.18,
  },
  {
    id: "systems-optimization",
    name: "Systems",
    colorHex: "#f43f5e",
    sunsetHex: "#fb923c",
    orbitRadius: 12.6,
    orbitSpeed: 0.09,
    phase: (2 * Math.PI) / 5,
    planetType: 1,
    radius: 0.74,
    axialTilt: 0.20,
    axialRoll: -0.10,
    spinSpeed: 0.12,
  },
  {
    id: "fullstack-web",
    name: "Web Platforms",
    colorHex: "#fbbf24",
    sunsetHex: "#fde68a",
    orbitRadius: 10.6,
    orbitSpeed: 0.09,
    phase: (4 * Math.PI) / 5,
    planetType: 2,
    radius: 0.94,
    axialTilt: 0.42,
    axialRoll: 0.14,
    spinSpeed: 0.20,
    hasRing: true,
    ringStyle: 0,
  },
  {
    id: "cybersecurity-privacy",
    name: "Zero-Trust",
    colorHex: "#10b981",
    sunsetHex: "#fdba74",
    orbitRadius: 13.6,
    orbitSpeed: 0.09,
    phase: (6 * Math.PI) / 5,
    planetType: 3,
    radius: 0.82,
    axialTilt: 0.36,
    axialRoll: -0.08,
    spinSpeed: 0.15,
    hasCloudLayer: true,
  },
  {
    id: "computer-vision",
    name: "Applied Vision",
    colorHex: "#6366f1",
    sunsetHex: "#93c5fd",
    orbitRadius: 11.6,
    orbitSpeed: 0.09,
    phase: (8 * Math.PI) / 5,
    planetType: 4,
    radius: 0.86,
    axialTilt: 0.49,
    axialRoll: 0.16,
    spinSpeed: 0.16,
    hasRing: true,
    ringStyle: 1,
  },
];

export interface ProjectMoonConfig {
  id: string;
  name: string;
  parentHubId: string;
  orbitRadius: number;
  orbitSpeed: number;
  inclination: number;
  phase: number;
  radius: number;
  biome: number; // 0: Lunar Basalt, 1: Cryo-Europa Ice, 2: Sulfur Volcanic Io, 3: Hazy Titan
  spinSpeed: number;
  iconBadge: string;
  miniTags: string[];
}

export const PROJECT_MOONS: ProjectMoonConfig[] = [
  // AI & ML (Parent: ai-agentic, Color: Nebula Violet)
  { id: "teachercopilot",    name: "TeacherCopilot",        parentHubId: "ai-agentic",            orbitRadius: 2.25, orbitSpeed: 0.65, inclination: 0.15,  phase: 0.2, radius: 0.30, biome: 1, spinSpeed: 0.34, iconBadge: "AI",  miniTags: ["Next.js", "GPT"] },
  { id: "parleylab",         name: "ParleyLab",             parentHubId: "ai-agentic",            orbitRadius: 3.05, orbitSpeed: 0.50, inclination: -0.15, phase: 2.3, radius: 0.37, biome: 3, spinSpeed: 0.24, iconBadge: "RL",  miniTags: ["PPO", "FastAPI"] },
  { id: "local-llm",         name: "Colibri MoE",           parentHubId: "ai-agentic",            orbitRadius: 3.85, orbitSpeed: 0.38, inclination: 0.20,  phase: 4.4, radius: 0.33, biome: 0, spinSpeed: 0.29, iconBadge: "C++", miniTags: ["Qwen27B", "NVMe"] },

  // Systems (Parent: systems-optimization, Color: Cosmic Crimson)
  { id: "shadowos",          name: "ShadowOS",              parentHubId: "systems-optimization",  orbitRadius: 2.30, orbitSpeed: 0.60, inclination: 0.22,  phase: 0.5, radius: 0.36, biome: 2, spinSpeed: 0.32, iconBadge: "RS",  miniTags: ["MicroVM", "MCP"] },
  { id: "projectparrot",     name: "Project Parrot",        parentHubId: "systems-optimization",  orbitRadius: 3.30, orbitSpeed: 0.42, inclination: -0.20, phase: 3.5, radius: 0.28, biome: 0, spinSpeed: 0.26, iconBadge: "C",   miniTags: ["ESP32", "SLM"] },

  // Web Platforms (Parent: fullstack-web, Color: Starlight Gold — moons clear outer golden ring)
  { id: "mpmc-project",      name: "Edge-AI Smart Parking", parentHubId: "fullstack-web",         orbitRadius: 2.55, orbitSpeed: 0.56, inclination: 0.14,  phase: 1.5, radius: 0.35, biome: 3, spinSpeed: 0.28, iconBadge: "PY",  miniTags: ["YOLOv8", "Li-Fi"] },
  { id: "aela-security",     name: "AELA Cloud Security",   parentHubId: "fullstack-web",         orbitRadius: 3.50, orbitSpeed: 0.42, inclination: -0.18, phase: 4.0, radius: 0.30, biome: 1, spinSpeed: 0.31, iconBadge: "AWS", miniTags: ["IAM JIT", "LSTM"] },

  // Security (Parent: cybersecurity-privacy, Color: Celestial Emerald)
  { id: "civicguard",        name: "CivicGuard",            parentHubId: "cybersecurity-privacy", orbitRadius: 2.18, orbitSpeed: 0.65, inclination: -0.15, phase: 0.8, radius: 0.34, biome: 0, spinSpeed: 0.27, iconBadge: "ZK",  miniTags: ["WebAuthn", "WASM"] },
  { id: "zerotrust-finance", name: "ZeroTrust Finance",     parentHubId: "cybersecurity-privacy", orbitRadius: 2.98, orbitSpeed: 0.48, inclination: 0.20,  phase: 2.9, radius: 0.31, biome: 1, spinSpeed: 0.35, iconBadge: "FL",  miniTags: ["Flutter", "Prisma"] },
  { id: "privguardweb",      name: "PrivGuard Web",         parentHubId: "cybersecurity-privacy", orbitRadius: 3.78, orbitSpeed: 0.36, inclination: -0.12, phase: 4.8, radius: 0.27, biome: 2, spinSpeed: 0.25, iconBadge: "JS",  miniTags: ["CORS", "Audit"] },

  // Applied Vision (Parent: computer-vision, Color: Pulsar Indigo — moons clear ice ring)
  { id: "dryaf",             name: "DryAF Oasis",           parentHubId: "computer-vision",       orbitRadius: 2.38, orbitSpeed: 0.58, inclination: 0.18,  phase: 0.9, radius: 0.35, biome: 1, spinSpeed: 0.30, iconBadge: "CV",  miniTags: ["Canvas CV", "Live"] },
  { id: "mrz-read",          name: "MRZ Read",              parentHubId: "computer-vision",       orbitRadius: 3.38, orbitSpeed: 0.44, inclination: -0.16, phase: 3.7, radius: 0.30, biome: 3, spinSpeed: 0.24, iconBadge: "OCR", miniTags: ["OpenCV", "OMR"] },
];

// Pre-grouped moons by parent hub so JSX never filters arrays on render
const MOONS_BY_HUB: Record<string, ProjectMoonConfig[]> = TOPIC_SYSTEMS.reduce(
  (acc, hub) => {
    acc[hub.id] = PROJECT_MOONS.filter((m) => m.parentHubId === hub.id);
    return acc;
  },
  {} as Record<string, ProjectMoonConfig[]>
);

const HUB_MAP: Record<string, TopicSystemConfig> = TOPIC_SYSTEMS.reduce(
  (acc, hub) => {
    acc[hub.id] = hub;
    return acc;
  },
  {} as Record<string, TopicSystemConfig>
);

// Reusable module-level vectors to eliminate per-frame allocations
const _tourTargetVec = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _approachTargetVec = new THREE.Vector3();

// ---------------------------------------------------------------------------
// 2. Procedural Geometry Helpers (Orbits with Wake Angle, Solar Flares, Ecliptic Dust)
// ---------------------------------------------------------------------------

function createOrbitWakeGeometry(
  radius: number,
  inclination: number,
  segments: number
): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 3);
  const angles = new Float32Array(segments + 1);
  const sinInc = Math.sin(inclination);
  const cosInc = Math.cos(inclination);

  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const sinT = Math.sin(theta);
    positions[i * 3] = radius * Math.cos(theta);
    positions[i * 3 + 1] = radius * sinT * sinInc;
    positions[i * 3 + 2] = radius * sinT * cosInc;
    angles[i] = theta;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("a_angle", new THREE.BufferAttribute(angles, 1));
  return geom;
}

// Builds curved magnetic plasma prominence arches rising gently from active solar latitudes
function createSolarProminenceGeometries(sunRadius: number): Array<{ geom: THREE.TubeGeometry; phase: number }> {
  const specs = [
    { lat: 0.32, lon: 0.45, span: 0.50, height: 0.22, tilt: 0.20, thickness: 0.021, phase: 0.0 },
    { lat: -0.26, lon: 2.15, span: 0.44, height: 0.18, tilt: -0.24, thickness: 0.018, phase: 0.22 },
    { lat: 0.42, lon: 3.70, span: 0.54, height: 0.24, tilt: 0.16, thickness: 0.022, phase: 0.48 },
    { lat: -0.36, lon: 5.05, span: 0.40, height: 0.16, tilt: 0.28, thickness: 0.016, phase: 0.73 },
    { lat: 0.12, lon: 1.32, span: 0.38, height: 0.14, tilt: -0.16, thickness: 0.015, phase: 0.91 },
  ];

  const toSphere = (lat: number, lon: number, r: number) =>
    new THREE.Vector3(
      r * Math.cos(lat) * Math.cos(lon),
      r * Math.sin(lat),
      r * Math.cos(lat) * Math.sin(lon)
    );

  return specs.map((s) => {
    const p0 = toSphere(s.lat - s.tilt * 0.25, s.lon - s.span * 0.5, sunRadius * 0.96);
    const p1 = toSphere(s.lat + s.tilt * 0.15, s.lon - s.span * 0.24, sunRadius + s.height * 0.76);
    const p2 = toSphere(s.lat + s.tilt * 0.28, s.lon, sunRadius + s.height);
    const p3 = toSphere(s.lat + s.tilt * 0.10, s.lon + s.span * 0.24, sunRadius + s.height * 0.74);
    const p4 = toSphere(s.lat - s.tilt * 0.22, s.lon + s.span * 0.5, sunRadius * 0.96);

    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4]);
    const geom = new THREE.TubeGeometry(curve, 28, s.thickness, 8, false);
    return { geom, phase: s.phase };
  });
}

// Builds a single GPU-animated Keplerian ecliptic space dust & outer micro-asteroid cloud
function createEclipticDustGeometry(count: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3);
  const orbitRadius = new Float32Array(count);
  const angle = new Float32Array(count);
  const speed = new Float32Array(count);
  const height = new Float32Array(count);
  const size = new Float32Array(count);
  const seed = new Float32Array(count);

  let s = 88421;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    // 55% dispersed across planetary ecliptic, 45% subtle outer Kuiper/asteroid ring
    const isOuterBelt = i >= count * 0.55;
    const r = isOuterBelt
      ? 14.8 + rand() * 4.8 + (rand() - 0.5) * 0.8
      : 3.8 + rand() * 11.4;
    const th = rand() * Math.PI * 2;
    const ySpread = isOuterBelt ? 1.15 : 0.72;
    const y = (rand() + rand() - 1.0) * ySpread;

    positions[i * 3] = r * Math.cos(th);
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = r * Math.sin(th);

    orbitRadius[i] = r;
    angle[i] = th;
    // Keplerian differential speed (inner dust drifts gently faster than outer belt)
    speed[i] = (0.34 / Math.pow(r, 0.72)) * (0.85 + rand() * 0.35);
    height[i] = y;
    size[i] = isOuterBelt ? 0.85 + rand() * 1.45 : 0.65 + rand() * 1.15;
    seed[i] = rand();
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("a_orbitRadius", new THREE.BufferAttribute(orbitRadius, 1));
  geom.setAttribute("a_angle", new THREE.BufferAttribute(angle, 1));
  geom.setAttribute("a_speed", new THREE.BufferAttribute(speed, 1));
  geom.setAttribute("a_height", new THREE.BufferAttribute(height, 1));
  geom.setAttribute("a_size", new THREE.BufferAttribute(size, 1));
  geom.setAttribute("a_seed", new THREE.BufferAttribute(seed, 1));
  return geom;
}

// Inspect an existing WebGL context for software renderers (avoids creating a throwaway probe context)
function isSoftwareWebGLContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? "");
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 3. Consolidated SolarScene Orchestrator (Single Tick + Reused GPU Objects)
// ---------------------------------------------------------------------------

interface SolarSceneProps {
  speedMultiplier: number;
  isSoftwareGl: boolean;
  hoveredHubRef: React.MutableRefObject<string | null>;
  hoveredProjectRef: React.MutableRefObject<string | null>;
  setHoveredHubId: (id: string | null) => void;
  setHoveredProjectId: (id: string | null) => void;
  onSelectProject: (id: string) => void;
  labelRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
}

const SolarScene = React.memo(function SolarScene({
  speedMultiplier,
  isSoftwareGl,
  hoveredHubRef,
  hoveredProjectRef,
  setHoveredHubId,
  setHoveredProjectId,
  onSelectProject,
  labelRefs,
}: SolarSceneProps) {
  const { gl, scene, camera } = useThree();
  const sunGroupRef = useRef<THREE.Group>(null);
  const coronaMeshRef = useRef<THREE.Mesh>(null);
  const solarHaloRef = useRef<THREE.Mesh>(null);
  const topicRefs = useRef<Record<string, THREE.Group | null>>({});
  const planetMeshRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const cloudMeshRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const moonRefs = useRef<Record<string, THREE.Group | null>>({});
  const moonMeshRefs = useRef<Record<string, THREE.Mesh | null>>({});

  // Keep speed mirrored in ref so the consolidated loop stays allocation-free
  const speedRef = useRef(speedMultiplier);
  speedRef.current = speedMultiplier;

  // Accumulated simulation time prevents sudden jumps across speed changes
  const simTimeRef = useRef(0);
  const visualTimeRef = useRef(0);

  // Shared GPU geometries, procedural 4-biome moon atlas & ecliptic dust (created once, disposed cleanly)
  const sharedResources = useMemo(() => {
    const sunCoreGeo = new THREE.SphereGeometry(1.64, 48, 48);
    const sunCoronaGeo = new THREE.SphereGeometry(2.58, 40, 40);
    const sunHaloGeo = new THREE.PlaneGeometry(12.6, 12.6);
    const sunFlares = createSolarProminenceGeometries(1.64);
    const unitPlanetGeo = new THREE.SphereGeometry(1.0, 44, 44);
    const unitCloudGeo = new THREE.SphereGeometry(1.0, 36, 36);
    const unitAtmosphereGeo = new THREE.SphereGeometry(1.0, 36, 36);
    const unitRingGeo = new THREE.RingGeometry(1.18, 2.18, 96);
    const unitMoonGeo = new THREE.SphereGeometry(1.0, 28, 28);
    const moonAtlas = createMoonBiomeAtlas();
    const eclipticDustGeo = createEclipticDustGeometry(560);

    return {
      sunCoreGeo,
      sunCoronaGeo,
      sunHaloGeo,
      sunFlares,
      unitPlanetGeo,
      unitCloudGeo,
      unitAtmosphereGeo,
      unitRingGeo,
      unitMoonGeo,
      moonAtlas,
      eclipticDustGeo,
    };
  }, []);

  // Sun & ecliptic dust shader uniforms
  const sunUniforms = useMemo(
    () => ({
      core: {
        u_time: { value: 0 },
        u_motion: { value: 1 },
      },
      corona: {
        u_time: { value: 0 },
        u_motion: { value: 1 },
      },
      halo: {
        u_time: { value: 0 },
        u_motion: { value: 1 },
      },
      flares: sharedResources.sunFlares.map((f) => ({
        u_time: { value: 0 },
        u_phase: { value: f.phase },
        u_motion: { value: 1 },
      })),
      dust: {
        u_time: { value: 0 },
        u_motion: { value: 1 },
        u_dpr: { value: 1 },
      },
    }),
    [sharedResources.sunFlares]
  );

  // Per-planet shader uniforms (memoized once, mutated in-place in consolidated useFrame)
  const planetUniformsMap = useMemo(() => {
    const map: Record<
      string,
      {
        surface: {
          u_time: { value: number };
          u_motion: { value: number };
          u_color: { value: THREE.Color };
          u_type: { value: number };
          u_hover: { value: number };
          u_planetWorldPos: { value: THREE.Vector3 };
        };
        clouds: {
          u_time: { value: number };
          u_motion: { value: number };
          u_hover: { value: number };
          u_planetWorldPos: { value: THREE.Vector3 };
        };
        atmosphere: {
          u_color: { value: THREE.Color };
          u_sunsetColor: { value: THREE.Color };
          u_hover: { value: number };
          u_planetWorldPos: { value: THREE.Vector3 };
        };
        ring: {
          u_color: { value: THREE.Color };
          u_planetWorldPos: { value: THREE.Vector3 };
          u_planetRadius: { value: number };
          u_ringStyle: { value: number };
          u_hover: { value: number };
        };
      }
    > = {};

    TOPIC_SYSTEMS.forEach((hub) => {
      const sharedWorldPos = new THREE.Vector3(
        hub.orbitRadius * Math.cos(hub.phase),
        0,
        hub.orbitRadius * Math.sin(hub.phase)
      );
      const col = new THREE.Color(hub.colorHex);
      const sunsetCol = new THREE.Color(hub.sunsetHex);
      map[hub.id] = {
        surface: {
          u_time: { value: 0 },
          u_motion: { value: 1 },
          u_color: { value: col },
          u_type: { value: hub.planetType },
          u_hover: { value: 0 },
          u_planetWorldPos: { value: sharedWorldPos },
        },
        clouds: {
          u_time: { value: 0 },
          u_motion: { value: 1 },
          u_hover: { value: 0 },
          u_planetWorldPos: { value: sharedWorldPos },
        },
        atmosphere: {
          u_color: { value: col.clone() },
          u_sunsetColor: { value: sunsetCol },
          u_hover: { value: 0 },
          u_planetWorldPos: { value: sharedWorldPos },
        },
        ring: {
          u_color: { value: col.clone() },
          u_planetWorldPos: { value: sharedWorldPos },
          u_planetRadius: { value: hub.radius },
          u_ringStyle: { value: hub.ringStyle ?? 0 },
          u_hover: { value: 0 },
        },
      };
    });

    return map;
  }, []);

  // Per-moon shader uniforms (sharing the single 4-biome albedo + normal atlas)
  const moonUniformsMap = useMemo(() => {
    const map: Record<
      string,
      {
        u_albedoAtlas: { value: THREE.DataTexture };
        u_normalAtlas: { value: THREE.DataTexture };
        u_parentColor: { value: THREE.Color };
        u_parentWorldPos: { value: THREE.Vector3 };
        u_parentRadius: { value: number };
        u_moonWorldPos: { value: THREE.Vector3 };
        u_biome: { value: number };
        u_uvOffset: { value: number };
        u_hover: { value: number };
        u_time: { value: number };
      }
    > = {};

    PROJECT_MOONS.forEach((moon, idx) => {
      const parent = HUB_MAP[moon.parentHubId];
      const parentWorldPos = planetUniformsMap[moon.parentHubId].surface.u_planetWorldPos.value;
      map[moon.id] = {
        u_albedoAtlas: { value: sharedResources.moonAtlas.albedoAtlas },
        u_normalAtlas: { value: sharedResources.moonAtlas.normalAtlas },
        u_parentColor: { value: new THREE.Color(parent.colorHex) },
        u_parentWorldPos: { value: parentWorldPos },
        u_parentRadius: { value: parent.radius },
        u_moonWorldPos: { value: new THREE.Vector3(1, 0, 0) },
        u_biome: { value: moon.biome },
        u_uvOffset: { value: (idx * 0.29) % 1.0 },
        u_hover: { value: 0 },
        u_time: { value: 0 },
      };
    });

    return map;
  }, [sharedResources.moonAtlas, planetUniformsMap]);

  // Memoized tapered orbital wake Line objects (ZERO per-hover recreation/leaks!)
  const topicOrbitLines = useMemo(() => {
    return TOPIC_SYSTEMS.map((hub) => {
      const geom = createOrbitWakeGeometry(hub.orbitRadius, 0, 144);
      const uniforms = {
        u_color: { value: new THREE.Color(hub.colorHex) },
        u_bodyAngle: { value: hub.phase },
        u_baseOpacity: { value: 0.11 },
        u_wakeBoost: { value: 0.42 },
        u_wakeLength: { value: 1.15 },
      };
      const mat = new THREE.ShaderMaterial({
        vertexShader: ORBIT_WAKE_VERTEX,
        fragmentShader: ORBIT_WAKE_FRAGMENT,
        uniforms,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geom, mat);
      return { id: hub.id, line, geom, mat, uniforms };
    });
  }, []);

  const moonOrbitLinesByHub = useMemo(() => {
    const byHub: Record<
      string,
      Array<{
        id: string;
        line: THREE.Line;
        geom: THREE.BufferGeometry;
        mat: THREE.ShaderMaterial;
        uniforms: {
          u_color: { value: THREE.Color };
          u_bodyAngle: { value: number };
          u_baseOpacity: { value: number };
          u_wakeBoost: { value: number };
          u_wakeLength: { value: number };
        };
      }>
    > = {};

    TOPIC_SYSTEMS.forEach((hub) => {
      const moons = MOONS_BY_HUB[hub.id] || [];
      byHub[hub.id] = moons.map((moon) => {
        const geom = createOrbitWakeGeometry(moon.orbitRadius, moon.inclination, 84);
        const uniforms = {
          u_color: { value: new THREE.Color(hub.colorHex) },
          u_bodyAngle: { value: moon.phase },
          u_baseOpacity: { value: 0.10 },
          u_wakeBoost: { value: 0.45 },
          u_wakeLength: { value: 1.35 },
        };
        const mat = new THREE.ShaderMaterial({
          vertexShader: ORBIT_WAKE_VERTEX,
          fragmentShader: ORBIT_WAKE_FRAGMENT,
          uniforms,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const line = new THREE.Line(geom, mat);
        return { id: moon.id, line, geom, mat, uniforms };
      });
    });

    return byHub;
  }, []);

  // Pre-allocated screen-space label candidates, planet disc occluders, and damped layout state (zero per-frame allocations)
  const labelLayoutPool = useMemo(() => {
    const candidates: LabelCandidate[] = [];
    const candidateByKey: Record<string, LabelCandidate> = {};
    const smoothByKey: Record<string, { alpha: number; offsetY: number }> = {};
    const planetOccluders: ScreenOccluder[] = TOPIC_SYSTEMS.map(() => ({
      sx: 0,
      sy: 0,
      radiusPx: 32,
      ndcZ: 0,
    }));

    TOPIC_SYSTEMS.forEach((hub) => {
      const key = `hub:${hub.id}`;
      const item: LabelCandidate = {
        key,
        sx: 0,
        sy: 0,
        ndcZ: 0,
        halfW: Math.max(48, hub.name.length * 4.9 + 16),
        halfH: 15,
        priority: 2,
        edgeAlpha: 0,
        targetAlpha: 0,
        offsetY: 0,
      };
      candidates.push(item);
      candidateByKey[key] = item;
      smoothByKey[key] = { alpha: 1, offsetY: 0 };
    });

    PROJECT_MOONS.forEach((moon) => {
      const key = `moon:${moon.id}`;
      const item: LabelCandidate = {
        key,
        sx: 0,
        sy: 0,
        ndcZ: 0,
        halfW: Math.max(48, moon.name.length * 4.0 + 18),
        halfH: 20,
        priority: 1,
        edgeAlpha: 0,
        targetAlpha: 0,
        offsetY: 0,
      };
      candidates.push(item);
      candidateByKey[key] = item;
      smoothByKey[key] = { alpha: 1, offsetY: 0 };
    });

    return { candidates, candidateByKey, smoothByKey, planetOccluders };
  }, []);

  // Set initial orbital positions once on mount so planets appear in exact orbit immediately
  // without JSX position props overwriting live orbiting coordinates during hover re-renders.
  useEffect(() => {
    for (let i = 0; i < TOPIC_SYSTEMS.length; i++) {
      const hub = TOPIC_SYSTEMS[i];
      const px = hub.orbitRadius * Math.cos(hub.phase);
      const pz = hub.orbitRadius * Math.sin(hub.phase);
      const grp = topicRefs.current[hub.id];
      if (grp) grp.position.set(px, 0, pz);

      const moons = MOONS_BY_HUB[hub.id];
      for (let j = 0; j < moons.length; j++) {
        const moon = moons[j];
        const sinM = Math.sin(moon.phase);
        const lx = moon.orbitRadius * Math.cos(moon.phase);
        const ly = moon.orbitRadius * sinM * Math.sin(moon.inclination);
        const lz = moon.orbitRadius * sinM * Math.cos(moon.inclination);
        const moonGrp = moonRefs.current[moon.id];
        if (moonGrp) moonGrp.position.set(lx, ly, lz);
        moonUniformsMap[moon.id].u_moonWorldPos.value.set(px + lx, ly, pz + lz);
      }
    }
  }, [moonUniformsMap]);

  // Dispose all manually constructed Three.js resources cleanly on unmount
  useEffect(() => {
    return () => {
      sharedResources.sunCoreGeo.dispose();
      sharedResources.sunCoronaGeo.dispose();
      sharedResources.sunHaloGeo.dispose();
      sharedResources.sunFlares.forEach(({ geom }) => geom.dispose());
      sharedResources.unitPlanetGeo.dispose();
      sharedResources.unitCloudGeo.dispose();
      sharedResources.unitAtmosphereGeo.dispose();
      sharedResources.unitRingGeo.dispose();
      sharedResources.unitMoonGeo.dispose();
      sharedResources.moonAtlas.dispose();
      sharedResources.eclipticDustGeo.dispose();

      topicOrbitLines.forEach(({ geom, mat }) => {
        geom.dispose();
        mat.dispose();
      });

      Object.values(moonOrbitLinesByHub).forEach((list) => {
        list.forEach(({ geom, mat }) => {
          geom.dispose();
          mat.dispose();
        });
      });
    };
  }, [sharedResources, topicOrbitLines, moonOrbitLinesByHub]);

  // Pre-compile all mounted GLSL programs asynchronously after SolarScene meshes exist in scene
  useEffect(() => {
    const markSolarReady = () => {
      if (!flightTelemetry.solarReady) {
        flightTelemetry.solarReady = true;
        window.dispatchEvent(new CustomEvent("solar-system-ready"));
      }
    };

    if (isSoftwareGl) {
      markSolarReady();
      return;
    }

    let cancelled = false;
    let cancelIdle: (() => void) | null = null;

    const runCompile = () => {
      cancelIdle = null;
      if (cancelled) return;
      if (typeof gl.compileAsync === "function") {
        void gl
          .compileAsync(scene, camera)
          .then(() => {
            if (!cancelled) {
              // Single off-screen warmup draw uploads VBOs, textures/mipmaps & D3D11 PSOs
              gl.render(scene, camera);
              markSolarReady();
            }
          })
          .catch(() => {
            // Safe to ignore if WebGL context is lost or unmounted mid-compile
            markSolarReady();
          });
      } else {
        gl.compile(scene, camera);
        gl.render(scene, camera);
        markSolarReady();
      }
    };

    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = (
        window as Window & {
          requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
        }
      ).requestIdleCallback(runCompile, { timeout: 150 });
      cancelIdle = () =>
        (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(id);
    } else {
      const id = globalThis.setTimeout(runCompile, 16);
      cancelIdle = () => globalThis.clearTimeout(id);
    }

    return () => {
      cancelled = true;
      cancelIdle?.();
    };
  }, [gl, scene, camera, isSoftwareGl]);

  // Single consolidated, zero-allocation frame loop for the 3D scene AND GPU-only label projection
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const motionScale = flightTelemetry.reducedMotion ? 0.25 : 1.0;
    simTimeRef.current += dt * speedRef.current * motionScale;
    visualTimeRef.current += dt;

    const simT = simTimeRef.current;
    const visT = visualTimeRef.current;
    const damp = 1 - Math.exp(-10 * dt);
    const activeHub = hoveredHubRef.current;
    const activeProj = hoveredProjectRef.current;
    const { camera, size, gl } = state;
    const halfW = size.width * 0.5;
    const halfH = size.height * 0.5;
    const labels = labelRefs.current;

    const { candidates, candidateByKey, smoothByKey, planetOccluders } = labelLayoutPool;

    const isCompact = size.width < 640;
    const fovRad = ((camera as THREE.PerspectiveCamera).fov ?? 46) * (Math.PI / 180);
    const tanHalfFov = Math.tan(fovRad * 0.5);
    const sidePad = isCompact ? 6 : 24;
    const sideRamp = isCompact ? 18 : 36;

    const updateCandidateProjection = (
      key: string,
      wx: number,
      wy: number,
      wz: number,
      basePriority: number,
      isHovered: boolean,
      halfWVal: number,
      halfHVal: number
    ) => {
      const c = candidateByKey[key];
      if (!c) return;
      c.halfW = halfWVal;
      c.halfH = halfHVal;
      _projVec.set(wx, wy, wz).project(camera);
      if (_projVec.z > 1.0 || _projVec.z < -1.0) {
        c.edgeAlpha = 0;
        c.priority = basePriority;
        return;
      }
      const sx = (_projVec.x + 1.0) * halfW;
      const sy = (1.0 - _projVec.y) * halfH;

      // Smoothly fade projected labels before they collide with top header or bottom footer chrome
      const topFade = Math.min(Math.max((sy - (isCompact ? 76 : 88)) / 32, 0), 1);
      const bottomFade = Math.min(Math.max((size.height - (isCompact ? 116 : 64) - sy) / 30, 0), 1);
      const sideFade = Math.min(
        Math.min(Math.max((sx + sidePad) / sideRamp, 0), 1),
        Math.min(Math.max((size.width + sidePad - sx) / sideRamp, 0), 1)
      );
      const minX = halfWVal + 8;
      const maxX = size.width - halfWVal - 8;
      c.sx = minX <= maxX ? Math.min(Math.max(sx, minX), maxX) : halfW;
      c.sy = sy;
      c.ndcZ = _projVec.z;
      c.priority = isHovered ? 3 : basePriority;
      c.edgeAlpha = topFade * bottomFade * sideFade;
    };

    // 1. Update Central Supernova Sun (Core, Prominence Flares, Corona, Billboard Halo & Ecliptic Dust)
    sunUniforms.core.u_time.value = visT;
    sunUniforms.core.u_motion.value = motionScale;
    sunUniforms.corona.u_time.value = visT;
    sunUniforms.corona.u_motion.value = motionScale;
    sunUniforms.halo.u_time.value = visT;
    sunUniforms.halo.u_motion.value = motionScale;
    sunUniforms.dust.u_time.value = visT;
    sunUniforms.dust.u_motion.value = motionScale;
    sunUniforms.dust.u_dpr.value = gl.getPixelRatio();

    for (let f = 0; f < sunUniforms.flares.length; f++) {
      sunUniforms.flares[f].u_time.value = visT;
      sunUniforms.flares[f].u_motion.value = motionScale;
    }

    if (sunGroupRef.current) {
      sunGroupRef.current.rotation.y = visT * 0.065 * motionScale;
    }
    if (coronaMeshRef.current) {
      coronaMeshRef.current.rotation.z = -visT * 0.04 * motionScale;
      coronaMeshRef.current.rotation.y = visT * 0.025 * motionScale;
    }
    if (solarHaloRef.current) {
      solarHaloRef.current.quaternion.copy(camera.quaternion);
    }

    // Project Sun center once for solar disc occlusion checks
    _projVec.set(0, 0, 0).project(camera);
    const sunSx = (_projVec.x + 1.0) * halfW;
    const sunSy = (1.0 - _projVec.y) * halfH;
    const sunNdcZ = _projVec.z;

    // 2. Update Topic Planets, Clouds, Atmospheres, Rings, Tapered Wakes, Moons & Labels
    for (let i = 0; i < TOPIC_SYSTEMS.length; i++) {
      const hub = TOPIC_SYSTEMS[i];
      const theta = simT * hub.orbitSpeed + hub.phase;
      const px = hub.orbitRadius * Math.cos(theta);
      const pz = hub.orbitRadius * Math.sin(theta);

      const grp = topicRefs.current[hub.id];
      if (grp) {
        grp.position.set(px, 0, pz);
      }

      const planetMesh = planetMeshRefs.current[hub.id];
      if (planetMesh) {
        planetMesh.rotation.y = visT * hub.spinSpeed * motionScale;
      }

      const cloudMesh = cloudMeshRefs.current[hub.id];
      if (cloudMesh) {
        // Independent elevated cloud deck drifts subtly faster than planetary surface rotation
        cloudMesh.rotation.y = visT * (hub.spinSpeed + 0.042) * motionScale;
      }

      const isHubHovered = activeHub === hub.id;
      const pUniforms = planetUniformsMap[hub.id];
      pUniforms.surface.u_time.value = visT;
      pUniforms.surface.u_motion.value = motionScale;
      pUniforms.surface.u_planetWorldPos.value.set(px, 0, pz);
      pUniforms.clouds.u_time.value = visT;
      pUniforms.clouds.u_motion.value = motionScale;

      const targetHubHover = isHubHovered ? 1.0 : 0.0;
      const nextHover = pUniforms.surface.u_hover.value + (targetHubHover - pUniforms.surface.u_hover.value) * damp;
      pUniforms.surface.u_hover.value = nextHover;
      pUniforms.clouds.u_hover.value = nextHover;
      pUniforms.atmosphere.u_hover.value = nextHover;
      pUniforms.ring.u_hover.value = nextHover;

      // Update comet-tapered planet orbital wake
      const topicOrbit = topicOrbitLines[i];
      topicOrbit.uniforms.u_bodyAngle.value = theta;
      const targetBaseOp = isHubHovered ? 0.34 : 0.11;
      const targetWake = isHubHovered ? 0.92 : 0.44;
      topicOrbit.uniforms.u_baseOpacity.value += (targetBaseOp - topicOrbit.uniforms.u_baseOpacity.value) * damp;
      topicOrbit.uniforms.u_wakeBoost.value += (targetWake - topicOrbit.uniforms.u_wakeBoost.value) * damp;

      // Record perspective-accurate planet body screen disc for moon label occlusion
      _projVec.set(px, 0, pz).project(camera);
      const dxC = px - camera.position.x;
      const dyC = -camera.position.y;
      const dzC = pz - camera.position.z;
      const planetDist = Math.max(Math.sqrt(dxC * dxC + dyC * dyC + dzC * dzC), 1);
      planetOccluders[i].sx = (_projVec.x + 1.0) * halfW;
      planetOccluders[i].sy = (1.0 - _projVec.y) * halfH;
      planetOccluders[i].ndcZ = _projVec.z;
      planetOccluders[i].radiusPx = Math.min(
        46,
        Math.max(8, (hub.radius * 1.15 * halfH) / (planetDist * tanHalfFov))
      );

      updateCandidateProjection(
        `hub:${hub.id}`,
        px,
        hub.radius + 0.72,
        pz,
        2,
        isHubHovered,
        isCompact ? Math.max(30, hub.name.length * 3.4 + 8) : Math.max(48, hub.name.length * 4.9 + 16),
        isCompact ? 12 : 15
      );

      const moons = MOONS_BY_HUB[hub.id];
      const moonOrbits = moonOrbitLinesByHub[hub.id];
      for (let j = 0; j < moons.length; j++) {
        const moon = moons[j];
        const mTheta = simT * moon.orbitSpeed + moon.phase;
        const sinM = Math.sin(mTheta);
        const lx = moon.orbitRadius * Math.cos(mTheta);
        const ly = moon.orbitRadius * sinM * Math.sin(moon.inclination);
        const lz = moon.orbitRadius * sinM * Math.cos(moon.inclination);

        const moonGrp = moonRefs.current[moon.id];
        if (moonGrp) {
          moonGrp.position.set(lx, ly, lz);
        }

        const moonMesh = moonMeshRefs.current[moon.id];
        if (moonMesh) {
          moonMesh.rotation.y = visT * moon.spinSpeed * motionScale;
        }

        const isMoonHovered = activeProj === moon.id;
        const mUniforms = moonUniformsMap[moon.id];
        const mx = px + lx;
        const mz = pz + lz;
        mUniforms.u_moonWorldPos.value.set(mx, ly, mz);
        mUniforms.u_time.value = visT;
        const targetMoonHover = isMoonHovered ? 1.0 : 0.0;
        mUniforms.u_hover.value += (targetMoonHover - mUniforms.u_hover.value) * damp;

        // Update comet-tapered moon orbital wake
        const mOrbit = moonOrbits[j];
        mOrbit.uniforms.u_bodyAngle.value = mTheta;
        const targetMBaseOp = isMoonHovered ? 0.36 : isHubHovered ? 0.24 : 0.10;
        const targetMWake = isMoonHovered ? 0.95 : isHubHovered ? 0.72 : 0.44;
        mOrbit.uniforms.u_baseOpacity.value += (targetMBaseOp - mOrbit.uniforms.u_baseOpacity.value) * damp;
        mOrbit.uniforms.u_wakeBoost.value += (targetMWake - mOrbit.uniforms.u_wakeBoost.value) * damp;

        updateCandidateProjection(
          `moon:${moon.id}`,
          mx,
          ly + moon.radius + 0.34,
          mz,
          1,
          isMoonHovered,
          isCompact ? Math.max(34, moon.name.length * 3.3 + 12) : Math.max(48, moon.name.length * 4.0 + 18),
          isCompact ? 22 : 20
        );
      }
    }

    // 3. Resolve label occlusion & overlapping collisions, then apply damped DOM transforms
    const sunDist = Math.max(camera.position.length(), 1);
    const sunOcclusionRadiusPx = Math.min(
      72,
      Math.max(16, (1.55 * halfH) / (sunDist * tanHalfFov))
    );
    computeLabelVisibility(
      candidates,
      sunSx,
      sunSy,
      sunOcclusionRadiusPx,
      sunNdcZ,
      planetOccluders,
      isCompact
    );

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const el = labels[c.key];
      if (!el) continue;

      const smooth = smoothByKey[c.key];
      if (c.targetAlpha <= 0.05) {
        smooth.alpha = 0;
        if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
        continue;
      }
      if (smooth.alpha <= 0.02) {
        // Snap offsetY on appear so label never sweeps across a neighbor mid-transition
        smooth.offsetY = c.offsetY;
      }
      smooth.alpha += (c.targetAlpha - smooth.alpha) * damp;
      smooth.offsetY += (c.offsetY - smooth.offsetY) * damp;

      if (smooth.alpha <= 0.02) {
        if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
        continue;
      }
      if (el.style.visibility !== "visible") el.style.visibility = "visible";
      el.style.opacity = smooth.alpha >= 0.985 ? "1" : smooth.alpha.toFixed(2);
      el.style.transform = `translate3d(${c.sx.toFixed(1)}px, ${(c.sy + smooth.offsetY).toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  });

  return (
    <>
      {/* ── INTERPLANETARY ECLIPTIC SPACE DUST & MICRO-BELT (1 GPU Draw Call) ── */}
      <points geometry={sharedResources.eclipticDustGeo} frustumCulled={false}>
        <shaderMaterial
          vertexShader={ECLIPTIC_DUST_VERTEX}
          fragmentShader={ECLIPTIC_DUST_FRAGMENT}
          uniforms={sunUniforms.dust}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>

      {/* ── LEVEL 1: 4-LAYER CENTRAL SUPERNOVA SUN ── */}
      <group position={[0, 0, 0]}>
        {/* 1 & 2. Rotating Convective Photosphere + Chromospheric Prominence Flares */}
        <group ref={sunGroupRef}>
          <mesh geometry={sharedResources.sunCoreGeo}>
            <shaderMaterial
              vertexShader={SOLAR_CORE_VERTEX}
              fragmentShader={SOLAR_CORE_FRAGMENT}
              uniforms={sunUniforms.core}
            />
          </mesh>

          {sharedResources.sunFlares.map((flare, idx) => (
            <mesh key={`solar-flare-${idx}`} geometry={flare.geom}>
              <shaderMaterial
                vertexShader={SOLAR_FLARE_VERTEX}
                fragmentShader={SOLAR_FLARE_FRAGMENT}
                uniforms={sunUniforms.flares[idx]}
                transparent
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))}
        </group>

        {/* 3. Feathered BackSide Volumetric Corona */}
        <mesh ref={coronaMeshRef} geometry={sharedResources.sunCoronaGeo}>
          <shaderMaterial
            vertexShader={SOLAR_CORONA_VERTEX}
            fragmentShader={SOLAR_CORONA_FRAGMENT}
            uniforms={sunUniforms.corona}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.BackSide}
          />
        </mesh>

        {/* 4. Camera-Aligned Optical Glow Halo & Subtle 6-Point JWST Diffraction Spikes */}
        <mesh ref={solarHaloRef} geometry={sharedResources.sunHaloGeo}>
          <shaderMaterial
            vertexShader={SOLAR_HALO_VERTEX}
            fragmentShader={SOLAR_HALO_FRAGMENT}
            uniforms={sunUniforms.halo}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Primary Comet-Tapered Planetary Orbital Wakes */}
      {topicOrbitLines.map(({ id, line }) => (
        <primitive key={`orbit-track-${id}`} object={line} />
      ))}

      {/* ── LEVEL 2 & 3: TILTED TOPIC PLANETS & 4-BIOME PROJECT MOONS ── */}
      {TOPIC_SYSTEMS.map((hub) => {
        const pUniforms = planetUniformsMap[hub.id];
        const moons = MOONS_BY_HUB[hub.id];
        const moonOrbits = moonOrbitLinesByHub[hub.id];

        return (
          <group
            key={hub.id}
            ref={(el) => {
              topicRefs.current[hub.id] = el;
            }}
          >
            {/* Axially Tilted Planetary Assembly (Surface, Clouds, Atmosphere & Equatorial Rings) */}
            <group rotation={[hub.axialTilt, 0, hub.axialRoll]}>
              {/* 1. Procedural Bump-Shaded Planet Sphere */}
              <mesh
                ref={(el) => {
                  planetMeshRefs.current[hub.id] = el;
                }}
                geometry={sharedResources.unitPlanetGeo}
                scale={hub.radius}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  playHoverSound();
                  setHoveredHubId(hub.id);
                }}
                onPointerOut={() => setHoveredHubId(null)}
              >
                <shaderMaterial
                  vertexShader={PLANET_VERTEX}
                  fragmentShader={PLANET_FRAGMENT}
                  uniforms={pUniforms.surface}
                />
              </mesh>

              {/* 2. Independent Elevated Drifting Cloud Shell (Oceanic Cyber-Terra) */}
              {hub.hasCloudLayer && (
                <mesh
                  ref={(el) => {
                    cloudMeshRefs.current[hub.id] = el;
                  }}
                  geometry={sharedResources.unitCloudGeo}
                  scale={hub.radius * 1.032}
                >
                  <shaderMaterial
                    vertexShader={PLANET_CLOUDS_VERTEX}
                    fragmentShader={PLANET_CLOUDS_FRAGMENT}
                    uniforms={pUniforms.clouds}
                    transparent
                    depthWrite={false}
                  />
                </mesh>
              )}

              {/* 3. Feathered BackSide Rayleigh Atmospheric Halo */}
              <mesh
                geometry={sharedResources.unitAtmosphereGeo}
                scale={hub.radius * 1.21}
              >
                <shaderMaterial
                  vertexShader={ATMOSPHERE_VERTEX}
                  fragmentShader={ATMOSPHERE_FRAGMENT}
                  uniforms={pUniforms.atmosphere}
                  transparent
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  side={THREE.BackSide}
                />
              </mesh>

              {/* 4. Multi-Band Planetary Rings Aligned to Planet Equatorial Plane */}
              {hub.hasRing && (
                <mesh
                  geometry={sharedResources.unitRingGeo}
                  scale={hub.ringStyle === 1 ? hub.radius * 0.94 : hub.radius}
                  rotation={[Math.PI * 0.5, 0, 0]}
                >
                  <shaderMaterial
                    vertexShader={RING_VERTEX}
                    fragmentShader={RING_FRAGMENT}
                    uniforms={pUniforms.ring}
                    transparent
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}
            </group>

            {/* 5. Tapered Inclined Moon Orbital Wakes */}
            {moonOrbits.map(({ id, line }) => (
              <primitive key={`moon-orbit-track-${id}`} object={line} />
            ))}

            {/* 6. Orbiting 4-Biome Normal-Mapped Project Moons */}
            {moons.map((moon) => {
              const mUniforms = moonUniformsMap[moon.id];

              return (
                <group
                  key={moon.id}
                  ref={(el) => {
                    moonRefs.current[moon.id] = el;
                  }}
                >
                  <mesh
                    ref={(el) => {
                      moonMeshRefs.current[moon.id] = el;
                    }}
                    geometry={sharedResources.unitMoonGeo}
                    scale={moon.radius}
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      playHoverSound();
                      setHoveredProjectId(moon.id);
                    }}
                    onPointerOut={() => setHoveredProjectId(null)}
                    onClick={(e) => {
                      e.stopPropagation();
                      playSelectSound();
                      playTransitionSound();
                      onSelectProject(moon.id);
                    }}
                  >
                    <shaderMaterial
                      vertexShader={MOON_VERTEX}
                      fragmentShader={MOON_FRAGMENT}
                      uniforms={mUniforms}
                    />
                  </mesh>
                </group>
              );
            })}
          </group>
        );
      })}
    </>
  );
});

// ---------------------------------------------------------------------------
// 4. 360° Orbital Tour Camera Orchestrator (Zero-Allocation)
// ---------------------------------------------------------------------------

function TourCameraOrchestrator({
  isTourActive,
}: {
  isTourActive: boolean;
}) {
  const storeApi = usePortfolioStoreApi();
  const thetaRef = useRef(0);
  const lastProjectAnnounced = useRef<string | null>(null);

  useFrame((state, rawDelta) => {
    if (isTourActive) {
      const delta = Math.min(rawDelta, 0.05);
      // 30 seconds per full 360° orbital revolution
      thetaRef.current += (delta * (Math.PI * 2)) / 30;
      if (thetaRef.current >= Math.PI * 2) {
        thetaRef.current -= Math.PI * 2;
      }

      const R = 26;
      const targetX = R * Math.sin(thetaRef.current);
      const targetY = 6.4 + 1.6 * Math.cos(thetaRef.current * 2);
      const targetZ = R * Math.cos(thetaRef.current);

      _tourTargetVec.set(targetX, targetY, targetZ);
      state.camera.position.lerp(_tourTargetVec, 1 - Math.exp(-4.5 * delta));
      state.camera.lookAt(0, 0, 0);

      // Announce premier projects sequentially across the four orbital quadrants
      const quad = Math.floor(((thetaRef.current % (Math.PI * 2)) / (Math.PI * 2)) * 4);
      const premierProjects = ["shadowos", "local-llm", "projectparrot", "zerotrust-finance"];
      const activeProjId = premierProjects[quad];

      if (activeProjId && activeProjId !== lastProjectAnnounced.current) {
        lastProjectAnnounced.current = activeProjId;
        const proj = ALL_PROJECTS.find((p) => p.id === activeProjId);
        if (proj) {
          storeApi.getState().setActiveTourProject(proj);
          storeApi.getState().setSelectedProjectId(proj.id);
        }
      }
    } else {
      thetaRef.current = 0;
      lastProjectAnnounced.current = null;
    }
  });

  return null;
}

function ScrollApproachCamera({
  isInteractive,
  isTourActive,
  approachProgressRef,
}: {
  isInteractive: boolean;
  isTourActive: boolean;
  approachProgressRef?: React.MutableRefObject<number>;
  focusedDomainId?: string | null;
}) {
  useFrame((state, delta) => {
    if (isInteractive || isTourActive) return;

    const rawApproach = approachProgressRef
      ? approachProgressRef.current
      : getSolarApproachProgress(flightTelemetry.progress);

    const t = flightTelemetry.reducedMotion
      ? 1
      : 1 - Math.pow(1 - Math.min(Math.max(rawApproach, 0), 1), 3);

    // Aspect-aware framing so outer planets stay fully visible on narrower / portrait windows
    const aspect = state.viewport.aspect || 1.6;
    const aspectBoost = aspect < 1.5 ? Math.min(1.5 / Math.max(aspect, 0.42), 3.25) : 1.0;

    // Continuous single-camera Z-axis flight straight out of deep space into balanced orbital vantage
    const endZ = 25.5 * aspectBoost;
    const startZ = Math.max(68.0, endZ + 12.0);
    const targetZ = THREE.MathUtils.lerp(startZ, endZ, t);
    const targetY = THREE.MathUtils.lerp(20.0, 6.4 * (0.85 + 0.15 * aspectBoost), t);

    // Subtle cursor gimbal & flight bank matching the unified 3D world camera
    const gimbalX = flightTelemetry.reducedMotion
      ? 0
      : flightTelemetry.pointerX * 1.45 - flightTelemetry.bankX * 0.9;
    const gimbalY = flightTelemetry.reducedMotion
      ? 0
      : -flightTelemetry.pointerY * 0.75 + flightTelemetry.bankY * 0.45;

    _approachTargetVec.set(gimbalX, targetY + gimbalY, targetZ);
    const smoothAlpha = 1 - Math.exp(-6.5 * Math.min(delta, 0.1));
    state.camera.position.lerp(_approachTargetVec, smoothAlpha);
    state.camera.lookAt(0, -0.15, 0);
  });

  return null;
}

// ---------------------------------------------------------------------------
// 5. Exported PlanetarySolarSystem Component
// ---------------------------------------------------------------------------

export interface PlanetarySolarSystemProps {
  onSelectProject: (id: string) => void;
  speedMultiplier?: number;
  isInteractive?: boolean;
  isInView?: boolean;
  approachProgressRef?: React.MutableRefObject<number>;
  focusedDomainId?: string | null;
}

export function PlanetarySolarSystem({
  onSelectProject,
  speedMultiplier = 1,
  isInteractive = true,
  isInView = true,
  approachProgressRef,
  focusedDomainId = null,
}: PlanetarySolarSystemProps) {
  const [hoveredHubId, setHoveredHubId] = useState<string | null>(null);
  const [hoveredProjectId, setHoveredProjectId] = useState<string | null>(null);
  const [isSoftwareGl, setIsSoftwareGl] = useState<boolean>(false);
  const [isContextLost, setIsContextLost] = useState(false);

  const hoveredHubRef = useRef<string | null>(null);
  const hoveredProjectRef = useRef<string | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const onSelectProjectRef = useRef(onSelectProject);
  const canvasDomRef = useRef<HTMLCanvasElement | null>(null);
  const contextCleanupRef = useRef<(() => void) | null>(null);

  hoveredHubRef.current = hoveredHubId;
  hoveredProjectRef.current = hoveredProjectId;
  onSelectProjectRef.current = onSelectProject;

  const handleSelectProject = useCallback((id: string) => {
    onSelectProjectRef.current(id);
  }, []);

  const bindLabelRef = useCallback((key: string, el: HTMLDivElement | null) => {
    labelRefs.current[key] = el;
    if (el && !el.dataset.projectedInit) {
      el.dataset.projectedInit = "1";
      el.style.visibility = "hidden";
      el.style.transform = "translate3d(-9999px, -9999px, 0)";
    }
  }, []);

  const isSolarTourActive = usePortfolioStore((s) => s.isSolarTourActive);
  const stopSolarTour = usePortfolioStore((s) => s.stopSolarTour);
  const activeTourProject = usePortfolioStore((s) => s.activeTourProject);
  const isMinigameOpen = usePortfolioStore((s) => s.isMinigameOpen);

  const tourStartTimeRef = useRef(0);
  const controlsRef = useRef<any>(null);

  useEffect(() => {
    if (isSolarTourActive) {
      tourStartTimeRef.current = performance.now();
    }
  }, [isSolarTourActive]);

  // Safeguard 3: Trackpad wheel grace period on tour start (~800ms)
  const handleWheel = () => {
    if (isSolarTourActive && performance.now() - tourStartTimeRef.current > 800) {
      stopSolarTour();
    }
  };

  const handlePointerDown = () => {
    if (isSolarTourActive) {
      stopSolarTour();
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isSolarTourActive && e.key === "Escape") {
        stopSolarTour();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSolarTourActive, stopSolarTour]);

  useEffect(() => {
    return () => {
      contextCleanupRef.current?.();
      contextCleanupRef.current = null;
      canvasDomRef.current = null;
    };
  }, []);

  const shouldRenderFrames = isInView && !isMinigameOpen && !isContextLost;

  return (
    <div
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      className="w-full h-full relative cursor-grab active:cursor-grabbing"
    >
      {isContextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-void-black/80 font-mono text-xs text-nebula-lavender tracking-wider">
          Restoring 3D Orbital Renderer...
        </div>
      )}

      {/* 360 Tour Active HUD Indicator (Aligned to top-right control slot) */}
      {isSolarTourActive && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 pt-6 sm:pt-8 flex justify-end">
          <div className="pointer-events-auto inline-flex items-center gap-4 min-h-[44px] border-b border-starlight-gold/75 animate-fade-enter">
            <span className="font-mono text-xs font-medium tracking-wide text-starlight-gold whitespace-nowrap drop-shadow-[0_1px_8px_rgba(0,0,0,0.95)]">
              360° Orbit
              {activeTourProject ? ` · ${activeTourProject.name}` : ""}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                stopSolarTour();
              }}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-2 font-mono text-xs text-slate-300 hover:text-white underline underline-offset-4 decoration-white/30 hover:decoration-rose-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      <Canvas
        frameloop={shouldRenderFrames ? "always" : "never"}
        dpr={isSoftwareGl ? 1 : [1, 1.5]}
        camera={{ position: [0, 20, 68], fov: 46 }}
        gl={{
          antialias: !isSoftwareGl,
          alpha: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          contextCleanupRef.current?.();
          if (isSoftwareWebGLContext(gl.getContext())) {
            setIsSoftwareGl(true);
          }
          const dom = gl.domElement;
          canvasDomRef.current = dom;
          const handleContextLost = (e: Event) => {
            e.preventDefault();
            setIsContextLost(true);
          };
          const handleContextRestored = () => {
            setIsContextLost(false);
          };
          dom.addEventListener("webglcontextlost", handleContextLost);
          dom.addEventListener("webglcontextrestored", handleContextRestored);
          contextCleanupRef.current = () => {
            dom.removeEventListener("webglcontextlost", handleContextLost);
            dom.removeEventListener("webglcontextrestored", handleContextRestored);
          };
        }}
      >
        <OrbitControls
          ref={controlsRef}
          enabled={isInteractive && !isSolarTourActive}
          enablePan={false}
          enableRotate={isInteractive}
          enableZoom={isInteractive}
          enableDamping={!isSoftwareGl}
          minDistance={7}
          maxDistance={100}
          minPolarAngle={0.05}
          maxPolarAngle={Math.PI * 0.95}
          dampingFactor={0.06}
        />
        <ScrollApproachCamera
          isInteractive={isInteractive}
          isTourActive={isSolarTourActive}
          approachProgressRef={approachProgressRef}
          focusedDomainId={focusedDomainId}
        />
        <TourCameraOrchestrator isTourActive={isSolarTourActive} />
        <SolarScene
          speedMultiplier={speedMultiplier}
          isSoftwareGl={isSoftwareGl}
          hoveredHubRef={hoveredHubRef}
          hoveredProjectRef={hoveredProjectRef}
          setHoveredHubId={setHoveredHubId}
          setHoveredProjectId={setHoveredProjectId}
          onSelectProject={handleSelectProject}
          labelRefs={labelRefs}
        />
      </Canvas>

      {/* GPU-Composited Screen-Space Astronomical Label Layer (Unboxed, Zero Dots, De-Cluttered) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10 select-none">
        {/* 1. Topic Planet Labels (Clean unboxed chart typography with hairline color accent) */}
        {TOPIC_SYSTEMS.map((hub) => {
          const isHubHovered = hoveredHubId === hub.id;
          return (
            <div
              key={`label-hub-${hub.id}`}
              ref={(el) => bindLabelRef(`hub:${hub.id}`, el)}
              className="absolute left-0 top-0 z-[15] will-change-transform [contain:layout_style]"
            >
              <span
                className="inline-block font-mono text-[10px] max-sm:text-[9px] font-semibold uppercase tracking-[0.2em] max-sm:tracking-[0.1em] bg-[#030712]/75 px-1.5 max-sm:px-1 py-0.5 rounded pb-0.5 border-b whitespace-nowrap pointer-events-none transition-colors duration-150"
                style={{
                  color: isHubHovered ? "#ffffff" : "#f1f5f9",
                  borderColor: isHubHovered ? hub.colorHex : `${hub.colorHex}78`,
                  textShadow:
                    "0 1px 10px rgba(2, 6, 23, 0.98), 0 0 18px rgba(2, 6, 23, 0.92)",
                }}
              >
                {hub.name}
              </span>
            </div>
          );
        })}

        {/* 2. Orbiting Project Moon Labels (Native accessible buttons, unboxed typography) */}
        {PROJECT_MOONS.map((moon) => {
          const hub = HUB_MAP[moon.parentHubId];
          const isMoonHovered = hoveredProjectId === moon.id;
          return (
            <div
              key={`label-moon-${moon.id}`}
              ref={(el) => bindLabelRef(`moon:${moon.id}`, el)}
              className={`absolute left-0 top-0 will-change-transform [contain:layout_style] ${
                isMoonHovered ? "z-30" : "z-20"
              }`}
            >
              <button
                type="button"
                data-project-moon={moon.id}
                onMouseEnter={() => {
                  playHoverSound();
                  setHoveredProjectId(moon.id);
                }}
                onMouseLeave={() => setHoveredProjectId(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  playSelectSound();
                  playTransitionSound();
                  onSelectProject(moon.id);
                }}
                className={`${
                  isInteractive
                    ? "pointer-events-auto cursor-pointer opacity-100"
                    : "pointer-events-none opacity-95"
                } inline-flex items-center justify-center gap-1 bg-[#030712]/85 px-2.5 max-sm:px-2 py-1.5 min-h-[36px] max-sm:min-h-[44px] max-sm:min-w-[44px] rounded-md border font-sans text-[11px] max-sm:text-[10px] font-medium tracking-wide whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60`}
                style={{
                  color: isMoonHovered ? "#ffffff" : "#f1f5f9",
                  borderColor: isMoonHovered ? hub.colorHex : "rgba(255, 255, 255, 0.15)",
                  textShadow:
                    "0 1px 8px rgba(2, 6, 23, 0.98), 0 0 14px rgba(2, 6, 23, 0.92)",
                }}
              >
                <span>{moon.name}</span>
                {isInteractive && isMoonHovered && (
                  <span
                    aria-hidden="true"
                    className="font-mono text-[10px] leading-none"
                    style={{ color: hub.colorHex }}
                  >
                    ↗
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

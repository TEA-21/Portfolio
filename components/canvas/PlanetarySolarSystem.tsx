"use client";

/**
 * components/canvas/PlanetarySolarSystem.tsx
 *
 * High-FPS 3D Hierarchical Solar System Engine with Polished Shaders:
 * - Zero `backdrop-blur` over WebGL: all 18 floating 3D labels use sleek
 *   high-contrast translucent obsidian pills with subtle inner top sheen.
 * - Zero Per-Hover GPU Leaks: all 17 orbital tracks and 4 shared sphere/ring
 *   geometries are memoized once, smoothly damped in a single consolidated
 *   zero-allocation `useFrame` loop, and disposed cleanly on unmount.
 * - Shared Procedural Lunar Regolith Texture: replaces 24 octaves of per-frame
 *   3D simplex noise across the 12 moons with a crisp pre-generated crater map
 *   for a massive fragment-shader speedup and sharper lunar detail.
 * - Subtle Lighting & Glow Polish: wrapped solar starlight + cool cosmic fill,
 *   sun-facing Fresnel atmospheric scatter, planetary shadow attenuation across
 *   Saturnian rings, and smooth time accumulation across speed changes.
 */

import React, { useRef, useMemo, useEffect, useState, useCallback } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { ALL_PROJECTS } from "@/lib/projects";
import { playHoverSound, playSelectSound, playTransitionSound } from "@/lib/audio";
import { usePortfolioStore, usePortfolioStoreApi } from "@/lib/store";
import { flightTelemetry, getSolarApproachProgress } from "@/lib/flightTelemetry";

// ---------------------------------------------------------------------------
// 1. Data Definitions
// ---------------------------------------------------------------------------

export interface TopicSystemConfig {
  id: string;
  name: string;
  colorHex: string;
  orbitRadius: number;
  orbitSpeed: number;
  phase: number;
  planetType: number; // 0: Jovian, 1: Volcanic, 2: Golden Ringed, 3: Oceanic, 4: Crystalline Ice
  hasRing?: boolean;
}

export const TOPIC_SYSTEMS: TopicSystemConfig[] = [
  { id: "ai-agentic",            name: "AI & ML",        colorHex: "#8b5cf6", orbitRadius: 9.6,  orbitSpeed: 0.09, phase: 0,                   planetType: 0 },
  { id: "systems-optimization",  name: "Systems",        colorHex: "#f43f5e", orbitRadius: 12.6, orbitSpeed: 0.09, phase: (2 * Math.PI) / 5, planetType: 1 },
  { id: "fullstack-web",         name: "Web Platforms",  colorHex: "#fbbf24", orbitRadius: 10.6, orbitSpeed: 0.09, phase: (4 * Math.PI) / 5, planetType: 2, hasRing: true },
  { id: "cybersecurity-privacy", name: "Zero-Trust",     colorHex: "#10b981", orbitRadius: 13.6, orbitSpeed: 0.09, phase: (6 * Math.PI) / 5, planetType: 3 },
  { id: "computer-vision",       name: "Applied Vision", colorHex: "#6366f1", orbitRadius: 11.6, orbitSpeed: 0.09, phase: (8 * Math.PI) / 5, planetType: 4, hasRing: true },
];

export interface ProjectMoonConfig {
  id: string;
  name: string;
  parentHubId: string;
  orbitRadius: number;
  orbitSpeed: number;
  inclination: number;
  phase: number;
  iconBadge: string;
  miniTags: string[];
}

export const PROJECT_MOONS: ProjectMoonConfig[] = [
  // AI & ML (Parent: ai-agentic, Color: Nebula Violet)
  { id: "teachercopilot",    name: "TeacherCopilot",        parentHubId: "ai-agentic",            orbitRadius: 2.15, orbitSpeed: 0.65, inclination: 0.15, phase: 0.2, iconBadge: "AI", miniTags: ["Next.js", "GPT"] },
  { id: "parleylab",         name: "ParleyLab",             parentHubId: "ai-agentic",            orbitRadius: 2.95, orbitSpeed: 0.50, inclination: -0.15, phase: 2.3, iconBadge: "RL", miniTags: ["PPO", "FastAPI"] },
  { id: "local-llm",         name: "Colibri MoE",           parentHubId: "ai-agentic",            orbitRadius: 3.75, orbitSpeed: 0.38, inclination: 0.20, phase: 4.4, iconBadge: "C++", miniTags: ["Qwen27B", "NVMe"] },

  // Systems (Parent: systems-optimization, Color: Cosmic Crimson)
  { id: "shadowos",          name: "ShadowOS",              parentHubId: "systems-optimization",  orbitRadius: 2.35, orbitSpeed: 0.60, inclination: 0.22, phase: 0.5, iconBadge: "RS", miniTags: ["MicroVM", "MCP"] },
  { id: "projectparrot",     name: "Project Parrot",        parentHubId: "systems-optimization",  orbitRadius: 3.35, orbitSpeed: 0.42, inclination: -0.20, phase: 3.5, iconBadge: "C", miniTags: ["ESP32", "SLM"] },

  // Web Platforms (Parent: fullstack-web, Color: Starlight Gold)
  { id: "mpmc-project",      name: "Edge-AI Smart Parking", parentHubId: "fullstack-web",         orbitRadius: 2.35, orbitSpeed: 0.58, inclination: 0.14, phase: 1.5, iconBadge: "PY", miniTags: ["YOLOv8", "Li-Fi"] },
  { id: "aela-security",     name: "AELA Cloud Security",   parentHubId: "fullstack-web",         orbitRadius: 3.35, orbitSpeed: 0.44, inclination: -0.18, phase: 4.0, iconBadge: "AWS", miniTags: ["IAM JIT", "LSTM"] },

  // Security (Parent: cybersecurity-privacy, Color: Celestial Emerald)
  { id: "civicguard",        name: "CivicGuard",            parentHubId: "cybersecurity-privacy", orbitRadius: 2.15, orbitSpeed: 0.65, inclination: -0.15, phase: 0.8, iconBadge: "ZK", miniTags: ["WebAuthn", "WASM"] },
  { id: "zerotrust-finance", name: "ZeroTrust Finance",     parentHubId: "cybersecurity-privacy", orbitRadius: 2.95, orbitSpeed: 0.48, inclination: 0.20, phase: 2.9, iconBadge: "FL", miniTags: ["Flutter", "Prisma"] },
  { id: "privguardweb",      name: "PrivGuard Web",         parentHubId: "cybersecurity-privacy", orbitRadius: 3.75, orbitSpeed: 0.36, inclination: -0.12, phase: 4.8, iconBadge: "JS", miniTags: ["CORS", "Audit"] },

  // Applied Vision (Parent: computer-vision, Color: Pulsar Indigo)
  { id: "dryaf",             name: "DryAF Oasis",           parentHubId: "computer-vision",       orbitRadius: 2.35, orbitSpeed: 0.58, inclination: 0.18, phase: 0.9, iconBadge: "CV", miniTags: ["Canvas CV", "Live"] },
  { id: "mrz-read",          name: "MRZ Read",              parentHubId: "computer-vision",       orbitRadius: 3.35, orbitSpeed: 0.44, inclination: -0.16, phase: 3.7, iconBadge: "OCR", miniTags: ["OpenCV", "OMR"] },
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

// Helper to generate circular line points in 3D
function createCirclePoints(radius: number, segments = 96): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(radius * Math.cos(theta), 0, radius * Math.sin(theta)));
  }
  return pts;
}

// Helper to generate tilted elliptical moon orbit points
function createTiltedMoonOrbitPoints(radius: number, inclination: number, segments = 64): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const sinInc = Math.sin(inclination);
  const cosInc = Math.cos(inclination);
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const x = radius * Math.cos(theta);
    const y = radius * Math.sin(theta) * sinInc;
    const z = radius * Math.sin(theta) * cosInc;
    pts.push(new THREE.Vector3(x, y, z));
  }
  return pts;
}

/**
 * Generates a crisp procedural lunar regolith & crater texture once on an offscreen
 * HTML5 Canvas (zero external assets). Replaces expensive multi-octave 3D simplex
 * noise evaluated per pixel across all 12 moons with a single fast texture sample.
 */
function createLunarRegolithTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // Base neutral lunar basalt gradient
    ctx.fillStyle = "#8a909e";
    ctx.fillRect(0, 0, width, height);

    // Deterministic PRNG for consistent crater distribution
    let seed = 42197;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Subtle dark basalt maria basins
    for (let i = 0; i < 18; i++) {
      const cx = rand() * width;
      const cy = rand() * height;
      const r = 24 + rand() * 52;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, "rgba(42, 48, 62, 0.42)");
      grad.addColorStop(0.65, "rgba(56, 62, 78, 0.20)");
      grad.addColorStop(1, "rgba(138, 144, 158, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp multi-scale impact craters with bright outer rims and shadowed floors
    for (let i = 0; i < 110; i++) {
      const cx = rand() * width;
      const cy = 12 + rand() * (height - 24);
      const r = i < 16 ? 10 + rand() * 16 : 2.5 + rand() * 7.5;

      // Wrap horizontally at seam edges for seamless spherical UVs
      const offsets = cx < r + 4 ? [0, width] : cx > width - r - 4 ? [0, -width] : [0];
      for (const ox of offsets) {
        const px = cx + ox;

        // Subtle luminous ejecta rim
        const rimGrad = ctx.createRadialGradient(px, cy, r * 0.72, px, cy, r * 1.25);
        rimGrad.addColorStop(0, "rgba(218, 224, 238, 0.34)");
        rimGrad.addColorStop(0.55, "rgba(205, 212, 228, 0.16)");
        rimGrad.addColorStop(1, "rgba(138, 144, 158, 0)");
        ctx.fillStyle = rimGrad;
        ctx.beginPath();
        ctx.arc(px, cy, r * 1.25, 0, Math.PI * 2);
        ctx.fill();

        // Crater depression bowl
        const bowlGrad = ctx.createRadialGradient(px - r * 0.15, cy - r * 0.15, r * 0.05, px, cy, r);
        bowlGrad.addColorStop(0, "rgba(52, 56, 68, 0.58)");
        bowlGrad.addColorStop(0.78, "rgba(68, 74, 88, 0.40)");
        bowlGrad.addColorStop(1, "rgba(180, 188, 206, 0.22)");
        ctx.fillStyle = bowlGrad;
        ctx.beginPath();
        ctx.arc(px, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Fine mineral dust speckles
    for (let i = 0; i < 380; i++) {
      const sx = rand() * width;
      const sy = rand() * height;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? "rgba(235, 240, 255, 0.18)" : "rgba(35, 40, 52, 0.22)";
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Detect software WebGL once (never from user agent)
function detectSoftwareWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 2. Optimized & Visually Polished GLSL Shaders
// ---------------------------------------------------------------------------

// Fast, smooth 3D Gradient/Value Noise (~2.5x lighter per pixel than 3D Simplex while remaining seam-free)
const FAST_NOISE_3D_GLSL = `
float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash3(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);

  return mix(nxy0, nxy1, u.z) * 2.0 - 1.0;
}
`;

// A. Central Sun: Convective Solar Plasma Core Shader (Polished limb darkening & incandescent core)
const SOLAR_CORE_VERTEX = `
varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vViewDir;

void main() {
  vNormal = normalize(normalMatrix * normal);
  vPosition = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SOLAR_CORE_FRAGMENT = `
uniform float u_time;
varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vViewDir;
${FAST_NOISE_3D_GLSL}

void main() {
  vec3 p = normalize(vPosition);

  // Convective solar plasma granulation (2 crisp animated octaves + fine shimmer)
  float n1 = vnoise(p * 4.2 + vec3(0.0, u_time * 0.14, u_time * 0.08));
  float n2 = vnoise(p * 9.5 - vec3(u_time * 0.20, 0.0, u_time * 0.12));
  float n3 = vnoise(p * 18.0 + vec3(u_time * 0.26));

  float plasma = (n1 * 0.54 + n2 * 0.32 + n3 * 0.14) * 0.5 + 0.5;

  // Physical limb darkening + radiant core bloom
  float NdotV = max(dot(vNormal, vViewDir), 0.0);
  float limb = pow(NdotV, 0.62);
  float edgeFlame = pow(1.0 - NdotV, 2.8);

  vec3 deepAmber = vec3(0.90, 0.26, 0.04);
  vec3 starlightGold = vec3(1.0, 0.78, 0.20);
  vec3 coreWhite = vec3(1.0, 0.98, 0.92);
  vec3 violetChromosphere = vec3(0.74, 0.46, 1.0);

  vec3 col = mix(deepAmber, starlightGold, smoothstep(0.24, 0.60, plasma));
  col = mix(col, coreWhite, smoothstep(0.60, 0.88, plasma));
  col += coreWhite * pow(limb, 3.2) * 0.48;
  col += mix(starlightGold, violetChromosphere, 0.35) * edgeFlame * 0.55;

  gl_FragColor = vec4(col * (0.88 + 0.34 * limb), 1.0);
}
`;

// B. Central Sun: Volumetric Soft Additive Corona Shader
const SOLAR_CORONA_VERTEX = `
varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vViewDir;

void main() {
  vNormal = normalize(normalMatrix * normal);
  vPosition = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SOLAR_CORONA_FRAGMENT = `
uniform float u_time;
varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vViewDir;
${FAST_NOISE_3D_GLSL}

void main() {
  float NdotV = abs(dot(vNormal, vViewDir));
  float rim = pow(1.0 - NdotV, 2.9);

  vec3 p = normalize(vPosition);
  float flares = vnoise(p * 4.8 + vec3(0.0, u_time * 0.26, u_time * 0.08)) * 0.28 + 0.78;

  vec3 innerGold = vec3(1.0, 0.80, 0.26);
  vec3 outerViolet = vec3(0.64, 0.38, 1.0);

  vec3 coronaCol = mix(outerViolet, innerGold, pow(rim, 0.55));
  float alpha = rim * flares * 0.76;

  gl_FragColor = vec4(coronaCol * 1.75, alpha);
}
`;

// C. Topic Planet Procedural Shaders (Optimized Noise + Wrapped Solar & Cosmic Rim Lighting)
const PLANET_VERTEX = `
varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vViewDir;
varying vec3 vWorldNormal;

void main() {
  vNormal = normalize(normalMatrix * normal);
  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vPosition = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const PLANET_FRAGMENT = `
uniform float u_time;
uniform vec3 u_color;
uniform float u_type; // 0: Jovian, 1: Volcanic, 2: Golden, 3: Oceanic, 4: Ice
uniform float u_hover;
uniform vec3 u_planetWorldPos;

varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vViewDir;
varying vec3 vWorldNormal;
${FAST_NOISE_3D_GLSL}

void main() {
  vec3 p = normalize(vPosition);

  // Direction to central starlight at world [0, 0, 0]
  vec3 lightDir = normalize(-u_planetWorldPos);
  float rawNdotL = dot(vWorldNormal, lightDir);
  // Soft wrapped terminator so lit hemisphere feels rich and night side holds depth
  float sunLight = smoothstep(-0.22, 0.92, rawNdotL);
  float diffuse = sunLight * 0.86 + 0.22;
  float specMask = 0.28;
  float emissiveBoost = 0.0;

  vec3 surfaceColor = u_color;

  // Type 0: AI & ML (Jovian Gas Giant with turbulent latitudinal cloud belts)
  if (u_type < 0.5) {
    float swirl = vnoise(p * 4.5 + vec3(u_time * 0.05, 0.0, 0.0));
    float bands = sin(p.y * 23.0 + swirl * 3.1);
    float storms = vnoise(p * 8.5 + vec3(0.0, u_time * 0.04, 0.0));

    vec3 deepViolet = vec3(0.16, 0.05, 0.36);
    vec3 midViolet = u_color;
    vec3 mistIvory = vec3(0.94, 0.88, 1.0);

    surfaceColor = mix(deepViolet, midViolet, smoothstep(-0.58, 0.42, bands));
    surfaceColor = mix(surfaceColor, mistIvory, smoothstep(0.32, 0.82, storms * bands));
    specMask = 0.22;
  }
  // Type 1: Systems (Volcanic / Tectonic Planet with glowing molten magma rifts)
  else if (u_type < 1.5) {
    float rifts = abs(vnoise(p * 6.8));
    float pulse = sin(u_time * 2.1 + p.x * 7.0) * 0.18 + 0.84;

    vec3 darkBasalt = vec3(0.10, 0.09, 0.12);
    vec3 magmaCrimson = u_color * 1.35;
    vec3 whiteHotCore = vec3(1.0, 0.94, 0.68);

    float lavaIntensity = smoothstep(0.22, 0.02, rifts) * pulse;
    vec3 lavaColor = mix(magmaCrimson, whiteHotCore, lavaIntensity * 0.62);
    surfaceColor = mix(darkBasalt, lavaColor, lavaIntensity);
    emissiveBoost = lavaIntensity * 1.15;
    specMask = mix(0.26, 0.05, lavaIntensity);
  }
  // Type 2: Web Platforms (Saturnian Gas Giant with silky golden laminar bands)
  else if (u_type < 2.5) {
    float flow = vnoise(p * 3.4 + vec3(0.0, u_time * 0.03, 0.0));
    float latBands = sin(p.y * 27.0 + flow * 1.7);
    vec3 deepAmber = vec3(0.54, 0.24, 0.06);
    vec3 gold = u_color;
    vec3 paleCream = vec3(1.0, 0.96, 0.84);

    surfaceColor = mix(deepAmber, gold, smoothstep(-0.78, 0.30, latBands));
    surfaceColor = mix(surfaceColor, paleCream, smoothstep(0.30, 0.88, latBands));
    specMask = 0.30;
  }
  // Type 3: Zero-Trust Security (Oceanic Cyber World with sapphire seas & emerald continents)
  else if (u_type < 3.5) {
    float landNoise = vnoise(p * 3.6);
    float clouds = vnoise(p * 6.2 + vec3(u_time * 0.07, 0.0, 0.0));

    vec3 oceanBlue = vec3(0.02, 0.24, 0.36);
    vec3 landEmerald = u_color;
    vec3 cloudWhite = vec3(0.95, 0.99, 1.0);

    float isLand = smoothstep(0.03, 0.10, landNoise);
    vec3 landShade = mix(landEmerald * 0.72, landEmerald * 1.22, smoothstep(0.06, 0.52, landNoise));
    surfaceColor = mix(oceanBlue, landShade, isLand);

    float cloudAlpha = smoothstep(0.22, 0.64, clouds) * 0.68;
    surfaceColor = mix(surfaceColor, cloudWhite, cloudAlpha);
    // Oceans reflect crisp solar specular glints
    specMask = mix(0.55, 0.18, isLand) * (1.0 - cloudAlpha * 0.6);
  }
  // Type 4: Applied Vision (Crystalline Ice World with polar ice caps & azure rifts)
  else {
    float iceNoise = vnoise(p * 5.0);
    vec3 deepAzure = vec3(0.11, 0.16, 0.46);
    vec3 iceIndigo = u_color;
    vec3 polarFrost = vec3(0.92, 0.96, 1.0);

    surfaceColor = mix(deepAzure, iceIndigo, smoothstep(-0.42, 0.48, iceNoise));
    float capMask = smoothstep(0.46, 0.78, abs(p.y));
    surfaceColor = mix(surfaceColor, polarFrost, capMask);
    specMask = mix(0.42, 0.62, capMask);
  }

  // Warm starlight tint on day side, cool cosmic nebula fill on night side
  vec3 warmSunTint = vec3(1.04, 0.98, 0.90);
  vec3 coolCosmicFill = vec3(0.22, 0.25, 0.42);
  vec3 lighting = mix(coolCosmicFill, warmSunTint, sunLight) * diffuse + vec3(emissiveBoost);

  // Specular starlight glint
  vec3 halfVec = normalize(lightDir + vViewDir);
  float spec = pow(max(dot(vWorldNormal, halfVec), 0.0), 22.0) * specMask * sunLight;

  // Integrated sun-boosted surface Fresnel limb glow
  float NdotV = abs(dot(vNormal, vViewDir));
  float surfaceRim = pow(1.0 - NdotV, 3.0) * (0.36 + 0.34 * sunLight);

  vec3 finalColor = surfaceColor * lighting + vec3(1.0, 0.97, 0.90) * spec + u_color * surfaceRim;

  // Smooth hover illumination boost
  finalColor *= (1.0 + u_hover * 0.42);

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

// D. Soft Additive Fresnel Atmosphere Shader (Sun-Aware Crescent Glow)
const ATMOSPHERE_VERTEX = `
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec3 vWorldNormal;

void main() {
  vNormal = normalize(normalMatrix * normal);
  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const ATMOSPHERE_FRAGMENT = `
uniform vec3 u_color;
uniform float u_hover;
uniform vec3 u_planetWorldPos;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec3 vWorldNormal;

void main() {
  float NdotV = abs(dot(vNormal, vViewDir));
  float rim = pow(1.0 - NdotV, 3.3);

  // Emphasize atmospheric scattering on the sunlit hemisphere while keeping full cosmic halo
  vec3 lightDir = normalize(-u_planetWorldPos);
  float sunScatter = smoothstep(-0.35, 0.85, dot(vWorldNormal, lightDir));

  vec3 glowColor = mix(u_color, vec3(1.0, 0.97, 0.92), sunScatter * 0.18) * (1.25 + u_hover * 0.65);
  float alpha = rim * (0.48 + sunScatter * 0.34 + u_hover * 0.32);

  gl_FragColor = vec4(glowColor, alpha);
}
`;

// E. Translucent Planetary Rings Shader (with Soft Planetary Shadow Attenuation)
const RING_VERTEX = `
varying vec2 vUv;
varying vec3 vWorldPosition;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const RING_FRAGMENT = `
uniform vec3 u_color;
uniform vec3 u_planetWorldPos;
varying vec2 vUv;
varying vec3 vWorldPosition;

void main() {
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;

  // Fine multi-band concentric ice & dust structure
  float bands = (sin(r * 52.0) * 0.5 + 0.5) * 0.72 + (sin(r * 118.0) * 0.5 + 0.5) * 0.28;
  // Cassini division gap
  float cassini = smoothstep(0.015, 0.055, abs(r - 0.68));
  // Smooth inner and outer rim boundary falloffs
  float edge = smoothstep(0.38, 0.48, r) * smoothstep(1.0, 0.87, r);

  // Soft shadow cast by the planet onto the back side of its ring away from the Sun
  vec3 sunDir = normalize(-u_planetWorldPos);
  vec3 relPos = vWorldPosition - u_planetWorldPos;
  float alongSun = dot(relPos, sunDir);
  float perpDist = length(relPos - sunDir * alongSun);
  float behindPlanet = smoothstep(0.0, -0.42, alongSun);
  float inShadow = behindPlanet * smoothstep(0.88, 0.56, perpDist);
  float shadowFactor = mix(1.0, 0.38, inShadow);

  float alpha = bands * cassini * edge * 0.78;
  vec3 ringCol = mix(u_color, vec3(1.0, 0.96, 0.88), bands * 0.48) * 1.35 * shadowFactor;

  gl_FragColor = vec4(ringCol, alpha);
}
`;

// F. Moon Surface Shader (Single Texture Fetch + Real-Time Solar & Parent Rim Lighting)
const MOON_VERTEX = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldNormal;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const MOON_FRAGMENT = `
uniform sampler2D u_regolithMap;
uniform vec3 u_parentColor;
uniform float u_hover;
uniform vec3 u_moonWorldPos;
uniform float u_uvOffset;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldNormal;
varying vec3 vViewDir;

void main() {
  // Unique UV longitude offset per moon so every moon has distinct crater orientation
  vec2 uv = vec2(vUv.x + u_uvOffset, vUv.y);
  float regolithSample = texture2D(u_regolithMap, uv).r;

  // Regolith basalt base tinted gently with parent topic planet hue
  vec3 basalt = vec3(0.34, 0.36, 0.42) * (0.58 + regolithSample * 0.78);
  vec3 regolith = mix(basalt, u_parentColor * (0.55 + regolithSample * 0.45), 0.24);

  // Starlight illumination from galactic origin [0,0,0]
  vec3 lightDir = normalize(-u_moonWorldPos);
  float NdotL = smoothstep(-0.20, 0.90, dot(vWorldNormal, lightDir));
  vec3 lighting = mix(vec3(0.24, 0.26, 0.38), vec3(1.04, 0.98, 0.92), NdotL) * (0.26 + NdotL * 0.86);

  vec3 col = regolith * lighting;

  // Crisp parent-hued atmospheric rim highlight
  float NdotV = max(dot(vNormal, vViewDir), 0.0);
  float rim = pow(1.0 - NdotV, 2.4) * (0.34 + u_hover * 0.45);
  col += u_parentColor * rim;

  // Hover brightening
  col *= (1.0 + u_hover * 0.55);

  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 3. Consolidated SolarScene Orchestrator (Single Tick + Reused GPU Objects)
// ---------------------------------------------------------------------------

interface SolarSceneProps {
  speedMultiplier: number;
  hoveredHubRef: React.MutableRefObject<string | null>;
  hoveredProjectRef: React.MutableRefObject<string | null>;
  setHoveredHubId: (id: string | null) => void;
  setHoveredProjectId: (id: string | null) => void;
  onSelectProject: (id: string) => void;
  labelRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
}

const SolarScene = React.memo(function SolarScene({
  speedMultiplier,
  hoveredHubRef,
  hoveredProjectRef,
  setHoveredHubId,
  setHoveredProjectId,
  onSelectProject,
  labelRefs,
}: SolarSceneProps) {
  const sunMeshRef = useRef<THREE.Mesh>(null);
  const coronaMeshRef = useRef<THREE.Mesh>(null);
  const topicRefs = useRef<Record<string, THREE.Group | null>>({});
  const planetMeshRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const moonRefs = useRef<Record<string, THREE.Group | null>>({});

  // Keep speed mirrored in ref so the consolidated loop stays allocation-free
  const speedRef = useRef(speedMultiplier);
  speedRef.current = speedMultiplier;

  // Accumulated simulation time prevents sudden jumps across speed changes
  const simTimeRef = useRef(0);
  const visualTimeRef = useRef(0);

  // Shared GPU geometries & lunar crater texture (created once, disposed on unmount)
  const sharedResources = useMemo(() => {
    const sunCoreGeo = new THREE.SphereGeometry(1.62, 36, 36);
    const sunCoronaGeo = new THREE.SphereGeometry(2.22, 32, 32);
    const planetGeo = new THREE.SphereGeometry(0.80, 32, 32);
    const atmosphereGeo = new THREE.SphereGeometry(0.98, 32, 32);
    const ringGeo = new THREE.RingGeometry(1.05, 1.82, 64);
    const moonGeo = new THREE.SphereGeometry(0.33, 20, 20);
    const regolithTex = createLunarRegolithTexture();
    return {
      sunCoreGeo,
      sunCoronaGeo,
      planetGeo,
      atmosphereGeo,
      ringGeo,
      moonGeo,
      regolithTex,
    };
  }, []);

  // Sun shader uniforms
  const sunUniforms = useMemo(
    () => ({
      core: { u_time: { value: 0 } },
      corona: { u_time: { value: 0 } },
    }),
    []
  );

  // Per-planet shader uniforms (memoized once, updated in-place in consolidated useFrame)
  const planetUniformsMap = useMemo(() => {
    const map: Record<
      string,
      {
        surface: {
          u_time: { value: number };
          u_color: { value: THREE.Color };
          u_type: { value: number };
          u_hover: { value: number };
          u_planetWorldPos: { value: THREE.Vector3 };
        };
        atmosphere: {
          u_color: { value: THREE.Color };
          u_hover: { value: number };
          u_planetWorldPos: { value: THREE.Vector3 };
        };
        ring: {
          u_color: { value: THREE.Color };
          u_planetWorldPos: { value: THREE.Vector3 };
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
      map[hub.id] = {
        surface: {
          u_time: { value: 0 },
          u_color: { value: col },
          u_type: { value: hub.planetType },
          u_hover: { value: 0 },
          u_planetWorldPos: { value: sharedWorldPos },
        },
        atmosphere: {
          u_color: { value: col.clone() },
          u_hover: { value: 0 },
          u_planetWorldPos: { value: sharedWorldPos },
        },
        ring: {
          u_color: { value: col.clone() },
          u_planetWorldPos: { value: sharedWorldPos },
        },
      };
    });

    return map;
  }, []);

  // Per-moon shader uniforms (memoized once, sharing the single procedural crater texture)
  const moonUniformsMap = useMemo(() => {
    const map: Record<
      string,
      {
        u_regolithMap: { value: THREE.CanvasTexture };
        u_parentColor: { value: THREE.Color };
        u_hover: { value: number };
        u_moonWorldPos: { value: THREE.Vector3 };
        u_uvOffset: { value: number };
      }
    > = {};

    PROJECT_MOONS.forEach((moon, idx) => {
      const parent = HUB_MAP[moon.parentHubId];
      map[moon.id] = {
        u_regolithMap: { value: sharedResources.regolithTex },
        u_parentColor: { value: new THREE.Color(parent.colorHex) },
        u_hover: { value: 0 },
        u_moonWorldPos: { value: new THREE.Vector3(1, 0, 0) },
        u_uvOffset: { value: (idx * 0.27) % 1.0 },
      };
    });

    return map;
  }, [sharedResources.regolithTex]);

  // Memoized orbital track Line objects & materials (ZERO per-hover recreation/leaks!)
  const topicOrbitLines = useMemo(() => {
    return TOPIC_SYSTEMS.map((hub) => {
      const geom = new THREE.BufferGeometry().setFromPoints(createCirclePoints(hub.orbitRadius, 96));
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(hub.colorHex),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const line = new THREE.Line(geom, mat);
      return { id: hub.id, line, geom, mat };
    });
  }, []);

  const moonOrbitLinesByHub = useMemo(() => {
    const byHub: Record<
      string,
      Array<{ id: string; line: THREE.Line; geom: THREE.BufferGeometry; mat: THREE.LineBasicMaterial }>
    > = {};

    TOPIC_SYSTEMS.forEach((hub) => {
      const moons = MOONS_BY_HUB[hub.id] || [];
      byHub[hub.id] = moons.map((moon) => {
        const geom = new THREE.BufferGeometry().setFromPoints(
          createTiltedMoonOrbitPoints(moon.orbitRadius, moon.inclination, 64)
        );
        const mat = new THREE.LineBasicMaterial({
          color: new THREE.Color(hub.colorHex),
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        });
        const line = new THREE.Line(geom, mat);
        return { id: moon.id, line, geom, mat };
      });
    });

    return byHub;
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
      sharedResources.planetGeo.dispose();
      sharedResources.atmosphereGeo.dispose();
      sharedResources.ringGeo.dispose();
      sharedResources.moonGeo.dispose();
      sharedResources.regolithTex.dispose();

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

  // Single consolidated, zero-allocation frame loop for the 3D scene AND GPU-only label projection
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    simTimeRef.current += dt * speedRef.current;
    visualTimeRef.current += dt;

    const simT = simTimeRef.current;
    const visT = visualTimeRef.current;
    const damp = 1 - Math.exp(-10 * dt);
    const activeHub = hoveredHubRef.current;
    const activeProj = hoveredProjectRef.current;
    const { camera, size } = state;
    const halfW = size.width * 0.5;
    const halfH = size.height * 0.5;
    const labels = labelRefs.current;

    const projectLabel = (key: string, wx: number, wy: number, wz: number) => {
      const el = labels[key];
      if (!el) return;
      _projVec.set(wx, wy, wz).project(camera);
      if (_projVec.z > 1.0 || _projVec.z < -1.0) {
        if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
        return;
      }
      const sx = (_projVec.x + 1.0) * halfW;
      const sy = (1.0 - _projVec.y) * halfH;

      // Smoothly fade projected labels before they collide with top header or bottom footer chrome
      const topFade = Math.min(Math.max((sy - 82) / 38, 0), 1);
      const bottomFade = Math.min(Math.max((size.height - 68 - sy) / 36, 0), 1);
      const sideFade = Math.min(
        Math.min(Math.max((sx - 20) / 36, 0), 1),
        Math.min(Math.max((size.width - 20 - sx) / 36, 0), 1)
      );
      const edgeAlpha = topFade * bottomFade * sideFade;

      if (edgeAlpha <= 0.02) {
        if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
        return;
      }
      if (el.style.visibility !== "visible") el.style.visibility = "visible";
      el.style.opacity = edgeAlpha >= 0.99 ? "1" : edgeAlpha.toFixed(2);
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
    };

    // 1. Update Central Sun plasma, corona & screen-space label
    sunUniforms.core.u_time.value = visT;
    sunUniforms.corona.u_time.value = visT;
    if (sunMeshRef.current) {
      sunMeshRef.current.rotation.y = visT * 0.08;
    }
    if (coronaMeshRef.current) {
      coronaMeshRef.current.rotation.z = -visT * 0.05;
      coronaMeshRef.current.rotation.y = visT * 0.03;
    }
    projectLabel("sun", 0, 2.68, 0);

    // 2. Update Topic Planets, Atmospheres, Orbit Opacities, Child Moons & projected labels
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
        planetMesh.rotation.y = visT * 0.15;
      }

      const isHubHovered = activeHub === hub.id;
      const pUniforms = planetUniformsMap[hub.id];
      pUniforms.surface.u_time.value = visT;
      pUniforms.surface.u_planetWorldPos.value.set(px, 0, pz);

      const targetHubHover = isHubHovered ? 1.0 : 0.0;
      pUniforms.surface.u_hover.value += (targetHubHover - pUniforms.surface.u_hover.value) * damp;
      pUniforms.atmosphere.u_hover.value = pUniforms.surface.u_hover.value;

      const topicOrbit = topicOrbitLines[i];
      const targetOrbitOpacity = isHubHovered ? 0.68 : 0.16;
      topicOrbit.mat.opacity += (targetOrbitOpacity - topicOrbit.mat.opacity) * damp;

      projectLabel(`hub:${hub.id}`, px, 1.32, pz);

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

        const isMoonHovered = activeProj === moon.id;
        const mUniforms = moonUniformsMap[moon.id];
        const mx = px + lx;
        const mz = pz + lz;
        mUniforms.u_moonWorldPos.value.set(mx, ly, mz);
        const targetMoonHover = isMoonHovered ? 1.0 : 0.0;
        mUniforms.u_hover.value += (targetMoonHover - mUniforms.u_hover.value) * damp;

        const targetMoonOrbitOpacity = isHubHovered || isMoonHovered ? 0.56 : 0.18;
        moonOrbits[j].mat.opacity += (targetMoonOrbitOpacity - moonOrbits[j].mat.opacity) * damp;

        projectLabel(`moon:${moon.id}`, mx, ly + 0.58, mz);
      }
    }
  });

  return (
    <>
      {/* ── LEVEL 1: CENTRAL SUPERNOVA CORE & SOFT CORONA ── */}
      <group position={[0, 0, 0]}>
        <mesh ref={sunMeshRef} geometry={sharedResources.sunCoreGeo}>
          <shaderMaterial
            vertexShader={SOLAR_CORE_VERTEX}
            fragmentShader={SOLAR_CORE_FRAGMENT}
            uniforms={sunUniforms.core}
          />
        </mesh>

        <mesh ref={coronaMeshRef} geometry={sharedResources.sunCoronaGeo}>
          <shaderMaterial
            vertexShader={SOLAR_CORONA_VERTEX}
            fragmentShader={SOLAR_CORONA_FRAGMENT}
            uniforms={sunUniforms.corona}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Primary Celestial Orbit Pathways (Reused Line instances, zero leaks) */}
      {topicOrbitLines.map(({ id, line }) => (
        <primitive key={`orbit-track-${id}`} object={line} />
      ))}

      {/* ── LEVEL 2 & 3: TOPIC PLANETS AND ORBITING PROJECT MOONS ── */}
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
            {/* 1. Procedural Planet Solid Sphere */}
            <mesh
              ref={(el) => {
                planetMeshRefs.current[hub.id] = el;
              }}
              geometry={sharedResources.planetGeo}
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

            {/* 2. Soft Additive Sun-Aware Fresnel Atmospheric Halo */}
            <mesh geometry={sharedResources.atmosphereGeo}>
              <shaderMaterial
                vertexShader={ATMOSPHERE_VERTEX}
                fragmentShader={ATMOSPHERE_FRAGMENT}
                uniforms={pUniforms.atmosphere}
                transparent
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* 3. Translucent Saturnian Planetary Rings (with Planetary Shadow) */}
            {hub.hasRing && (
              <mesh
                geometry={sharedResources.ringGeo}
                rotation={[Math.PI * 0.38, 0, Math.PI * 0.12]}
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

            {/* 4. Reused Delicate Orbit Tracks for This Planet's Moons */}
            {moonOrbits.map(({ id, line }) => (
              <primitive key={`moon-orbit-track-${id}`} object={line} />
            ))}

            {/* 5. Orbiting Project Moons */}
            {moons.map((moon) => {
              const mUniforms = moonUniformsMap[moon.id];

              return (
                <group
                  key={moon.id}
                  ref={(el) => {
                    moonRefs.current[moon.id] = el;
                  }}
                >
                  {/* Cratered Lunar Regolith Sphere (Fast procedural texture map) */}
                  <mesh
                    geometry={sharedResources.moonGeo}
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
      const premierProjects = ["shadowos", "local-llm", "projectparrot", "zerotrust"];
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

const _approachTargetVec = new THREE.Vector3();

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

    // Aspect-aware framing so outer planets stay fully visible on narrower / split-screen windows
    const aspect = state.viewport.aspect || 1.6;
    const aspectBoost = aspect < 1.38 ? Math.min(1.38 / Math.max(aspect, 0.72), 1.65) : 1.0;

    // Continuous single-camera Z-axis flight straight out of deep space into balanced orbital vantage
    const targetZ = THREE.MathUtils.lerp(64.0, 25.5 * aspectBoost, t);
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
  const [isSoftwareGl] = useState<boolean>(() => detectSoftwareWebGL());
  const [isContextLost, setIsContextLost] = useState(false);

  const hoveredHubRef = useRef<string | null>(null);
  const hoveredProjectRef = useRef<string | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const onSelectProjectRef = useRef(onSelectProject);
  const canvasDomRef = useRef<HTMLCanvasElement | null>(null);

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
      const dom = canvasDomRef.current;
      if (!dom) return;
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
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 pt-7 sm:pt-9 flex justify-end">
          <div className="pointer-events-auto inline-flex items-center gap-3 px-3.5 py-2 rounded-xl border border-starlight-gold/40 bg-[#050814]/88 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.6)] animate-fade-in">
            <span className="font-mono text-xs font-medium tracking-wide text-starlight-gold whitespace-nowrap">
              360° Orbit
              {activeTourProject ? ` · ${activeTourProject.name}` : ""}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                stopSolarTour();
              }}
              className="font-mono text-[11px] px-2.5 py-1 rounded-lg border border-white/15 bg-white/[0.06] text-slate-200 hover:text-white hover:border-rose-400/60 hover:bg-rose-500/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      <Canvas
        frameloop={shouldRenderFrames ? "always" : "never"}
        dpr={isSoftwareGl ? 1 : [1, 1.5]}
        camera={{ position: [0, 20, 64], fov: 46 }}
        gl={{
          antialias: !isSoftwareGl,
          alpha: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl, scene, camera }) => {
          const dom = gl.domElement;
          canvasDomRef.current = dom;
          dom.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            setIsContextLost(true);
          });
          dom.addEventListener("webglcontextrestored", () => {
            setIsContextLost(false);
          });
          if (!isSoftwareGl) {
            gl.compile(scene, camera);
          }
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
          maxDistance={52}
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
          hoveredHubRef={hoveredHubRef}
          hoveredProjectRef={hoveredProjectRef}
          setHoveredHubId={setHoveredHubId}
          setHoveredProjectId={setHoveredProjectId}
          onSelectProject={handleSelectProject}
          labelRefs={labelRefs}
        />
      </Canvas>

      {/* GPU-Composited Screen-Space Label Layer (Zero scale() repaints, Zero Drei portals) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10 select-none">
        {/* 1. Central Sun Label (Quiet unboxed core telemetry) */}
        <div
          ref={(el) => bindLabelRef("sun", el)}
          className="absolute left-0 top-0 z-10 will-change-transform [contain:layout_style]"
        >
          <span className="font-mono text-[9px] font-medium text-starlight-gold/80 tracking-[0.28em] uppercase whitespace-nowrap drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
            Galactic Core
          </span>
        </div>

        {/* 2. Topic Planet Labels (Sleek architectural domain tags) */}
        {TOPIC_SYSTEMS.map((hub) => {
          const isHubHovered = hoveredHubId === hub.id;
          return (
            <div
              key={`label-hub-${hub.id}`}
              ref={(el) => bindLabelRef(`hub:${hub.id}`, el)}
              className="absolute left-0 top-0 z-[15] will-change-transform [contain:layout_style]"
            >
              <div
                className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] px-2 py-0.5 rounded-md border whitespace-nowrap pointer-events-none transition-colors duration-150"
                style={{
                  color: isHubHovered ? "#ffffff" : "#e2e8f0",
                  background: isHubHovered
                    ? "rgba(8, 13, 30, 0.92)"
                    : "rgba(4, 8, 20, 0.78)",
                  borderColor: isHubHovered ? `${hub.colorHex}cc` : "rgba(255, 255, 255, 0.12)",
                  boxShadow: isHubHovered
                    ? `0 2px 14px ${hub.colorHex}40`
                    : "0 2px 8px rgba(0, 0, 0, 0.55)",
                }}
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: hub.colorHex }}
                />
                <span>{hub.name}</span>
              </div>
            </div>
          );
        })}

        {/* 3. Orbiting Project Moon Labels (Single-line clean tags without nested double-pills) */}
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
              <div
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
                    : "pointer-events-none opacity-75"
                } transition-all duration-150 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border`}
                style={{
                  background: isMoonHovered
                    ? "rgba(11, 17, 38, 0.94)"
                    : "rgba(4, 8, 20, 0.76)",
                  borderColor: isMoonHovered ? `${hub.colorHex}cc` : "rgba(255, 255, 255, 0.10)",
                  boxShadow: isMoonHovered
                    ? `0 4px 16px ${hub.colorHex}45`
                    : "0 2px 6px rgba(0, 0, 0, 0.5)",
                }}
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: hub.colorHex,
                    opacity: isMoonHovered ? 1 : 0.8,
                  }}
                />
                <span
                  className={`font-mono text-[9.5px] font-medium whitespace-nowrap tracking-wide transition-colors duration-150 ${
                    isMoonHovered ? "text-white" : "text-slate-200/95"
                  }`}
                >
                  {moon.name}
                </span>
                {isInteractive && isMoonHovered && (
                  <span
                    aria-hidden="true"
                    className="font-mono text-[9px] leading-none"
                    style={{ color: hub.colorHex }}
                  >
                    ↗
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";

/**
 * components/canvas/CosmicBackground.tsx
 *
 * Unified 3D Fly-Through WebGL2 JWST Carina Nebula, Volumetric Parallax Star Tunnel,
 * and Physical 3D Relativistic Black Hole Canvas.
 *
 * Synchronized directly to `flightTelemetry` (`cameraZ`, `velocity`, `bankX/Y`, `pointerX/Y`)
 * so the background cosmos, relativistic black hole punch-through at z = -24,
 * CSS-3D floating stations (Hero, Bio + Portrait), and the Three.js 3D Solar System
 * all inhabit one continuous 3D camera flight corridor.
 */

import React, { useEffect, useRef } from "react";
import { usePortfolioStore } from "@/lib/store/portfolio-store-provider";
import { flightTelemetry } from "@/lib/flightTelemetry";

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_camera_z;
uniform float u_velocity;
uniform vec2 u_bank;
uniform float u_is_mobile;
uniform float u_warp_intensity;
uniform float u_reduced_motion;

// ── Hash & Procedural Noise Primitives ──────────────────────────────
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));

  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// ── Fractal Brownian Motion (Adaptive Octaves) ──────────────────────
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  vec2 shift = vec2(100.0);
  mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
  int octaves = u_is_mobile > 0.5 ? 3 : 5;

  for (int i = 0; i < 5; ++i) {
    if (i >= octaves) break;
    v += a * noise(p);
    p = rot * p * 2.0 + shift;
    a *= 0.5;
  }
  return v;
}

// Fast 3-octave FBM dedicated to relativistic accretion plasma
float fbmPlasma(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; ++i) {
    v += a * noise(p);
    p = rot * p * 2.08 + vec2(13.7, 9.2);
    a *= 0.48;
  }
  return v;
}

// ── Infinite Deep Background Starfield + JWST 6-Point Diffraction ────
vec3 computeDeepStars(vec2 uv, float aspect, float animTime) {
  vec3 stars = vec3(0.0);
  vec2 st = vec2(uv.x * aspect, uv.y);

  // Layer 1: Micro stardust
  vec2 grid1 = st * 300.0;
  vec2 id1 = floor(grid1);
  float h1 = hash(id1);
  if (h1 > 0.981) {
    float d1 = length(fract(grid1) - 0.5);
    float b1 = 1.0 - smoothstep(0.0, 0.20, d1);
    stars += vec3(0.68, 0.78, 0.96) * b1 * 0.55;
  }

  // Layer 2: Medium sharp ionized blue & amber stars
  vec2 grid2 = st * 125.0;
  vec2 id2 = floor(grid2);
  float h2 = hash(id2 + 42.1);
  if (h2 > 0.975) {
    float d2 = length(fract(grid2) - 0.5);
    float b2 = 1.0 - smoothstep(0.0, 0.24, d2);
    vec3 col2 = mix(vec3(0.45, 0.85, 1.0), vec3(1.0, 0.82, 0.45), hash(id2 * 2.3));
    stars += col2 * b2 * 0.85;
  }

  // Layer 3: Iconic JWST 6-Point Hexagonal Diffraction Stars
  vec2 grid3 = st * 44.0;
  vec2 id3 = floor(grid3);
  float h3 = hash(id3 + 91.7);
  if (h3 > 0.984) {
    vec2 fpos = fract(grid3) - 0.5;
    float d3 = length(fpos);
    float twinkle = 0.76 + 0.24 * sin(animTime * 2.2 + h3 * 6.2831);

    float core = (1.0 - smoothstep(0.0, 0.11, d3)) * 1.45;
    float halo = (1.0 - smoothstep(0.0, 0.24, d3)) * 0.26;

    float s1 = max(0.0, 1.0 - abs(fpos.x) * 12.0) * max(0.0, 1.0 - abs(fpos.y) * 95.0);
    vec2 r60 = vec2(fpos.x * 0.5 - fpos.y * 0.866, fpos.x * 0.866 + fpos.y * 0.5);
    float s2 = max(0.0, 1.0 - abs(r60.x) * 12.0) * max(0.0, 1.0 - abs(r60.y) * 95.0);
    vec2 r120 = vec2(fpos.x * 0.5 + fpos.y * 0.866, -fpos.x * 0.866 + fpos.y * 0.5);
    float s3 = max(0.0, 1.0 - abs(r120.x) * 12.0) * max(0.0, 1.0 - abs(r120.y) * 95.0);

    float spikes = (s1 + s2 + s3) * 0.42;

    vec3 col3 = mix(
      vec3(1.0, 0.78, 0.35),
      vec3(0.55, 0.88, 1.0),
      hash(id3 * 4.7)
    );
    if (h3 > 0.994) col3 = vec3(1.0, 0.98, 0.95);

    stars += col3 * (core + halo + spikes) * twinkle * 1.1;
  }

  return stars;
}

// ── True 3D Forward-Rushing Parallax Star Tunnel ────────────────────
vec3 compute3DParallaxStars(vec2 centered, float travel, float streakStrength, float animTime) {
  vec3 accum = vec3(0.0);
  int numLayers = u_is_mobile > 0.5 ? 3 : 5;

  float radialDist = length(centered);
  vec2 radialDir = radialDist > 0.0001 ? centered / radialDist : vec2(1.0, 0.0);
  vec2 radialPerp = vec2(-radialDir.y, radialDir.x);

  for (int i = 0; i < 5; ++i) {
    if (i >= numLayers) break;
    float fi = float(i);
    // Depth z cycles from 1.0 (far deep space ahead) down to 0.0 (passing camera lens)
    float phase = fract(fi * 0.2 + travel * 0.026 + animTime * 0.004);
    float z = 1.0 - phase;

    // Perspective projection divides by depth so stars stream radially outward past the camera
    float perspScale = mix(0.22, 6.2, z);
    vec2 p = centered * perspScale + vec2(fi * 17.3, fi * 9.1);
    vec2 cell = floor(p * 3.4);
    vec2 f = fract(p * 3.4) - 0.5;

    vec2 rnd = hash2(cell + fi * 31.7);
    if (rnd.x > 0.64) {
      vec2 starOffset = (rnd - 0.5) * 0.62;
      vec2 diff = f - starOffset;

      // Subtle velocity-driven radial elongation when cruising briskly
      float along = dot(diff, radialDir);
      float across = dot(diff, radialPerp);
      float streakScale = 1.0 + streakStrength * (1.0 - z) * clamp(radialDist * 2.2, 0.2, 1.8) * 3.8;
      float d = length(vec2(along / streakScale, across));

      float radius = mix(0.024, 0.008, z) * (1.0 + streakStrength * 0.45);
      float core = 1.0 - smoothstep(0.0, radius, d);
      float halo = (1.0 - smoothstep(0.0, radius * 2.1, d)) * 0.16;

      // Smooth birth in deep distance & clean fade before clipping behind lens
      float depthFade = (1.0 - smoothstep(0.72, 1.0, z)) * smoothstep(0.04, 0.20, z);

      vec3 col = mix(vec3(0.58, 0.86, 1.0), vec3(1.0, 0.80, 0.42), rnd.y);
      if (rnd.x > 0.90) col = vec3(0.86, 0.78, 1.0); // Nebula lavender star
      if (rnd.x > 0.95) col = vec3(1.0, 0.98, 0.95);

      accum += col * (core * 1.4 + halo) * depthFade * (0.65 + 0.55 * streakStrength);
    }
  }

  return accum;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / u_resolution.y;
  float animTime = u_reduced_motion > 0.5 ? 0.0 : u_time;
  float travel = u_reduced_motion > 0.5 ? 0.0 : max(-u_camera_z, 0.0);

  // Subtle camera banking & pointer gimbal offset in UV space
  vec2 mouseShift = (u_mouse - 0.5) * vec2(0.022, 0.016) * (1.0 - u_reduced_motion);
  vec2 bankShift = u_bank * vec2(0.012, 0.008) * (1.0 - u_reduced_motion);

  // ── Physical 3D Black Hole Position (Dead-Center Behind Hero @ z = -24.0) ──
  // dz > 0: black hole is ahead; dz == 0: crossing event horizon; dz < 0: behind camera
  float dz = u_camera_z - (-24.0);
  float bhActive = smoothstep(-40.0, -27.5, u_camera_z);
  float bhLift = 1.0 - smoothstep(-14.0, 0.0, u_camera_z);
  vec2 bhCenterUV = vec2(0.5, mix(0.485, 0.50, bhLift)) + mouseShift + bankShift;

  vec2 relBH = (uv - bhCenterUV) * vec2(aspect, 1.0);
  float distBH = length(relBH);

  // True perspective angular scaling as camera flies from z=0 -> z=-24 -> z=-36
  float effectiveDz = max(dz, 2.2);
  float perspScale = u_reduced_motion > 0.5
    ? (1.0 + bhLift * 1.2)
    : (24.0 / effectiveDz);
  // Extra smooth expansion as we punch through dz <= 0 so the photon ring sweeps off all 4 corners
  float punchExpand = u_reduced_motion > 0.5 ? 0.0 : max(-dz, 0.0) * 0.48;
  float rS = (u_is_mobile > 0.5 ? 0.185 : 0.242) * (perspScale + punchExpand);

  // Horizon crossing intensity peak right around z = -20..-31
  float horizonCrossing = (1.0 - smoothstep(-24.0, -15.0, u_camera_z)) * smoothstep(-36.0, -25.0, u_camera_z);

  // ── Relativistic Kerr Gravitational Lensing (Einstein Deflection + Frame-Dragging) ──
  vec2 lensedUV = uv;
  float lensZone = 0.0;
  float einsteinBoost = 1.0;
  float einsteinRim = 0.0;
  vec2 lensTangentUV = vec2(0.0);
  vec2 lensDirUV = vec2(0.0);

  if (bhActive > 0.005 && distBH > 0.0005) {
    float rn = max(distBH / max(rS, 0.001), 0.92);
    float outerFalloff = 1.0 - smoothstep(1.35, 3.85, rn);

    // 1. Inverse-square Einstein radial deflection wrapping background cosmos around rS
    float radialBend = (1.0 / (rn * rn + 0.14)) * outerFalloff;

    // 2. Kerr spacetime frame-dragging swirl pulling background gas & stars into curved arcs
    float twistAngle = (0.78 / (rn * rn + 0.22)) * outerFalloff * bhActive * (1.0 + horizonCrossing * 0.55);
    float cTw = cos(twistAngle);
    float sTw = sin(twistAngle);
    vec2 twistedRel = vec2(
      relBH.x * cTw - relBH.y * sTw,
      relBH.x * sTw + relBH.y * cTw
    );

    vec2 dirBH = relBH / distBH;
    float radialPull = (0.48 + horizonCrossing * 0.28) * rS * bhActive;
    vec2 warpedRel = twistedRel - dirBH * (radialBend * radialPull);
    lensedUV = bhCenterUV + warpedRel * vec2(1.0 / aspect, 1.0);

    // 3. Einstein-ring magnification, rim shimmer & tangential star-arc vectors (restrained luminance)
    lensZone = outerFalloff * bhActive * smoothstep(0.90, 1.04, rn);
    einsteinBoost = 1.0 + 0.22 * exp(-abs(rn - 1.18) * 3.0) * bhActive;
    einsteinRim = exp(-abs(rn - 1.24) * 8.0) * bhActive;
    lensDirUV = dirBH * vec2(1.0 / aspect, 1.0);
    lensTangentUV = vec2(-dirBH.y, dirBH.x) * vec2(1.0 / aspect, 1.0);
  }

  // ── Nebula Depth Zoom & Early-Exit Dispersion ─────────────────────
  // Carina nebula remains lush through Hero & Bio, then disperses cleanly into deep void
  // before the 3D Solar System arrives (early GPU exit for u_camera_z < -94).
  float nebulaAlpha = smoothstep(-94.0, -68.0, u_camera_z);
  float bioCorridor = (1.0 - smoothstep(-48.0, -34.0, u_camera_z)) * smoothstep(-76.0, -60.0, u_camera_z);

  float effectiveWarp = clamp(
    u_warp_intensity + u_velocity * 0.48 + horizonCrossing * 0.65 * (1.0 - u_reduced_motion),
    0.0,
    1.5
  );

  float zoomScale = 1.0 + travel * 0.018 + effectiveWarp * 0.35;
  vec2 scrolledUV = (lensedUV - 0.5 + bankShift * 0.7) / zoomScale + 0.5;

  // 1. Deep Space Void Base (#030712)
  vec3 baseVoid = vec3(0.012, 0.018, 0.040);

  // 2. Combined Deep Static Stars (with Einstein-Ring Tangential Arcs) + 3D Parallax Star Tunnel
  vec2 centered = (lensedUV - 0.5 - mouseShift * 0.6 - bankShift * 0.5) * vec2(aspect, 1.0);
  vec3 deepStars = computeDeepStars(scrolledUV, aspect, animTime);
  if (lensZone > 0.05) {
    float arcStep = 0.0085 * lensZone;
    vec3 arcL = computeDeepStars(scrolledUV + lensTangentUV * arcStep, aspect, animTime);
    vec3 arcR = computeDeepStars(scrolledUV - lensTangentUV * arcStep, aspect, animTime);
    vec3 chromaStars = vec3(
      computeDeepStars(scrolledUV + lensDirUV * (0.0045 * lensZone), aspect, animTime).r,
      deepStars.g,
      computeDeepStars(scrolledUV - lensDirUV * (0.0045 * lensZone), aspect, animTime).b
    );
    vec3 lensedStars = (chromaStars * 0.45 + (arcL + arcR) * 0.44) * einsteinBoost;
    deepStars = mix(deepStars, lensedStars, clamp(lensZone * 1.2, 0.0, 1.0));
  }
  vec3 tunnelStars = compute3DParallaxStars(centered, travel, effectiveWarp, animTime) * einsteinBoost;
  vec3 finalColor = baseVoid + deepStars + tunnelStars;

  // Exact Preserved JWST Carina Multi-Spectral Palette
  vec3 cDeepCosmos = vec3(0.010, 0.014, 0.035);
  vec3 cDeepViolet = vec3(0.240, 0.050, 0.480);
  vec3 cNebulaViol = vec3(0.545, 0.361, 0.965); // #8b5cf6
  vec3 cMagenta    = vec3(0.720, 0.120, 0.580); // #b81f94
  vec3 cCyanTeal   = vec3(0.050, 0.720, 0.880); // #0db8e0
  vec3 cAmberGold  = vec3(0.980, 0.620, 0.120); // #fa9e1f
  vec3 cStarGold   = vec3(0.984, 0.749, 0.141); // #fbbf24
  vec3 cCopper     = vec3(0.880, 0.320, 0.060); // #e0520f
  vec3 cHotCore    = vec3(1.000, 0.960, 0.900); // #fff5e6

  // 3. High-Definition JWST Carina Nebula (Gravitationally Lensed & Magnified Around Singularity)
  vec3 sampledNebula = vec3(0.0);
  float sampledGas = 0.0;
  if (nebulaAlpha > 0.001) {
    vec2 p = (scrolledUV - 0.5) * vec2(aspect, 1.0) * 1.85 + vec2(12.5, 7.3) + vec2(travel * 0.004, -travel * 0.003);
    float slowTime = animTime * 0.040;

    vec2 q = vec2(
      fbm(p + slowTime * 0.65),
      fbm(p + vec2(5.2, 1.3) + slowTime * 0.75)
    );

    vec2 r = vec2(
      fbm(p + 3.2 * q + vec2(1.7, 9.2) + slowTime * 0.95),
      fbm(p + 3.2 * q + vec2(8.3, 2.8) + slowTime * 1.05)
    );

    float f = fbm(p + 3.0 * r);

    float ridgeQ = 1.0 - abs(q.x * 2.0 - 1.0);
    float ridgeR = 1.0 - abs(r.y * 2.0 - 1.0);
    float ridgeFilament = pow(ridgeQ * ridgeR, 1.4) * 2.5;

    float gasMask = smoothstep(0.28, 0.78, f);

    vec3 nebulaCol = mix(cDeepCosmos, cDeepViolet, gasMask);
    nebulaCol = mix(nebulaCol, cMagenta, clamp((length(q) - 0.3) * 1.2, 0.0, 1.0) * gasMask);
    nebulaCol = mix(nebulaCol, cCyanTeal, clamp(pow(r.x, 2.2) * 1.6, 0.0, 1.0) * gasMask * 0.85);

    float ridgeCrest = smoothstep(0.55, 0.92, ridgeFilament * f);
    vec3 ridgeCol = mix(cCopper, cAmberGold, clamp(r.y * 1.4, 0.0, 1.0));
    nebulaCol = mix(nebulaCol, ridgeCol, ridgeCrest * 0.90);

    float stellarCore = smoothstep(0.76, 0.98, f * length(r));
    nebulaCol = mix(nebulaCol, cHotCore, stellarCore * 0.92);

    sampledNebula = nebulaCol;
    sampledGas = gasMask;

    // Subtle gravitational refraction rim where background nebula gas bends around Einstein ring
    vec3 causticTint = mix(cNebulaViol, cCyanTeal, 0.35 + 0.35 * ridgeCrest) * einsteinRim * (0.10 + 0.16 * gasMask);

    // Keep background nebula luminous and velvety behind Hero & Bio without over-brightening
    float heroNebulaCalm = 1.0 - 0.10 * smoothstep(-14.0, 0.0, u_camera_z);
    float bioReadabilityDim = 1.0 - 0.25 * bioCorridor;
    finalColor += (nebulaCol * gasMask * 1.16 * einsteinBoost + causticTint) * (nebulaAlpha * bioReadabilityDim * heroNebulaCalm);
  }

  // 4. Physical 3D Relativistic Volumetric Black Hole (z = -24)
  if (bhActive > 0.002) {
    float tiltAngle = -0.225;
    float ct = cos(tiltAngle);
    float st = sin(tiltAngle);
    vec2 pRot = vec2(relBH.x * ct - relBH.y * st, relBH.x * st + relBH.y * ct);

    float rNorm = distBH / max(rS, 0.001);

    // Event horizon shadow opens smoothly as we fly straight through the singularity
    float coreReveal = 1.0 - smoothstep(-28.0, -21.0, u_camera_z); // 0 approaching -> 1 punching through
    float shadowMask = smoothstep(0.95, 1.06, rNorm);
    vec3 voidCore = vec3(0.004, 0.006, 0.015);
    float shadowOpacity = bhActive * (1.0 - coreReveal * 0.88);
    finalColor = mix(finalColor, mix(voidCore, finalColor, shadowMask), shadowOpacity);

    // Gravitationally-Lensed Upper & Lower Rear Accretion Arches
    float haloRingDist = abs(rNorm - 1.18);
    float haloBand = exp(-haloRingDist * 4.6) * smoothstep(0.92, 1.05, rNorm);
    float haloAngle = atan(pRot.y, pRot.x);
    float haloNoise = fbmPlasma(vec2(haloAngle * 2.2 - animTime * 0.35, rNorm * 4.5));
    float haloPolarMask = 0.55 + 0.45 * smoothstep(0.05, 0.65, abs(pRot.y) / max(distBH, 0.001));
    float haloEnergy = haloBand * (0.62 + 0.74 * haloNoise) * haloPolarMask;

    // Portfolio + Carina Nebula-Fed Plasma Tokens
    vec3 cLavender    = vec3(0.769, 0.710, 0.992); // #c4b5fd (nebula-lavender)
    vec3 cIndigo      = vec3(0.320, 0.335, 0.820); // deep pulsar-indigo
    vec3 cNebMagenta  = mix(cNebulaViol, cMagenta, 0.52); // soft Carina rose-violet
    vec3 cWarmGold    = mix(cAmberGold, cStarGold, 0.55); // Carina dust-ridge gold

    float haloRadialT = clamp((rNorm - 1.02) / 0.95, 0.0, 1.0);
    vec3 haloColor = mix(cLavender, cNebulaViol, smoothstep(0.0, 0.32, haloRadialT));
    haloColor = mix(haloColor, cNebMagenta, smoothstep(0.24, 0.68, haloRadialT) * 0.62);
    haloColor = mix(haloColor, cDeepViolet, smoothstep(0.62, 1.0, haloRadialT));
    haloColor = mix(haloColor, cCyanTeal, smoothstep(0.26, 0.84, haloRadialT) * smoothstep(0.38, 0.82, haloNoise) * 0.48);
    haloColor = mix(haloColor, cWarmGold, (1.0 - smoothstep(0.0, 0.24, haloRadialT)) * 0.38);
    haloColor = mix(haloColor, sampledNebula * 1.15, smoothstep(0.32, 0.92, haloRadialT) * sampledGas * 0.34);

    // Tilted 3D Perspective Equatorial Accretion Disk (Expansive Nebula-Fed Eclipse Sweep)
    vec2 diskCoord = vec2(pRot.x, pRot.y * 2.85);
    float rDisk = length(diskCoord) / max(rS, 0.001);
    float diskAngle = atan(diskCoord.y, diskCoord.x);

    float spiralPhase = diskAngle * 2.0 - log(max(rDisk, 0.5)) * 5.8 - animTime * 0.62;
    float diskTurb = fbmPlasma(vec2(cos(spiralPhase) * 1.45 + rDisk * 1.3, sin(spiralPhase) * 1.45 - animTime * 0.18));
    float fineStreaks = fbmPlasma(vec2(rDisk * 6.5 - animTime * 0.35, diskAngle * 3.0));
    // Secondary spiral wave carrying distinct nebula gas streams into orbit
    float infallStream = fbmPlasma(vec2(cos(spiralPhase * 0.85 + 1.4) * 1.2 + rDisk * 0.95, sin(spiralPhase * 0.85 + 1.4) * 1.2 - animTime * 0.14));

    float diskInner = smoothstep(1.00, 1.28, rDisk);
    float diskOuter = 1.0 - smoothstep(2.25, 4.35, rDisk);
    float diskProfile = diskInner * diskOuter;

    float doppler = 0.78 + 0.44 * smoothstep(-1.0, 1.0, -pRot.x / max(rS * 2.2, 0.001) - 0.15);
    float isFrontHalf = 1.0 - smoothstep(-0.18, 0.12, pRot.y / max(rS, 0.001));
    float rearOcclusion = mix(shadowMask, 1.0, isFrontHalf);
    float diskIntensity = diskProfile * (0.44 + 0.80 * diskTurb * (0.60 + 0.55 * fineStreaks)) * doppler * rearOcclusion;

    // Calm front equatorial glare across center text zone while parked at Hero
    float heroParked = smoothstep(-10.0, -1.5, u_camera_z);
    float centerGlareMask = exp(-pow(pRot.x / max(rS * 1.05, 0.001), 2.0)) * (1.0 - smoothstep(0.20, 0.95, abs(pRot.y) / max(rS, 0.001)));
    diskIntensity *= (1.0 - 0.56 * heroParked * centerGlareMask);

    // Nebula-Fed Spectral Accretion Disk: Lavender/Gold inner plasma drawing in Carina Magenta, Cyan-Teal & Amber Dust
    float diskRadialT = clamp((rDisk - 1.05) / 2.90, 0.0, 1.0);
    vec3 diskColor = mix(cLavender, cNebulaViol, smoothstep(0.0, 0.28, diskRadialT));
    diskColor = mix(diskColor, cIndigo, smoothstep(0.24, 0.62, diskRadialT));
    diskColor = mix(diskColor, cDeepViolet, smoothstep(0.58, 1.0, diskRadialT));

    // Carina magenta-violet nebula ribbons swept into the mid & outer spiral arms
    float magentaFeed = smoothstep(0.16, 0.88, diskRadialT) * smoothstep(0.36, 0.78, infallStream);
    diskColor = mix(diskColor, cNebMagenta, magentaFeed * 0.58);

    // Ionized Carina cyan-teal gas filaments spiraling inward from the nebula
    float cyanFeed = smoothstep(0.22, 0.86, diskRadialT) * smoothstep(0.46, 0.84, diskTurb);
    diskColor = mix(diskColor, cCyanTeal, cyanFeed * 0.46);

    // Warm Carina amber-gold dust ridges superheating along inner/mid Doppler streaks
    float goldFeed = (1.0 - smoothstep(0.02, 0.56, diskRadialT)) * smoothstep(0.40, 0.84, fineStreaks) * clamp(doppler - 0.48, 0.15, 1.0);
    diskColor = mix(diskColor, cWarmGold, goldFeed * 0.68);

    // Direct local nebula gas siphoning seamlessly into the outer rim of the disk
    float localNebulaInfall = smoothstep(0.38, 0.96, diskRadialT) * (0.28 + 0.42 * sampledGas);
    diskColor = mix(diskColor, max(sampledNebula * 1.25, cDeepViolet), localNebulaInfall * 0.65);

    // Crisp, Luminous Photon Ring hugging the Event Horizon (Glowing without blinding)
    float photonRing = exp(-abs(rNorm - 1.02) * 33.0) * (1.12 + horizonCrossing * 0.34);
    float innerHaloGlow = exp(-abs(rNorm - 1.05) * 11.0) * 0.30;
    float dopplerGold = smoothstep(-0.85, 0.85, -pRot.x / max(rS * 1.4, 0.001));
    vec3 ringCoreTint = mix(cLavender, cWarmGold, dopplerGold * 0.48);
    vec3 photonCol = mix(ringCoreTint, cHotCore, 0.42) * photonRing + mix(cNebulaViol, cCyanTeal, 0.25) * innerHaloGlow;

    // Soft nebula-blended tidal aura merging the outer accretion edge into surrounding Carina clouds
    float outerAura = exp(-max(rNorm - 1.15, 0.0) * 1.65) * 0.24 * shadowMask;
    vec3 auraTint = mix(mix(cNebulaViol, cCyanTeal, 0.26), max(sampledNebula * 1.15, cNebMagenta), 0.48 * sampledGas);
    vec3 auraCol = auraTint * outerAura;

    vec3 bhComposite = haloColor * haloEnergy * 0.72 + diskColor * diskIntensity * 1.10 + photonCol + auraCol;
    finalColor += bhComposite * bhActive;
  }

  // 5. Event Horizon Punch-Through Peripheral Photon Shockwave (z = -22..-34)
  if (horizonCrossing > 0.002 && u_reduced_motion < 0.5) {
    float edgeRadius = length(centered);
    float shockDist = abs(edgeRadius - mix(0.28, 0.98, 1.0 - smoothstep(-34.0, -21.0, u_camera_z)));
    float shockArc = exp(-shockDist * 14.0) * 0.38 + exp(-shockDist * 4.5) * 0.12;
    vec3 shockCol = mix(cNebulaViol, cStarGold, smoothstep(0.15, 0.85, uv.x));
    finalColor += shockCol * shockArc * horizonCrossing;
  }

  // 6. Distant Emerging Supernova Beacon ahead before Solar System materializes (z = -62..-88)
  float beaconEnv = (1.0 - smoothstep(-74.0, -60.0, u_camera_z)) * smoothstep(-90.0, -76.0, u_camera_z);
  if (beaconEnv > 0.002) {
    float rBeacon = length(centered);
    float coreGlow = exp(-rBeacon * 13.0) * 0.85 + exp(-rBeacon * 4.0) * 0.22;
    vec3 beaconCol = mix(cNebulaViol, cStarGold, exp(-rBeacon * 4.2));
    beaconCol = mix(beaconCol, cHotCore, exp(-rBeacon * 15.0));
    finalColor += beaconCol * coreGlow * beaconEnv * 0.72;
  }

  // Soft celestial edge vignetting (keeps screen edges clear and readable)
  vec2 vigCoord = uv * (1.0 - uv.yx);
  float vig = vigCoord.x * vigCoord.y * 15.0;
  vig = clamp(pow(vig, 0.13), 0.25, 1.0);
  finalColor *= vig;

  // Smooth filmic highlight compression preserving rich glow while preventing white blowout
  finalColor = finalColor / (1.0 + finalColor * 0.38);

  fragColor = vec4(finalColor, 1.0);
}
`;

function createShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error("Shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function CosmicBackground() {
  const isFlythroughActive = usePortfolioStore((s) => s.isFlythroughActive);
  const isMinigameOpen = usePortfolioStore((s) => s.isMinigameOpen);
  const isFlythroughActiveRef = useRef(isFlythroughActive);
  const isMinigameOpenRef = useRef(isMinigameOpen);

  useEffect(() => {
    isFlythroughActiveRef.current = isFlythroughActive;
  }, [isFlythroughActive]);

  useEffect(() => {
    isMinigameOpenRef.current = isMinigameOpen;
  }, [isMinigameOpen]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentWarp = useRef(0);
  const lastTimeRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2", {
      alpha: false,
      depth: false,
      stencil: false,
      antialias: false,
      powerPreference: "high-performance",
    });

    const markCosmicReady = () => {
      if (!flightTelemetry.cosmicBgReady) {
        flightTelemetry.cosmicBgReady = true;
        window.dispatchEvent(new CustomEvent("cosmic-bg-ready"));
      }
    };

    if (!gl) {
      console.warn("WebGL2 not supported, fallback active.");
      markCosmicReady();
      return;
    }

    const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = String(
      gl.getParameter(debugExt ? debugExt.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    );
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);

    let program: WebGLProgram | null = null;
    let vertexShader: WebGLShader | null = null;
    let fragmentShader: WebGLShader | null = null;
    let positionBuffer: WebGLBuffer | null = null;

    let uTimeLoc: WebGLUniformLocation | null = null;
    let uResolutionLoc: WebGLUniformLocation | null = null;
    let uMouseLoc: WebGLUniformLocation | null = null;
    let uCameraZLoc: WebGLUniformLocation | null = null;
    let uVelocityLoc: WebGLUniformLocation | null = null;
    let uBankLoc: WebGLUniformLocation | null = null;
    let uIsMobileLoc: WebGLUniformLocation | null = null;
    let uWarpIntensityLoc: WebGLUniformLocation | null = null;
    let uReducedMotionLoc: WebGLUniformLocation | null = null;
    let isContextLost = false;

    const initPipeline = (): boolean => {
      vertexShader = createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (!vertexShader || !fragmentShader) return false;

      program = gl.createProgram();
      if (!program) return false;
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error("Program link error:", gl.getProgramInfoLog(program));
        return false;
      }

      gl.useProgram(program);

      positionBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      const positions = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

      const positionLocation = gl.getAttribLocation(program, "a_position");
      gl.enableVertexAttribArray(positionLocation);
      gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

      uTimeLoc = gl.getUniformLocation(program, "u_time");
      uResolutionLoc = gl.getUniformLocation(program, "u_resolution");
      uMouseLoc = gl.getUniformLocation(program, "u_mouse");
      uCameraZLoc = gl.getUniformLocation(program, "u_camera_z");
      uVelocityLoc = gl.getUniformLocation(program, "u_velocity");
      uBankLoc = gl.getUniformLocation(program, "u_bank");
      uIsMobileLoc = gl.getUniformLocation(program, "u_is_mobile");
      uWarpIntensityLoc = gl.getUniformLocation(program, "u_warp_intensity");
      uReducedMotionLoc = gl.getUniformLocation(program, "u_reduced_motion");
      return true;
    };

    if (!initPipeline()) {
      markCosmicReady();
      return;
    }

    let isMobileViewport = window.innerWidth < 768;

    const resize = () => {
      if (!canvas) return;
      isMobileViewport = window.innerWidth < 768;
      const maxDpr = isSoftwareGl ? 1.0 : 1.25;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const width = Math.floor(window.innerWidth * dpr);
      const height = Math.floor(window.innerHeight * dpr);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };
    resize();
    window.addEventListener("resize", resize, { passive: true });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
    };
    const handleContextRestored = () => {
      isContextLost = false;
      initPipeline();
      resize();
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);

    let animationFrameId: number;
    lastTimeRef.current = performance.now();
    let lastDrawTime = 0;

    const render = (now: number) => {
      animationFrameId = requestAnimationFrame(render);

      if (document.hidden || isMinigameOpenRef.current || isContextLost) {
        lastTimeRef.current = now;
        return;
      }

      const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1);
      lastTimeRef.current = now;

      const warpFactor = 1.0 - Math.exp(-4.5 * dt);
      const targetWarp = isFlythroughActiveRef.current ? 1.0 : 0.0;
      currentWarp.current += (targetWarp - currentWarp.current) * warpFactor;
      if (Math.abs(currentWarp.current - targetWarp) < 0.001) {
        currentWarp.current = targetWarp;
      }

      const camZ = flightTelemetry.cameraZ;
      const vel = flightTelemetry.velocity;
      const isSettledVoid =
        camZ <= -98.0 &&
        vel < 0.01 &&
        currentWarp.current <= 0.001;

      // Throttle to 10 FPS once settled inside the 3D Solar System so Three.js owns GPU headroom
      if (isSettledVoid && now - lastDrawTime < 100) {
        return;
      }
      lastDrawTime = now;

      // Convert normalized pointer [-1..1] to UV [0..1] (with Y flipped for WebGL)
      const mouseU = flightTelemetry.pointerX * 0.5 + 0.5;
      const mouseV = 0.5 - flightTelemetry.pointerY * 0.5;

      gl.uniform1f(uTimeLoc, now * 0.001);
      gl.uniform2f(uResolutionLoc, canvas.width, canvas.height);
      gl.uniform2f(uMouseLoc, mouseU, mouseV);
      gl.uniform1f(uCameraZLoc, camZ);
      gl.uniform1f(uVelocityLoc, vel);
      gl.uniform2f(uBankLoc, flightTelemetry.bankX, flightTelemetry.bankY);
      gl.uniform1f(uIsMobileLoc, isMobileViewport ? 1.0 : 0.0);
      gl.uniform1f(uWarpIntensityLoc, currentWarp.current);
      gl.uniform1f(uReducedMotionLoc, flightTelemetry.reducedMotion ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      markCosmicReady();
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      window.removeEventListener("resize", resize);

      if (positionBuffer) gl.deleteBuffer(positionBuffer);
      if (program) gl.deleteProgram(program);
      if (vertexShader) gl.deleteShader(vertexShader);
      if (fragmentShader) gl.deleteShader(fragmentShader);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full -z-10 pointer-events-none"
      style={{
        backgroundColor: "#030712",
      }}
      aria-hidden="true"
    />
  );
}

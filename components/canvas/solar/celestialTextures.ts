import * as THREE from "three";

/**
 * components/canvas/solar/celestialTextures.ts
 *
 * Generates a paired 4-biome procedural moon texture atlas (512 x 1024) once on mount:
 *   Band 0 (y:   0..255): Cratered Lunar Basalt (highlands, maria, ejecta rays)
 *   Band 1 (y: 256..511): Cryo-Europa Ice (glacial plains, tectonic fracture lineae)
 *   Band 2 (y: 512..767): Sulfur Volcanic Io (ochre plains, obsidian calderas, lava vents)
 *   Band 3 (y: 768..1023): Hazy Titan (sculpted dunes, dark hydrocarbon seas)
 *
 * Channel packing (both DataTextures use flipY = false for 1:1 texel alignment):
 *   - albedoAtlas (sRGB): RGB = base color, A = night-side emissive intensity (volcanic vents)
 *   - normalAtlas (Linear): RGB = tangent-space normal, A = specular gloss mask
 */

export interface MoonAtlasBundle {
  albedoAtlas: THREE.DataTexture;
  normalAtlas: THREE.DataTexture;
  dispose: () => void;
}

const TILE_W = 256;
const TILE_H = 128;
const TILE_SCALE = TILE_W / 512;
const NUM_BIOMES = 4;
const ATLAS_H = TILE_H * NUM_BIOMES;

let cachedAtlasData: { albedo: Uint8Array; normal: Uint8Array } | null = null;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Fast periodic 2D hash & smooth value noise seamless horizontally across periodX
function hash2Periodic(ix: number, iy: number, periodX: number, seed: number): number {
  const wx = ((ix % periodX) + periodX) % periodX;
  let h = (wx * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoisePeriodic(x: number, y: number, periodX: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const n00 = hash2Periodic(ix, iy, periodX, seed);
  const n10 = hash2Periodic(ix + 1, iy, periodX, seed);
  const n01 = hash2Periodic(ix, iy + 1, periodX, seed);
  const n11 = hash2Periodic(ix + 1, iy + 1, periodX, seed);

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

function fbmPeriodic(
  u: number,
  v: number,
  baseFreqX: number,
  baseFreqY: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoisePeriodic(u * fx, v * fy, fx, seed + o * 97);
    norm += amp;
    fx *= 2;
    fy *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

// Compute seamless tangent-space normals from a float heightfield using Sobel gradients
function bakeNormalsIntoAtlas(
  height: Float32Array,
  specMask: Float32Array,
  normalOut: Uint8Array,
  bandIndex: number,
  strength: number
): void {
  const yOffset = bandIndex * TILE_H;
  for (let y = 0; y < TILE_H; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < TILE_H - 1 ? y + 1 : TILE_H - 1;
    const rowC = y * TILE_W;
    const rowU = ym * TILE_W;
    const rowD = yp * TILE_W;

    for (let x = 0; x < TILE_W; x++) {
      const xm = (x - 1 + TILE_W) % TILE_W;
      const xp = (x + 1) % TILE_W;

      const tl = height[rowU + xm];
      const tc = height[rowU + x];
      const tr = height[rowU + xp];
      const ml = height[rowC + xm];
      const mr = height[rowC + xp];
      const bl = height[rowD + xm];
      const bc = height[rowD + x];
      const br = height[rowD + xp];

      const dX = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dY = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = ((yOffset + y) * TILE_W + x) * 4;
      normalOut[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalOut[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalOut[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalOut[idx + 3] = Math.round(clamp(specMask[rowC + x], 0, 1) * 255);
    }
  }
}

function writeAlbedoPixel(
  out: Uint8Array,
  bandIndex: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  emissive: number
): void {
  const idx = ((bandIndex * TILE_H + y) * TILE_W + x) * 4;
  out[idx] = Math.round(clamp(r, 0, 1) * 255);
  out[idx + 1] = Math.round(clamp(g, 0, 1) * 255);
  out[idx + 2] = Math.round(clamp(b, 0, 1) * 255);
  out[idx + 3] = Math.round(clamp(emissive, 0, 1) * 255);
}

// ---------------------------------------------------------------------------
// Band 0: Cratered Lunar Basalt (Highlands, Dark Maria, Multi-Scale Craters)
// ---------------------------------------------------------------------------
function generateLunarBasaltBand(albedoOut: Uint8Array, normalOut: Uint8Array): void {
  const height = new Float32Array(TILE_W * TILE_H);
  const spec = new Float32Array(TILE_W * TILE_H);
  const ejecta = new Float32Array(TILE_W * TILE_H);
  const maria = new Float32Array(TILE_W * TILE_H);

  for (let y = 0; y < TILE_H; y++) {
    const v = y / TILE_H;
    for (let x = 0; x < TILE_W; x++) {
      const u = x / TILE_W;
      const idx = y * TILE_W + x;
      const macro = fbmPeriodic(u, v, 4, 2, 4, 101);
      const micro = fbmPeriodic(u, v, 32, 16, 3, 211);
      const mareMask = smoothstep(0.46, 0.30, macro);
      maria[idx] = mareMask;
      height[idx] = 0.52 + (macro - 0.5) * 0.26 + (micro - 0.5) * 0.08 - mareMask * 0.14;
      spec[idx] = mix(0.14, 0.22, mareMask);
    }
  }

  // Stamp 125 multi-scale analytic craters with raised rims, shadowed bowls & rebound peaks
  const rand = createRng(42197);
  for (let i = 0; i < 125; i++) {
    const cx = rand() * TILE_W;
    const cy = 14 * TILE_SCALE + rand() * (TILE_H - 28 * TILE_SCALE);
    const isMajor = i < 14;
    const r =
      (isMajor ? 14 + rand() * 20 : i < 48 ? 6 + rand() * 9 : 2.5 + rand() * 4.5) * TILE_SCALE;
    const depth = isMajor ? 0.24 : 0.12 + rand() * 0.08;
    const rimH = depth * 0.44;
    const outerR = r * 1.55;
    const rayAngleOffset = rand() * Math.PI * 2;
    const rayFreq = 5 + Math.floor(rand() * 5);

    const minY = Math.max(0, Math.floor(cy - outerR));
    const maxY = Math.min(TILE_H - 1, Math.ceil(cy + outerR));
    const minX = Math.floor(cx - outerR);
    const maxX = Math.ceil(cx + outerR);

    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      for (let pxRaw = minX; pxRaw <= maxX; pxRaw++) {
        const dx = pxRaw - cx;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > outerR) continue;

        const px = ((pxRaw % TILE_W) + TILE_W) % TILE_W;
        const idx = py * TILE_W + px;
        const rn = d / r;

        if (rn < 1.0) {
          // Smooth parabolic bowl + optional central rebound peak on large basins
          const bowl = (rn * rn - 1.0) * depth;
          const peak = isMajor ? Math.exp(-rn * rn * 18.0) * depth * 0.34 : 0;
          height[idx] += bowl + peak;
          ejecta[idx] = Math.max(ejecta[idx], smoothstep(0.76, 0.98, rn) * 0.55);
        } else {
          // Raised ejecta rim tapering out into faint radial rays
          const t = (rn - 1.0) / 0.55;
          const rimProfile = Math.pow(1.0 - t, 2.2) * rimH;
          height[idx] += rimProfile;
          let rayBoost = Math.pow(1.0 - t, 1.8) * 0.42;
          if (isMajor) {
            const ang = Math.atan2(dy, dx) + rayAngleOffset;
            const rayPattern = 0.5 + 0.5 * Math.sin(ang * rayFreq + Math.sin(ang * 3.0));
            rayBoost += Math.pow(1.0 - t, 1.3) * rayPattern * 0.35;
          }
          ejecta[idx] = Math.max(ejecta[idx], rayBoost);
        }
      }
    }
  }

  for (let y = 0; y < TILE_H; y++) {
    for (let x = 0; x < TILE_W; x++) {
      const idx = y * TILE_W + x;
      const h = clamp(height[idx], 0, 1);
      const m = maria[idx];
      const ej = clamp(ejecta[idx], 0, 1);

      // Highland silver-basalt vs dark maria vs bright ejecta dust
      let r = mix(0.62, 0.28, m);
      let g = mix(0.64, 0.31, m);
      let b = mix(0.70, 0.38, m);

      const shade = 0.78 + h * 0.42;
      r *= shade;
      g *= shade;
      b *= shade;

      r = mix(r, 0.88, ej * 0.65);
      g = mix(g, 0.90, ej * 0.65);
      b = mix(b, 0.95, ej * 0.65);

      writeAlbedoPixel(albedoOut, 0, x, y, r, g, b, 0);
    }
  }

  bakeNormalsIntoAtlas(height, spec, normalOut, 0, 2.6);
}

// ---------------------------------------------------------------------------
// Band 1: Cryo-Europa Fractured Ice (Glacial Plains + Tectonic Lineae)
// ---------------------------------------------------------------------------
function generateCryoIceBand(albedoOut: Uint8Array, normalOut: Uint8Array): void {
  const height = new Float32Array(TILE_W * TILE_H);
  const spec = new Float32Array(TILE_W * TILE_H);
  const crackMask = new Float32Array(TILE_W * TILE_H);

  // Precompute 26 great-circle tectonic fracture planes (3D unit normals)
  const rand = createRng(77123);
  const planes: Array<{ nx: number; ny: number; nz: number; width: number; amp: number; warm: number }> = [];
  for (let i = 0; i < 26; i++) {
    const theta = rand() * Math.PI * 2;
    const z = rand() * 1.7 - 0.85;
    const rad = Math.sqrt(Math.max(0.01, 1 - z * z));
    planes.push({
      nx: rad * Math.cos(theta),
      ny: z,
      nz: rad * Math.sin(theta),
      width: 0.011 + rand() * 0.018,
      amp: 0.14 + rand() * 0.14,
      warm: rand(),
    });
  }

  for (let y = 0; y < TILE_H; y++) {
    const v = y / TILE_H;
    const lat = (v - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);

    for (let x = 0; x < TILE_W; x++) {
      const u = x / TILE_W;
      const lon = u * Math.PI * 2;
      const sx = cosLat * Math.cos(lon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lon);

      const idx = y * TILE_W + x;
      const iceBase = fbmPeriodic(u, v, 8, 4, 4, 307);
      const frostFine = fbmPeriodic(u, v, 32, 16, 2, 419);
      const warp = (fbmPeriodic(u, v, 8, 4, 2, 521) - 0.5) * 0.06;

      let h = 0.56 + (iceBase - 0.5) * 0.12 + (frostFine - 0.5) * 0.04;
      let cVal = 0;
      let warmTint = 0;

      for (let p = 0; p < planes.length; p++) {
        const pl = planes[p];
        const dist = Math.abs(sx * pl.nx + sy * pl.ny + sz * pl.nz + warp);
        if (dist < pl.width * 2.4) {
          const dn = dist / pl.width;
          // Double-ridge cryotectonic groove: recessed dark center + twin bright shoulders
          const groove = Math.exp(-dn * dn * 5.2);
          const ridge = Math.exp(-Math.pow(dn - 1.05, 2) * 5.5);
          h += (ridge * 0.65 - groove * 1.0) * pl.amp;
          const intensity = groove * 0.9 + ridge * 0.25;
          if (intensity > cVal) {
            cVal = intensity;
            warmTint = pl.warm;
          }
        }
      }

      height[idx] = h;
      crackMask[idx] = clamp(cVal, 0, 1);
      // Glossy specular ice plains, rougher mineral lineae
      spec[idx] = mix(0.84, 0.26, crackMask[idx]);

      const frost = smoothstep(0.32, 0.78, iceBase);
      let r = mix(0.64, 0.88, frost);
      let g = mix(0.78, 0.94, frost);
      let b = mix(0.90, 0.99, frost);

      // Subsurface mineral brine along fracture grooves (ochre-rust & deep glacial cyan)
      const brineR = mix(0.36, 0.66, warmTint);
      const brineG = mix(0.54, 0.45, warmTint);
      const brineB = mix(0.68, 0.40, warmTint);

      const cm = crackMask[idx];
      r = mix(r, brineR, cm * 0.78);
      g = mix(g, brineG, cm * 0.78);
      b = mix(b, brineB, cm * 0.78);

      writeAlbedoPixel(albedoOut, 1, x, y, r, g, b, 0);
    }
  }

  bakeNormalsIntoAtlas(height, spec, normalOut, 1, 2.3);
}

// ---------------------------------------------------------------------------
// Band 2: Sulfur Volcanic Io (Ochre Plains, Obsidian Calderas, Lava Vents)
// ---------------------------------------------------------------------------
function generateVolcanicIoBand(albedoOut: Uint8Array, normalOut: Uint8Array): void {
  const height = new Float32Array(TILE_W * TILE_H);
  const spec = new Float32Array(TILE_W * TILE_H);
  const calderaDark = new Float32Array(TILE_W * TILE_H);
  const lavaGlow = new Float32Array(TILE_W * TILE_H);

  for (let y = 0; y < TILE_H; y++) {
    const v = y / TILE_H;
    for (let x = 0; x < TILE_W; x++) {
      const u = x / TILE_W;
      const idx = y * TILE_W + x;
      const n1 = fbmPeriodic(u, v, 6, 3, 4, 613);
      const n2 = fbmPeriodic(u, v, 24, 12, 3, 719);
      height[idx] = 0.50 + (n1 - 0.5) * 0.26 + (n2 - 0.5) * 0.12;
      spec[idx] = 0.18 + n2 * 0.14;
    }
  }

  // Stamp 24 volcanic calderas with dark lava lakes and glowing pinpoint vents
  const rand = createRng(99317);
  for (let i = 0; i < 24; i++) {
    const cx = rand() * TILE_W;
    const cy = 18 * TILE_SCALE + rand() * (TILE_H - 36 * TILE_SCALE);
    const r = (5 + rand() * 11) * TILE_SCALE;
    const outerR = r * 2.1;
    const isActive = i < 13;

    const minY = Math.max(0, Math.floor(cy - outerR));
    const maxY = Math.min(TILE_H - 1, Math.ceil(cy + outerR));
    const minX = Math.floor(cx - outerR);
    const maxX = Math.ceil(cx + outerR);

    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      for (let pxRaw = minX; pxRaw <= maxX; pxRaw++) {
        const dx = pxRaw - cx;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > outerR) continue;
        const px = ((pxRaw % TILE_W) + TILE_W) % TILE_W;
        const idx = py * TILE_W + px;
        const rn = d / r;

        if (rn < 1.0) {
          height[idx] -= (1.0 - rn * rn) * 0.22;
          calderaDark[idx] = Math.max(calderaDark[idx], smoothstep(1.0, 0.45, rn));
          spec[idx] = Math.max(spec[idx], smoothstep(0.9, 0.3, rn) * 0.45);
          if (isActive && rn < 0.55) {
            const vent = smoothstep(0.55, 0.08, rn);
            lavaGlow[idx] = Math.max(lavaGlow[idx], vent);
          }
        } else {
          const t = (rn - 1.0) / 1.1;
          height[idx] += Math.pow(1.0 - t, 2.0) * 0.08;
          calderaDark[idx] = Math.max(calderaDark[idx], Math.pow(1.0 - t, 2.6) * 0.35);
        }
      }
    }
  }

  for (let y = 0; y < TILE_H; y++) {
    const v = y / TILE_H;
    for (let x = 0; x < TILE_W; x++) {
      const u = x / TILE_W;
      const idx = y * TILE_W + x;
      const sulfurNoise = fbmPeriodic(u, v, 8, 4, 3, 827);
      const dark = calderaDark[idx];
      const glow = lavaGlow[idx];

      // Sulfur cream -> ochre -> burnt basalt caldera
      let r = mix(0.68, 0.90, sulfurNoise);
      let g = mix(0.42, 0.78, sulfurNoise);
      let b = mix(0.20, 0.42, sulfurNoise);

      r = mix(r, 0.14, dark * 0.88);
      g = mix(g, 0.11, dark * 0.88);
      b = mix(b, 0.12, dark * 0.88);

      // Glowing magma tint inside active caldera fissures
      r = mix(r, 1.0, glow * 0.9);
      g = mix(g, 0.48, glow * 0.85);
      b = mix(b, 0.12, glow * 0.65);

      writeAlbedoPixel(albedoOut, 2, x, y, r, g, b, glow);
    }
  }

  bakeNormalsIntoAtlas(height, spec, normalOut, 2, 2.5);
}

// ---------------------------------------------------------------------------
// Band 3: Hazy Titan (Wind-Sculpted Dunes + Smooth Hydrocarbon Seas)
// ---------------------------------------------------------------------------
function generateHazyTitanBand(albedoOut: Uint8Array, normalOut: Uint8Array): void {
  const height = new Float32Array(TILE_W * TILE_H);
  const spec = new Float32Array(TILE_W * TILE_H);

  for (let y = 0; y < TILE_H; y++) {
    const v = y / TILE_H;
    for (let x = 0; x < TILE_W; x++) {
      const u = x / TILE_W;
      const idx = y * TILE_W + x;
      const macro = fbmPeriodic(u, v, 4, 2, 4, 911);
      const dunes = Math.sin(u * Math.PI * 36.0 + macro * 9.0) * 0.5 + 0.5;
      const fine = fbmPeriodic(u, v, 24, 12, 2, 1021);

      const seaMask = smoothstep(0.39, 0.31, macro);
      const landH = 0.52 + (macro - 0.36) * 0.36 + (dunes - 0.5) * 0.045 + (fine - 0.5) * 0.04;
      height[idx] = mix(landH, 0.44, seaMask);
      // Dark liquid hydrocarbon seas reflect sleek starlight glint
      spec[idx] = mix(0.20, 0.82, seaMask);

      let r = mix(0.62, 0.80, smoothstep(0.35, 0.78, macro));
      let g = mix(0.46, 0.64, smoothstep(0.35, 0.78, macro));
      let b = mix(0.34, 0.46, smoothstep(0.35, 0.78, macro));

      // Subtle dark wind-blown dune streaks
      const duneShade = 0.90 + dunes * 0.16;
      r *= duneShade;
      g *= duneShade;
      b *= duneShade;

      // Hydrocarbon lake tint
      r = mix(r, 0.16, seaMask);
      g = mix(g, 0.18, seaMask);
      b = mix(b, 0.25, seaMask);

      writeAlbedoPixel(albedoOut, 3, x, y, r, g, b, 0);
    }
  }

  bakeNormalsIntoAtlas(height, spec, normalOut, 3, 1.85);
}

export function createMoonBiomeAtlas(): MoonAtlasBundle {
  const byteLen = TILE_W * ATLAS_H * 4;
  const albedoData = cachedAtlasData ? cachedAtlasData.albedo : new Uint8Array(byteLen);
  const normalData = cachedAtlasData ? cachedAtlasData.normal : new Uint8Array(byteLen);

  if (!cachedAtlasData) {
    // Neutral placeholder texels so moons render cleanly while bands bake across idle slices
    for (let i = 0; i < byteLen; i += 4) {
      albedoData[i] = 132;
      albedoData[i + 1] = 138;
      albedoData[i + 2] = 152;
      albedoData[i + 3] = 0;
      normalData[i] = 128;
      normalData[i + 1] = 128;
      normalData[i + 2] = 255;
      normalData[i + 3] = 64;
    }
  }

  const albedoAtlas = new THREE.DataTexture(albedoData, TILE_W, ATLAS_H, THREE.RGBAFormat);
  albedoAtlas.colorSpace = THREE.SRGBColorSpace;
  albedoAtlas.flipY = false;
  albedoAtlas.wrapS = THREE.RepeatWrapping;
  albedoAtlas.wrapT = THREE.ClampToEdgeWrapping;
  albedoAtlas.minFilter = THREE.LinearMipmapLinearFilter;
  albedoAtlas.magFilter = THREE.LinearFilter;
  albedoAtlas.generateMipmaps = true;
  albedoAtlas.anisotropy = 4;
  albedoAtlas.needsUpdate = true;

  const normalAtlas = new THREE.DataTexture(normalData, TILE_W, ATLAS_H, THREE.RGBAFormat);
  normalAtlas.colorSpace = THREE.NoColorSpace;
  normalAtlas.flipY = false;
  normalAtlas.wrapS = THREE.RepeatWrapping;
  normalAtlas.wrapT = THREE.ClampToEdgeWrapping;
  normalAtlas.minFilter = THREE.LinearMipmapLinearFilter;
  normalAtlas.magFilter = THREE.LinearFilter;
  normalAtlas.generateMipmaps = true;
  normalAtlas.anisotropy = 4;
  normalAtlas.needsUpdate = true;

  let disposed = false;
  let cancelPending: (() => void) | null = null;

  if (!cachedAtlasData) {
    const generators = [
      generateLunarBasaltBand,
      generateCryoIceBand,
      generateVolcanicIoBand,
      generateHazyTitanBand,
    ];
    let step = 0;

    const scheduleNext = (fn: () => void) => {
      if (typeof window !== "undefined" && "requestIdleCallback" in window) {
        const id = (
          window as Window & {
            requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
          }
        ).requestIdleCallback(fn, { timeout: 200 });
        cancelPending = () =>
          (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(id);
      } else {
        const id = setTimeout(fn, 0);
        cancelPending = () => clearTimeout(id);
      }
    };

    const runStep = () => {
      cancelPending = null;
      if (disposed) return;
      generators[step](albedoData, normalData);
      step += 1;
      albedoAtlas.needsUpdate = true;
      normalAtlas.needsUpdate = true;
      if (step < generators.length) {
        scheduleNext(runStep);
      } else {
        cachedAtlasData = { albedo: albedoData, normal: normalData };
      }
    };

    scheduleNext(runStep);
  }

  return {
    albedoAtlas,
    normalAtlas,
    dispose: () => {
      disposed = true;
      cancelPending?.();
      cancelPending = null;
      albedoAtlas.dispose();
      normalAtlas.dispose();
    },
  };
}

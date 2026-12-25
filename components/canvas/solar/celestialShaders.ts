/**
 * components/canvas/solar/celestialShaders.ts
 *
 * Photorealistic sci-fi cinema GLSL shaders tuned for balanced 60 FPS WebGL rendering:
 * - Consistent world-space lighting & view vectors across Sun, Planets, Clouds, Rings & Moons
 * - Analytic surface bump perturbation (zero dFdx/dFdy quad artifacts)
 * - 4-biome tangent-space normal-mapped moons with parent planetshine & eclipse shadows
 * - GPU-driven comet-tapered orbital wakes & Keplerian ecliptic dust
 */

const SHARED_NOISE_GLSL = `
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

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  v += a * vnoise(p); p = p * 2.03 + vec3(17.1, 31.7, 11.3); a *= 0.5;
  v += a * vnoise(p); p = p * 2.05 + vec3(9.4, 23.2, 41.9); a *= 0.5;
  v += a * vnoise(p);
  return v;
}
`;

// ---------------------------------------------------------------------------
// 1A. Central Sun: Convective Solar Photosphere (Granulation, Sunspots, Limb Darkening)
// ---------------------------------------------------------------------------
export const SOLAR_CORE_VERTEX = `
uniform float u_time;
uniform float u_motion;
varying vec3 vPosition;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vPosition = position;
  // Subtle plasma convection breathing along the limb
  float ripple = sin(position.x * 5.2 + u_time * 1.4) * cos(position.y * 5.2 - u_time * 1.1) * sin(position.z * 5.2 + u_time * 0.9);
  vec3 displaced = position + normal * (ripple * 0.014 * u_motion);

  vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const SOLAR_CORE_FRAGMENT = `
uniform float u_time;
uniform float u_motion;
varying vec3 vPosition;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;
${SHARED_NOISE_GLSL}

void main() {
  vec3 p = normalize(vPosition);
  float t = u_time * mix(0.18, 1.0, u_motion);

  // Domain-warped convective flow field
  vec3 flow = vec3(
    vnoise(p * 3.4 + vec3(t * 0.10, -t * 0.07, t * 0.05)),
    vnoise(p * 3.4 + vec3(-t * 0.08, t * 0.11, 13.7)),
    vnoise(p * 3.4 + vec3(21.3, t * 0.06, -t * 0.09))
  );
  vec3 wp = p + flow * 0.16;

  // Cellular solar granulation: bright convective cells separated by narrow cooler intergranular lanes
  float macroCell = 1.0 - abs(vnoise(wp * 5.2 + vec3(0.0, t * 0.14, t * 0.06)));
  float fineCell  = 1.0 - abs(vnoise(wp * 13.5 - vec3(t * 0.22, t * 0.08, -t * 0.15)));
  float microTurbulence = vnoise(wp * 26.0 + vec3(t * 0.28)) * 0.5 + 0.5;
  float granules = pow(macroCell, 1.35) * 0.52 + pow(fineCell, 1.55) * 0.34 + microTurbulence * 0.14;

  // Active magnetic latitude sunspot groups (umbra + penumbra + surrounding bright faculae)
  float latBand = exp(-pow((abs(p.y) - 0.26) / 0.24, 2.0));
  float spotField = fbm3(p * 4.1 + vec3(t * 0.02, 0.0, -t * 0.015));
  float umbra = smoothstep(-0.34, -0.58, spotField) * latBand;
  float penumbra = smoothstep(-0.20, -0.44, spotField) * latBand * (1.0 - umbra * 0.65);
  float faculae = smoothstep(-0.22, -0.06, spotField) * smoothstep(0.14, -0.08, spotField) * latBand;

  float temp = clamp(granules * 1.06 + faculae * 0.28 - penumbra * 0.36 - umbra * 0.64, 0.0, 1.25);

  // Physical Eddington limb darkening: incandescent center rolling smoothly into deep fiery amber at the horizon
  float NdotV = clamp(dot(normalize(vWorldNormal), normalize(vWorldViewDir)), 0.0, 1.0);
  float limbDarkening = 0.24 + 0.76 * pow(NdotV, 0.58);
  float limbSoft = smoothstep(0.0, 0.22, NdotV);

  // Physical solar blackbody color ramp
  vec3 umbraDark    = vec3(0.24, 0.04, 0.01);
  vec3 deepCopper   = vec3(0.86, 0.24, 0.04);
  vec3 solarAmber   = vec3(1.00, 0.58, 0.14);
  vec3 solarGold    = vec3(1.00, 0.84, 0.40);
  vec3 photosphereW = vec3(1.00, 0.98, 0.92);

  vec3 col = mix(umbraDark, deepCopper, smoothstep(0.04, 0.26, temp));
  col = mix(col, solarAmber, smoothstep(0.26, 0.54, temp));
  col = mix(col, solarGold, smoothstep(0.54, 0.80, temp));
  col = mix(col, photosphereW, smoothstep(0.78, 1.08, temp));

  // Blend extreme grazing edge gently toward deep amber-orange to eliminate hard pixel step into corona
  col *= limbDarkening;
  col += photosphereW * pow(NdotV, 3.4) * 0.24;
  col = mix(vec3(0.95, 0.36, 0.08), col, limbSoft);

  gl_FragColor = vec4(col * 1.08, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 1B. Central Sun: Volumetric Inner Corona with Radial Streamers
// ---------------------------------------------------------------------------
export const SOLAR_CORONA_VERTEX = `
varying vec3 vPosition;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vPosition = position;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const SOLAR_CORONA_FRAGMENT = `
uniform float u_time;
uniform float u_motion;
varying vec3 vPosition;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;
${SHARED_NOISE_GLSL}

void main() {
  // BackSide shell: dot(-N, V) peaks softly at photosphere rim and feathers smoothly to 0
  float viewEdge = clamp(dot(-normalize(vWorldNormal), normalize(vWorldViewDir)), 0.0, 1.0);
  float glowFalloff = pow(viewEdge, 1.95);

  vec3 dir = normalize(vPosition);
  float t = u_time * mix(0.18, 1.0, u_motion);

  // Subtle radial coronal streamers
  float stream1 = vnoise(dir * 5.2 + vec3(0.0, t * 0.26, -t * 0.14)) * 0.5 + 0.5;
  float stream2 = vnoise(dir * 10.5 - vec3(t * 0.34, 0.0, t * 0.18)) * 0.5 + 0.5;
  float streamers = 0.66 + stream1 * 0.30 + stream2 * 0.18;

  vec3 innerGold = vec3(1.00, 0.78, 0.34);
  vec3 midAmber  = vec3(0.96, 0.44, 0.12);
  vec3 outerViol = vec3(0.54, 0.34, 0.92);

  vec3 col = mix(outerViol, midAmber, smoothstep(0.05, 0.42, glowFalloff));
  col = mix(col, innerGold, smoothstep(0.32, 0.86, glowFalloff * streamers));

  float alpha = clamp(glowFalloff * streamers * 0.88, 0.0, 0.92);
  gl_FragColor = vec4(col * 1.38, alpha);
}
`;

// ---------------------------------------------------------------------------
// 1C. Central Sun: Chromospheric Prominence / Solar Flare Arch Shader
// ---------------------------------------------------------------------------
export const SOLAR_FLARE_VERTEX = `
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const SOLAR_FLARE_FRAGMENT = `
uniform float u_time;
uniform float u_phase;
uniform float u_motion;
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;
${SHARED_NOISE_GLSL}

void main() {
  float t = u_time * mix(0.2, 1.0, u_motion);
  float footFade = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);

  // Wispy cylindrical cross-section so prominence reads as fine gossamer plasma, not a solid tube
  float tubeCore = pow(clamp(abs(dot(normalize(vWorldNormal), normalize(vWorldViewDir))), 0.0, 1.0), 1.6);

  // High-frequency magnetic filament erosion
  float flow1 = vnoise(vec3(vUv.x * 9.0 - t * 0.55 + u_phase, vUv.y * 5.5, t * 0.18 + u_phase)) * 0.5 + 0.5;
  float flow2 = vnoise(vec3(vUv.x * 19.0 + t * 0.42, vUv.y * 9.0, u_phase * 2.1)) * 0.5 + 0.5;
  float filament = smoothstep(0.38, 0.88, flow1 * 0.62 + flow2 * 0.38);

  float pulse = 0.62 + 0.38 * sin(t * 0.85 + u_phase * 6.2831);

  vec3 coolCrimson = vec3(0.92, 0.22, 0.06);
  vec3 brightAmber = vec3(1.00, 0.58, 0.16);
  vec3 hotCore     = vec3(1.00, 0.88, 0.58);

  vec3 col = mix(coolCrimson, brightAmber, filament);
  col = mix(col, hotCore, pow(tubeCore * filament, 2.0) * 0.65);

  float alpha = footFade * tubeCore * filament * pulse * 0.42;
  gl_FragColor = vec4(col * 1.35, alpha);
}
`;

// ---------------------------------------------------------------------------
// 1D. Central Sun: Camera-Aligned Optical Halo & 6-Point JWST Diffraction Rays
// ---------------------------------------------------------------------------
export const SOLAR_HALO_VERTEX = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const SOLAR_HALO_FRAGMENT = `
uniform float u_time;
uniform float u_motion;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  float t = u_time * mix(0.12, 1.0, u_motion);
  float angle = atan(p.y, p.x);

  // Multi-scale exponential optical corona bridging seamlessly across the photosphere limb
  float innerGlow = exp(-r * 3.8) * 0.88;
  float midScatter = exp(-r * 2.1) * 0.38;
  float outerVeil = pow(max(0.0, 1.0 - r), 2.6) * 0.14;

  // Understated 6-point optical diffraction rays (subtle, never flashy star stickers)
  float rot = t * 0.02;
  float c0 = cos(rot);
  float s0 = sin(rot);
  vec2 rp = vec2(p.x * c0 - p.y * s0, p.x * s0 + p.y * c0);

  vec2 r60  = vec2(rp.x * 0.5 - rp.y * 0.866025, rp.x * 0.866025 + rp.y * 0.5);
  vec2 r120 = vec2(rp.x * 0.5 + rp.y * 0.866025, -rp.x * 0.866025 + rp.y * 0.5);

  float sp1 = exp(-abs(rp.y) * 58.0) * exp(-abs(rp.x) * 3.4);
  float sp2 = exp(-abs(r60.y) * 58.0) * exp(-abs(r60.x) * 3.4);
  float sp3 = exp(-abs(r120.y) * 58.0) * exp(-abs(r120.x) * 3.4);
  float spikes = (sp1 + sp2 + sp3) * smoothstep(0.14, 0.30, r) * 0.16;

  // Subtle slow coronal streamer rays
  float rayMod = 0.86 + 0.14 * sin(angle * 7.0 + t * 0.35) * cos(angle * 4.0 - t * 0.22);

  vec3 coreCream  = vec3(1.00, 0.94, 0.78);
  vec3 warmGold   = vec3(1.00, 0.68, 0.22);
  vec3 deepAmber  = vec3(0.92, 0.38, 0.12);
  vec3 nebulaTint = vec3(0.56, 0.36, 0.96);

  vec3 col = mix(coreCream, warmGold, smoothstep(0.14, 0.42, r));
  col = mix(col, deepAmber, smoothstep(0.38, 0.68, r));
  col = mix(col, nebulaTint, smoothstep(0.52, 0.95, r) * 0.62);

  float edgeFade = smoothstep(1.0, 0.62, r);
  float intensity = ((innerGlow + midScatter + outerVeil) * rayMod + spikes) * edgeFade;

  gl_FragColor = vec4(col * intensity * 1.25, intensity);
}
`;

// ---------------------------------------------------------------------------
// 2A. Topic Planets: 5 Photorealistic Archetypes with Analytic Bump, Twilight & Nightglow
// ---------------------------------------------------------------------------
export const PLANET_VERTEX = `
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vLocalPos = position;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const PLANET_FRAGMENT = `
uniform float u_time;
uniform float u_motion;
uniform vec3 u_color;
uniform float u_type; // 0: Jovian, 1: Volcanic, 2: Saturnian Gold, 3: Oceanic Terra, 4: Crystalline Ice
uniform float u_hover;
uniform vec3 u_planetWorldPos;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;
${SHARED_NOISE_GLSL}

// Lightweight biome elevation evaluator used both for albedo and analytic tangent-space bump
float evalBiomeHeight(vec3 p, float t, float bType) {
  if (bType < 0.5) {
    // Jovian cloud band altitude + vortex swirl
    float swirl = fbm3(p * 4.2 + vec3(t * 0.04, 0.0, 0.0));
    float bands = sin(p.y * 22.0 + swirl * 3.4);
    float fine = vnoise(p * 11.0 + vec3(t * 0.06, swirl, 0.0));
    return bands * 0.55 + fine * 0.35;
  } else if (bType < 1.5) {
    // Volcanic fractured tectonic basalt crust
    float ridge = 1.0 - abs(vnoise(p * 6.4));
    float crag = fbm3(p * 9.5);
    return ridge * 0.65 + crag * 0.45;
  } else if (bType < 2.5) {
    // Saturnian laminar shear bands
    float shear = vnoise(p * 3.6 + vec3(0.0, t * 0.025, 0.0));
    return sin(p.y * 28.0 + shear * 1.9) * 0.6 + vnoise(p * 12.0) * 0.2;
  } else if (bType < 3.5) {
    // Oceanic Terra continents & mountain ranges
    float cont = fbm3(p * 3.1 + vec3(1.7, -0.4, 2.3));
    float mtn = max(0.0, cont - 0.04) * (1.0 + abs(vnoise(p * 12.0)) * 0.9);
    return smoothstep(0.02, 0.55, mtn);
  } else {
    // Crystalline Ice cryotectonic lineae & glacial basins
    float lineae = 1.0 - abs(vnoise(p * 7.2 + vec3(2.4)));
    float ice = fbm3(p * 4.8);
    return pow(lineae, 2.4) * 0.72 + ice * 0.28;
  }
}

void main() {
  vec3 p = normalize(vLocalPos);
  vec3 baseN = normalize(vWorldNormal);
  vec3 viewDir = normalize(vWorldViewDir);
  float t = u_time * mix(0.2, 1.0, u_motion);

  // Build local orthonormal tangent basis on unit sphere for smooth bump perturbation
  vec3 refUp = abs(p.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 localT = normalize(cross(refUp, p));
  vec3 localB = cross(p, localT);

  // Analytic finite-difference height gradient (artifact-free across curved silhouettes)
  float eps = 0.018;
  float hC = evalBiomeHeight(p, t, u_type);
  float hT = evalBiomeHeight(normalize(p + localT * eps), t, u_type);
  float hB = evalBiomeHeight(normalize(p + localB * eps), t, u_type);
  float dHT = (hT - hC) / eps;
  float dHB = (hB - hC) / eps;

  // Transform tangent basis to world space via world normal
  vec3 wUp = abs(baseN.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 wT = normalize(cross(wUp, baseN));
  vec3 wB = cross(baseN, wT);

  // Solar lighting geometry from central star [0, 0, 0]
  vec3 lightDir = normalize(-u_planetWorldPos);
  float macroNdotL = dot(baseN, lightDir);

  float bumpStrength = 0.055;
  float specMask = 0.25;
  float specPower = 26.0;
  vec3 surfaceColor = u_color;
  vec3 emissiveColor = vec3(0.0);
  vec3 twilightTint = vec3(0.95, 0.48, 0.28);

  // ── Type 0: AI & ML (Jovian Storm Giant with Great Anticyclonic Vortex) ──
  if (u_type < 0.5) {
    bumpStrength = 0.036;
    float swirl = fbm3(p * 4.4 + vec3(t * 0.045, 0.0, 0.0));
    float bands = sin(p.y * 23.0 + swirl * 3.3);
    float jetStreams = sin(p.y * 46.0 - swirl * 2.2) * 0.5 + 0.5;
    float storms = fbm3(p * 8.6 + vec3(t * 0.05, -t * 0.02, 0.0));

    // Great Storm Vortex centered near southern tropical belt
    vec3 stormCenter = normalize(vec3(0.84, -0.24, 0.48));
    vec3 dStorm = p - stormCenter;
    float stormDist = length(vec3(dStorm.x * 0.82, dStorm.y * 1.55, dStorm.z * 0.82));
    float vortexMask = smoothstep(0.30, 0.04, stormDist);
    float vortexSpiral = sin(stormDist * 34.0 - t * 0.55 + storms * 3.0) * 0.5 + 0.5;

    vec3 deepIndigo = vec3(0.20, 0.11, 0.44);
    vec3 nebulaViol = mix(u_color, vec3(0.68, 0.56, 0.98), 0.26);
    vec3 lavenderMist = vec3(0.92, 0.86, 1.00);
    vec3 stormRoseGold = vec3(0.96, 0.66, 0.76);

    surfaceColor = mix(deepIndigo, nebulaViol, smoothstep(-0.62, 0.42, bands));
    surfaceColor = mix(surfaceColor, lavenderMist, smoothstep(0.22, 0.78, storms * bands + jetStreams * 0.34) * 0.82);
    surfaceColor = mix(surfaceColor, mix(stormRoseGold, lavenderMist, vortexSpiral * 0.55), vortexMask * 0.84);

    // Subtle polar darkening
    surfaceColor *= mix(1.0, 0.56, smoothstep(0.66, 0.96, abs(p.y)));
    specMask = 0.20;
    specPower = 18.0;
    twilightTint = vec3(0.80, 0.54, 0.98);
  }
  // ── Type 1: Systems (Volcanic / Tectonic Basalt World with Localized Magma Faults) ──
  else if (u_type < 1.5) {
    bumpStrength = 0.105;
    float faultBelt = smoothstep(-0.08, 0.46, fbm3(p * 2.5 + vec3(4.2, -1.3, 2.1)));
    float riftNoise = abs(vnoise(p * 6.8 + vec3(0.0, 0.4, 0.0)));
    float microRift = abs(vnoise(p * 15.5 + vec3(3.1)));
    float rockVar = fbm3(p * 8.2) * 0.5 + 0.5;
    float pulse = 0.85 + 0.15 * sin(t * 1.8 + p.x * 6.5 + p.z * 5.0);

    vec3 basaltPlate = mix(vec3(0.16, 0.14, 0.18), vec3(0.32, 0.23, 0.24), rockVar);
    vec3 rustHighland = vec3(0.42, 0.24, 0.22);
    surfaceColor = mix(basaltPlate, rustHighland, smoothstep(0.48, 0.86, rockVar) * 0.65);

    // Concentrate glowing magma inside tectonic fault belts so planet has real rocky continents
    float mainLava = smoothstep(0.11, 0.008, riftNoise) * faultBelt;
    float fineCrack = smoothstep(0.055, 0.006, microRift) * smoothstep(0.24, 0.06, riftNoise) * faultBelt;
    float lava = clamp((mainLava + fineCrack * 0.55) * pulse, 0.0, 1.0);

    vec3 crimsonMagma = u_color * 1.15;
    vec3 moltenOrange = vec3(1.00, 0.44, 0.10);
    vec3 whiteHot     = vec3(1.00, 0.92, 0.64);
    vec3 magmaCol = mix(crimsonMagma, moltenOrange, smoothstep(0.2, 0.68, lava));
    magmaCol = mix(magmaCol, whiteHot, smoothstep(0.72, 0.98, lava));

    float nightAmplify = mix(1.35, 0.85, smoothstep(-0.25, 0.45, macroNdotL));
    surfaceColor = mix(surfaceColor, magmaCol * 0.45, lava * 0.55);
    emissiveColor = magmaCol * lava * 1.32 * nightAmplify;

    bumpStrength = mix(0.11, 0.01, lava);
    specMask = mix(0.36, 0.05, lava);
    specPower = 34.0;
    twilightTint = vec3(1.00, 0.42, 0.22);
  }
  // ── Type 2: Web Platforms (Saturnian Golden Gas Giant) ──
  else if (u_type < 2.5) {
    bumpStrength = 0.024;
    float shear = fbm3(p * 3.5 + vec3(t * 0.02, 0.0, 0.0));
    float latBands = sin(p.y * 28.0 + shear * 1.8);
    float fineBands = sin(p.y * 62.0 - shear * 1.2) * 0.5 + 0.5;

    vec3 deepOchre = vec3(0.46, 0.24, 0.08);
    vec3 honeyGold = u_color;
    vec3 champagne = vec3(0.99, 0.93, 0.78);
    vec3 polarSlate = vec3(0.26, 0.30, 0.38);

    surfaceColor = mix(deepOchre, honeyGold, smoothstep(-0.74, 0.26, latBands));
    surfaceColor = mix(surfaceColor, champagne, smoothstep(0.24, 0.86, latBands * 0.72 + fineBands * 0.32));

    // Subtle Saturnian north/south polar vortex tint
    float polarHex = smoothstep(0.76, 0.95, abs(p.y));
    surfaceColor = mix(surfaceColor, polarSlate, polarHex * 0.65);

    specMask = 0.22;
    specPower = 20.0;
    twilightTint = vec3(1.00, 0.74, 0.34);
  }
  // ── Type 3: Zero-Trust (Oceanic Cyber-Terra with Night City Lights & Cloud Shadows) ──
  else if (u_type < 3.5) {
    float cont = fbm3(p * 3.1 + vec3(1.7, -0.4, 2.3));
    float detail = vnoise(p * 12.5) * 0.5 + 0.5;
    float isLand = smoothstep(0.03, 0.09, cont);
    float coastShelf = smoothstep(-0.08, 0.04, cont) * (1.0 - isLand);

    vec3 deepOcean   = vec3(0.015, 0.14, 0.28);
    vec3 tealShelf   = vec3(0.04, 0.36, 0.44);
    vec3 lushEmerald = mix(u_color * 0.68, vec3(0.08, 0.58, 0.44), detail);
    vec3 highland    = vec3(0.24, 0.52, 0.42);
    vec3 polarSnow   = vec3(0.92, 0.96, 1.00);

    vec3 oceanCol = mix(deepOcean, tealShelf, coastShelf * 0.85);
    vec3 landCol = mix(lushEmerald, highland, smoothstep(0.18, 0.52, cont));
    surfaceColor = mix(oceanCol, landCol, isLand);

    // Polar ice caps
    float iceCap = smoothstep(0.74, 0.88, abs(p.y) + detail * 0.08);
    surfaceColor = mix(surfaceColor, polarSnow, iceCap);

    // Soft cast cloud shadows from elevated drifting cloud shell
    float cRot = t * 0.042;
    float cs = cos(cRot);
    float sn = sin(cRot);
    vec3 cloudP = vec3(p.x * cs - p.z * sn, p.y, p.x * sn + p.z * cs);
    float cloudShadow = smoothstep(0.14, 0.58, fbm3(cloudP * 4.4 + vec3(0.5, 0.0, 0.2)));
    surfaceColor *= (1.0 - cloudShadow * 0.34 * smoothstep(-0.1, 0.35, macroNdotL));

    // Delicate night-side orbital city & grid lights strictly on unlit non-polar continents
    float nightMask = smoothstep(0.08, -0.26, macroNdotL);
    float cityCluster = smoothstep(0.26, 0.66, vnoise(p * 14.0 + vec3(4.2))) * smoothstep(0.32, 0.78, vnoise(p * 34.0));
    float cityMask = isLand * (1.0 - iceCap) * nightMask * cityCluster;
    vec3 cityGold = mix(vec3(1.00, 0.82, 0.42), vec3(0.32, 0.98, 0.78), detail * 0.45);
    emissiveColor = cityGold * cityMask * 1.45;

    bumpStrength = mix(0.008, 0.075, isLand) * (1.0 - iceCap * 0.5);
    specMask = mix(0.78, 0.14, isLand) * (1.0 - cloudShadow * 0.7);
    specPower = mix(44.0, 16.0, isLand);
    twilightTint = vec3(0.98, 0.54, 0.32);
  }
  // ── Type 4: Applied Vision (Crystalline Ice World with Fractured Lineae & Polar Aurora) ──
  else {
    bumpStrength = 0.072;
    float iceBase = fbm3(p * 4.8) * 0.5 + 0.5;
    float ridge1 = pow(1.0 - abs(vnoise(p * 7.2 + vec3(2.4))), 3.4);
    float ridge2 = pow(1.0 - abs(vnoise(p * 15.0 - vec3(1.8))), 4.0);
    float fractures = clamp(ridge1 * 0.85 + ridge2 * 0.45, 0.0, 1.0);

    vec3 deepCobalt = vec3(0.08, 0.12, 0.36);
    vec3 pulsarIndigo = u_color;
    vec3 glacialCyan = vec3(0.68, 0.88, 1.00);
    vec3 polarFrost = vec3(0.92, 0.96, 1.00);

    surfaceColor = mix(deepCobalt, pulsarIndigo, smoothstep(0.22, 0.78, iceBase));
    surfaceColor = mix(surfaceColor, glacialCyan, fractures * 0.76);

    float capMask = smoothstep(0.58, 0.82, abs(p.y) + (iceBase - 0.5) * 0.12);
    surfaceColor = mix(surfaceColor, polarFrost, capMask * 0.86);

    // Subtle shimmering magnetic polar auroral rings (strongest across the night limb)
    float auroraBand = exp(-pow((abs(p.y) - 0.78) / 0.065, 2.0));
    float auroraWave = sin(atan(p.z, p.x) * 7.0 + t * 1.15 + iceBase * 4.0) * 0.5 + 0.5;
    float auroraFade = mix(1.0, 0.35, smoothstep(-0.15, 0.55, macroNdotL));
    vec3 auroraCol = mix(vec3(0.24, 0.94, 0.88), vec3(0.62, 0.46, 1.00), auroraWave);
    emissiveColor = auroraCol * auroraBand * (0.45 + auroraWave * 0.55) * auroraFade * 0.72;

    specMask = mix(0.46, 0.76, max(capMask, fractures * 0.65));
    specPower = 40.0;
    twilightTint = vec3(0.56, 0.68, 1.00);
  }

  // Perturbed world-space normal for crisp micro-relief along the solar terminator
  vec3 N = normalize(baseN - (wT * dHT + wB * dHB) * bumpStrength);

  float rawNdotL = dot(N, lightDir);
  float sunLight = smoothstep(-0.14, 0.86, rawNdotL);
  // Subtle macro shadow clamp so bump highlights never bleed deep into the unlit night side
  float macroShadow = smoothstep(-0.22, 0.18, macroNdotL);
  float lit = sunLight * macroShadow;

  // Narrow warm Mie/Rayleigh sunset twilight band hugging the terminator
  float twilight = exp(-pow((macroNdotL - 0.02) / 0.16, 2.0)) * smoothstep(-0.32, 0.04, macroNdotL);

  vec3 warmStarlight = vec3(1.06, 0.99, 0.91);
  vec3 coolNightFill = vec3(0.09, 0.12, 0.24);
  vec3 diffuseLight = mix(coolNightFill, warmStarlight, lit) * (0.19 + lit * 0.95);
  diffuseLight += twilightTint * twilight * 0.26;

  // World-space solar specular highlight
  vec3 halfVec = normalize(lightDir + viewDir);
  float spec = pow(max(dot(N, halfVec), 0.0), specPower) * specMask * lit;

  // Sun-aware surface Fresnel rim + quiet galactic back-rim separation on dark side
  float NdotV = clamp(dot(baseN, viewDir), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 3.1);
  vec3 rimLight = mix(u_color, vec3(0.96, 0.98, 1.0), lit * 0.22) * fresnel * (0.18 + 0.52 * lit);

  vec3 finalColor = surfaceColor * diffuseLight + vec3(1.0, 0.97, 0.90) * spec + rimLight + emissiveColor;
  finalColor *= (1.0 + u_hover * 0.36);

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 2B. Topic Planet: Independent Elevated Drifting Cloud Layer (Zero-Trust Oceanic World)
// ---------------------------------------------------------------------------
export const PLANET_CLOUDS_VERTEX = `
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vLocalPos = position;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const PLANET_CLOUDS_FRAGMENT = `
uniform float u_time;
uniform float u_motion;
uniform float u_hover;
uniform vec3 u_planetWorldPos;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;
${SHARED_NOISE_GLSL}

void main() {
  vec3 p = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(vWorldViewDir);
  float t = u_time * mix(0.2, 1.0, u_motion);

  // Wispy trade-wind cloud systems & cyclone curls
  vec3 warp = vec3(vnoise(p * 3.2 + vec3(t * 0.03, 0.0, 0.0)), vnoise(p * 3.2 + 7.1), 0.0);
  float c1 = fbm3((p + warp * 0.14) * 4.4 + vec3(0.5, 0.0, 0.2));
  float c2 = vnoise(p * 11.0 - vec3(t * 0.04, 0.0, 0.0)) * 0.5 + 0.5;
  float density = smoothstep(0.10, 0.58, c1 + (c2 - 0.5) * 0.24);
  if (density < 0.015) discard;

  vec3 lightDir = normalize(-u_planetWorldPos);
  float rawNdotL = dot(N, lightDir);
  float sunLight = smoothstep(-0.16, 0.78, rawNdotL);
  float twilight = exp(-pow((rawNdotL - 0.02) / 0.17, 2.0));

  vec3 dayCloud   = vec3(0.96, 0.99, 1.00);
  vec3 sunsetTint = vec3(1.00, 0.68, 0.44);
  vec3 nightCloud = vec3(0.08, 0.12, 0.22);

  vec3 col = mix(nightCloud, dayCloud, sunLight);
  col = mix(col, sunsetTint, twilight * 0.48);

  // Subtle limb thickening where camera looks tangentially through cloud deck
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float limbBoost = 1.0 + pow(1.0 - NdotV, 2.0) * 0.28;

  // Clouds thin out subtly over night hemisphere so orbital city lights shimmer cleanly through
  float nightTransparency = mix(0.32, 0.80, sunLight);
  float alpha = clamp(density * nightTransparency * limbBoost, 0.0, 0.88);

  gl_FragColor = vec4(col * (1.0 + u_hover * 0.25), alpha);
}
`;

// ---------------------------------------------------------------------------
// 2C. Topic Planet: Sun-Aware Rayleigh Scattering Atmosphere Shell
// ---------------------------------------------------------------------------
export const ATMOSPHERE_VERTEX = `
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const ATMOSPHERE_FRAGMENT = `
uniform vec3 u_color;
uniform vec3 u_sunsetColor;
uniform float u_hover;
uniform vec3 u_planetWorldPos;

varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(vWorldViewDir);

  // BackSide outer atmosphere shell: peaks cleanly at the planet horizon and feathers to 0.0 at outer edge
  float viewEdge = max(dot(-N, V), 0.0);
  float haloFalloff = pow(viewEdge, 2.65);

  vec3 lightDir = normalize(-u_planetWorldPos);
  float rawNdotL = dot(N, lightDir);
  float sunScatter = smoothstep(-0.32, 0.84, rawNdotL);
  float terminatorBand = exp(-pow((rawNdotL + 0.04) / 0.28, 2.0));

  vec3 baseHalo = mix(u_color, vec3(0.95, 0.98, 1.0), sunScatter * 0.28);
  vec3 glowColor = mix(baseHalo, u_sunsetColor, terminatorBand * 0.36) * (1.28 + u_hover * 0.62);
  float alpha = clamp(haloFalloff * (0.28 + sunScatter * 0.72 + u_hover * 0.38), 0.0, 0.92);

  gl_FragColor = vec4(glowColor, alpha);
}
`;

// ---------------------------------------------------------------------------
// 3. Detailed Multi-Band Planetary Rings with Ice Shimmer & Soft Penumbra Shadow
// ---------------------------------------------------------------------------
export const RING_VERTEX = `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldViewDir;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const RING_FRAGMENT = `
uniform vec3 u_color;
uniform vec3 u_planetWorldPos;
uniform float u_planetRadius;
uniform float u_ringStyle; // 0.0: Golden Saturnian, 1.0: Gossamer Crystalline Ice
uniform float u_hover;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldViewDir;

void main() {
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0; // ~0.55..1.0 across ring geometry UVs
  float angle = atan(p.y, p.x);

  // Normalize radial coordinate across visible ring span
  float rn = clamp((r - 0.52) / 0.48, 0.0, 1.0);

  // Multi-frequency concentric ice & dust micro-ringlets
  float coarse = sin(rn * 34.0) * 0.5 + 0.5;
  float medium = sin(rn * 92.0 + 1.4) * 0.5 + 0.5;
  float fine   = sin(rn * 210.0 + 0.6) * 0.5 + 0.5;
  float ringlets = coarse * 0.46 + medium * 0.34 + fine * 0.20;

  // Delicate circumferential ice-crystal micro-shimmer
  float grain = 0.88 + 0.12 * sin(angle * 48.0 + rn * 180.0);

  float gaps = 1.0;
  float radialProfile = 1.0;
  vec3 innerTint = u_color;
  vec3 outerTint = vec3(1.0, 0.96, 0.88);
  float baseOpacity = 0.82;

  if (u_ringStyle < 0.5) {
    // Saturnian golden ring system: translucent inner C-ring, dense B-ring, Cassini & Encke gaps
    float cRing = smoothstep(0.0, 0.20, rn) * 0.42;
    float mainDeck = smoothstep(0.18, 0.28, rn) * smoothstep(1.0, 0.86, rn);
    radialProfile = max(cRing * smoothstep(0.24, 0.14, rn), mainDeck);

    float cassini = smoothstep(0.018, 0.052, abs(rn - 0.64));
    float encke   = smoothstep(0.008, 0.022, abs(rn - 0.85));
    gaps = cassini * (0.25 + 0.75 * encke);

    innerTint = mix(vec3(0.68, 0.48, 0.28), u_color, smoothstep(0.15, 0.55, rn));
    outerTint = vec3(1.00, 0.94, 0.82);
    baseOpacity = 0.84;
  } else {
    // Applied Vision gossamer crystalline sapphire-ice ring system (delicate & translucent)
    radialProfile = smoothstep(0.10, 0.32, rn) * smoothstep(1.0, 0.78, rn);
    float mainGap = smoothstep(0.020, 0.068, abs(rn - 0.54));
    float outerBand = smoothstep(0.012, 0.030, abs(rn - 0.79));
    gaps = mainGap * (0.45 + 0.55 * outerBand);

    innerTint = mix(vec3(0.46, 0.56, 0.92), vec3(0.78, 0.88, 1.00), rn);
    outerTint = vec3(0.90, 0.94, 1.00);
    baseOpacity = 0.42;
  }

  // Forward/back-scattering ice phase boost when viewed near solar alignment
  vec3 sunDir = normalize(-u_planetWorldPos);
  vec3 viewDir = normalize(vWorldViewDir);
  float phaseDot = dot(sunDir, -viewDir);
  float iceScatter = 0.86 + 0.36 * pow(max(0.0, phaseDot), 2.2) + 0.16 * pow(max(0.0, -phaseDot), 3.0);

  // Smooth soft-penumbra shadow cast by the planet onto the nightward ring arc
  vec3 relPos = vWorldPos - u_planetWorldPos;
  float alongSun = dot(relPos, sunDir);
  float perpDist = length(relPos - sunDir * alongSun);
  float behindPlanet = smoothstep(0.05, -0.35, alongSun);
  float penumbra = smoothstep(u_planetRadius * 1.08, u_planetRadius * 0.84, perpDist);
  float shadowFactor = mix(1.0, 0.18, behindPlanet * penumbra);

  vec3 ringCol = mix(innerTint, outerTint, ringlets * 0.58) * grain * iceScatter * shadowFactor;
  ringCol *= (1.18 + u_hover * 0.32);

  float alpha = clamp(radialProfile * gaps * (0.35 + ringlets * 0.65) * baseOpacity, 0.0, 0.92);
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(ringCol, alpha);
}
`;

// ---------------------------------------------------------------------------
// 4. Project Moons: 4-Biome Normal-Mapped Surface with Planetshine & Eclipse Shadows
// ---------------------------------------------------------------------------
export const MOON_VERTEX = `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vWorldViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const MOON_FRAGMENT = `
uniform sampler2D u_albedoAtlas;
uniform sampler2D u_normalAtlas;
uniform vec3 u_parentColor;
uniform vec3 u_parentWorldPos;
uniform float u_parentRadius;
uniform vec3 u_moonWorldPos;
uniform float u_biome;     // 0: Lunar Basalt, 1: Cryo-Ice, 2: Sulfur Volcanic, 3: Hazy Titan
uniform float u_uvOffset;
uniform float u_hover;
uniform float u_time;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldViewDir;

void main() {
  // Map sphere vUv.y into safe padded slice inside the 4-band vertical atlas (zero mipmap seam bleed)
  float bandBase = floor(u_biome + 0.5) * 0.25;
  float safeV = bandBase + mix(0.016, 0.234, vUv.y);
  vec2 atlasUv = vec2(fract(vUv.x + u_uvOffset), safeV);

  vec4 albedoSample = texture2D(u_albedoAtlas, atlasUv);
  vec4 normalSample = texture2D(u_normalAtlas, atlasUv);

  vec3 baseAlbedo = albedoSample.rgb;
  float ventEmissive = albedoSample.a;
  float specMask = normalSample.a;

  // Unpack tangent-space normal and transform into world space via sphere tangent frame
  vec3 baseN = normalize(vWorldNormal);
  vec3 upRef = abs(baseN.y) < 0.94 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(upRef, baseN));
  vec3 B = cross(baseN, T);
  vec3 mapN = normalSample.rgb * 2.0 - 1.0;
  vec3 N = normalize(T * mapN.x + B * mapN.y + baseN * max(mapN.z, 0.2));

  vec3 viewDir = normalize(vWorldViewDir);

  // Subtle domain tint harmonized with parent planet without washing out realistic biome colors
  float tintWeight = (u_biome > 2.5) ? 0.24 : (u_biome > 0.5 && u_biome < 1.5) ? 0.14 : 0.16;
  vec3 surfaceCol = mix(baseAlbedo, baseAlbedo * (0.65 + u_parentColor * 0.72), tintWeight);

  // Solar lighting from central star [0, 0, 0]
  vec3 sunDir = normalize(-u_moonWorldPos);
  float rawNdotL = dot(N, sunDir);
  float macroNdotL = dot(baseN, sunDir);
  float sunLight = smoothstep(-0.14, 0.88, rawNdotL) * smoothstep(-0.22, 0.16, macroNdotL);

  // Real-time planetary eclipse shadow cone when moon passes behind parent planet
  vec3 relToParent = u_moonWorldPos - u_parentWorldPos;
  vec3 parentSunDir = normalize(-u_parentWorldPos);
  float alongSun = dot(relToParent, parentSunDir);
  float perpDist = length(relToParent - parentSunDir * alongSun);
  float behindParent = smoothstep(0.0, -0.35, alongSun);
  float inEclipse = behindParent * smoothstep(u_parentRadius * 1.18, u_parentRadius * 0.82, perpDist);
  float eclipseFactor = mix(1.0, 0.22, inEclipse);

  // Subtle reflected "planetshine" bounce light from the parent planet
  vec3 toParent = normalize(u_parentWorldPos - u_moonWorldPos);
  float planetBounce = max(dot(N, toParent), 0.0) * 0.20;

  vec3 warmStarlight = vec3(1.06, 0.99, 0.92);
  vec3 nightAmbient  = vec3(0.11, 0.14, 0.26);
  vec3 eclipseTint   = vec3(0.62, 0.34, 0.32);

  vec3 directSun = mix(warmStarlight, eclipseTint, inEclipse * 0.55) * sunLight * eclipseFactor;
  vec3 lighting = nightAmbient * 0.26 + directSun * 0.96 + u_parentColor * planetBounce;

  // World-space solar specular highlight (crisp glint on Cryo-Europa ice & Titan seas)
  vec3 halfVec = normalize(sunDir + viewDir);
  float specPow = (u_biome > 0.5 && u_biome < 1.5) ? 42.0 : 24.0;
  float spec = pow(max(dot(N, halfVec), 0.0), specPow) * specMask * sunLight * eclipseFactor * 0.65;

  // Parent-hued rim highlight (stronger atmospheric haze on Hazy Titan biome 3)
  float NdotV = clamp(dot(baseN, viewDir), 0.0, 1.0);
  float rimPow = (u_biome > 2.5) ? 2.1 : 2.8;
  float rimStrength = (u_biome > 2.5) ? (0.48 + 0.32 * sunLight) : (0.24 + 0.22 * sunLight);
  float rim = pow(1.0 - NdotV, rimPow) * (rimStrength + u_hover * 0.52);
  vec3 rimColor = (u_biome > 2.5)
    ? mix(vec3(0.95, 0.72, 0.42), u_parentColor, 0.42)
    : mix(u_parentColor, vec3(0.92, 0.96, 1.0), 0.22);

  // Active volcanic geothermal hotspots on Io-biome moons (glows vividly on night side)
  float ventPulse = 0.80 + 0.20 * sin(u_time * 2.4 + u_uvOffset * 18.0);
  vec3 magmaGlow = vec3(1.0, 0.42, 0.10) * ventEmissive * ventPulse * mix(1.45, 0.65, sunLight);

  vec3 col = surfaceCol * lighting + vec3(1.0, 0.98, 0.92) * spec + rimColor * rim + magmaGlow;
  col *= (1.0 + u_hover * 0.46);

  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 5. Directional Comet-Tapered Orbital Wake Shader (Zero extra draw calls)
// ---------------------------------------------------------------------------
export const ORBIT_WAKE_VERTEX = `
attribute float a_angle;
varying float vAngle;

void main() {
  vAngle = a_angle;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const ORBIT_WAKE_FRAGMENT = `
uniform vec3 u_color;
uniform float u_bodyAngle;
uniform float u_baseOpacity;
uniform float u_wakeBoost;
uniform float u_wakeLength;

varying float vAngle;

void main() {
  const float TWO_PI = 6.28318530718;
  // Angular distance trailing behind the orbiting celestial body
  float behind = mod(u_bodyAngle - vAngle + TWO_PI * 4.0, TWO_PI);

  // Luminous tapered comet wake right behind the body + faint continuous orbital hairline
  float wake = exp(-behind / max(u_wakeLength, 0.05)) * smoothstep(0.0, 0.04, behind);
  float leadSpark = exp(-min(behind, TWO_PI - behind) * 18.0) * 0.25;

  float alpha = u_baseOpacity + (wake * 0.58 + leadSpark) * u_wakeBoost;
  vec3 col = mix(u_color, vec3(1.0, 0.97, 0.92), wake * 0.48);

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

// ---------------------------------------------------------------------------
// 6. Interplanetary Ecliptic Space Dust & Micro-Asteroid Field (GPU Keplerian Orbit)
// ---------------------------------------------------------------------------
export const ECLIPTIC_DUST_VERTEX = `
uniform float u_time;
uniform float u_motion;
uniform float u_dpr;

attribute float a_orbitRadius;
attribute float a_angle;
attribute float a_speed;
attribute float a_height;
attribute float a_size;
attribute float a_seed;

varying float vRadiusNorm;
varying float vAlpha;
varying float vSeed;

void main() {
  float theta = a_angle + u_time * a_speed * mix(0.18, 1.0, u_motion);
  float yBob = sin(theta * 2.0 + a_seed * 6.2831) * 0.14;
  vec3 pos = vec3(
    a_orbitRadius * cos(theta),
    a_height + yBob,
    a_orbitRadius * sin(theta)
  );

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Perspective-attenuated point size clamped for crisp, delicate stardust motes
  float dist = max(-mvPosition.z, 1.0);
  gl_PointSize = clamp((a_size * u_dpr * 44.0) / dist, 1.1, 6.5);

  vRadiusNorm = clamp((a_orbitRadius - 3.6) / 16.5, 0.0, 1.0);
  float twinkle = 0.65 + 0.35 * sin(u_time * (0.9 + a_seed * 1.4) + a_seed * 31.4);
  vAlpha = twinkle * (0.42 + 0.34 * (1.0 - vRadiusNorm * 0.45));
  vSeed = a_seed;
}
`;

export const ECLIPTIC_DUST_FRAGMENT = `
varying float vRadiusNorm;
varying float vAlpha;
varying float vSeed;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;

  float core = exp(-r * r * 5.2);
  float halo = (1.0 - smoothstep(0.0, 1.0, r)) * 0.35;

  // Inner ecliptic dust catches warm solar gold; outer belt catches cool starlight indigo-lavender
  vec3 innerGold = vec3(1.00, 0.80, 0.44);
  vec3 midIvory  = vec3(0.90, 0.92, 1.00);
  vec3 outerViol = vec3(0.62, 0.58, 0.98);

  vec3 col = mix(innerGold, midIvory, smoothstep(0.0, 0.52, vRadiusNorm));
  col = mix(col, outerViol, smoothstep(0.45, 1.0, vRadiusNorm));
  if (vSeed > 0.82) col = mix(col, vec3(1.0, 0.95, 0.86), 0.55);

  float alpha = (core + halo) * vAlpha * 0.58;
  gl_FragColor = vec4(col * 1.25, alpha);
}
`;

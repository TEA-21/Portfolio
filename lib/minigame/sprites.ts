/**
 * lib/minigame/sprites.ts
 *
 * High-Craft Canvas 2D Character & Ship Renderer for Starfall Overdrive:
 * - Playable ARIA Cadet Chibi Mascot (faithful 60:40 chibi proportions matching PixelAstronaut.tsx,
 *   reactive anime expressions, velocity-trailing zero-G scarf, jetpack thrusters, wrist blasters,
 *   and hovering weapon-mode wing drones).
 * - Multi-layered Enemy Archetypes (Viper Dart, Aegis Prism Hex, Rail-Valkyrie Sniper,
 *   Obsidian Star-Geode Asteroid/Shard, Nebula Bastion Cruiser).
 * - 3 Distinct Multi-Part Boss Designs (Obsidian Dreadnought, Twin Pulsar Core, Singularity Sovereign).
 * - Bespoke Faceted Power-Up Capsules with Custom Vector Icons.
 */

import { BossArchetype, EnemyKind, PowerUpKind, WeaponMode } from "./types";

export type AriaExpression = "title" | "combat" | "dash" | "overdrive" | "hurt";

export interface AriaRenderState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tilt: number;
  clock: number;
  weaponMode: WeaponMode;
  muzzleFlash: number;
  dashTimer: number;
  hurtTimer: number;
  shieldActive: boolean;
  isTitle: boolean;
  isGhost: boolean;
}

export interface EnemyRenderData {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  age: number;
  angle: number;
  hitFlash: number;
  aimTimer: number;
  aimAngle: number;
  fireCooldown: number;
}

export interface BossTurretRenderData {
  offsetX: number;
  offsetY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlash: number;
}

export interface BossRenderData {
  archetype: BossArchetype;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  age: number;
  phase: 1 | 2;
  hitFlash: number;
  laserCharge: number;
  laserAngle: number;
  turrets: BossTurretRenderData[];
}

export interface PowerUpRenderData {
  kind: PowerUpKind;
  x: number;
  y: number;
  age: number;
  radius: number;
}

const POWERUP_COLORS: Record<PowerUpKind, { color: string; bg: string; glow: string }> = {
  spread: { color: "#fbbf24", bg: "rgba(251, 191, 36, 0.20)", glow: "rgba(251, 191, 36, 0.55)" },
  homing: { color: "#c4b5fd", bg: "rgba(139, 92, 246, 0.24)", glow: "rgba(167, 139, 250, 0.55)" },
  overdrive: { color: "#f59e0b", bg: "rgba(245, 158, 11, 0.24)", glow: "rgba(251, 191, 36, 0.65)" },
  shield: { color: "#38bdf8", bg: "rgba(56, 189, 248, 0.20)", glow: "rgba(56, 189, 248, 0.55)" },
  emp: { color: "#a78bfa", bg: "rgba(167, 139, 250, 0.24)", glow: "rgba(139, 92, 246, 0.60)" },
  repair: { color: "#4ade80", bg: "rgba(74, 222, 128, 0.20)", glow: "rgba(74, 222, 128, 0.55)" },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

const singularityHaloCache: Record<string, HTMLCanvasElement | null> = {};

function getSingularityHaloSprite(isPhase2: boolean): HTMLCanvasElement | null {
  const key = isPhase2 ? "p2" : "p1";
  if (key in singularityHaloCache) return singularityHaloCache[key];
  if (typeof document === "undefined") return null;
  const r = 56;
  const off = document.createElement("canvas");
  off.width = r * 2;
  off.height = r * 2;
  const octx = off.getContext("2d");
  if (!octx) return null;
  const grad = octx.createRadialGradient(r, r, 14, r, r, r);
  grad.addColorStop(0, "rgba(0,0,0,0.95)");
  grad.addColorStop(0.45, isPhase2 ? "rgba(244,63,94,0.6)" : "rgba(139,92,246,0.55)");
  grad.addColorStop(0.75, isPhase2 ? "rgba(251,146,60,0.28)" : "rgba(251,191,36,0.22)");
  grad.addColorStop(1, "rgba(3,7,18,0)");
  octx.fillStyle = grad;
  octx.fillRect(0, 0, r * 2, r * 2);
  singularityHaloCache[key] = off;
  return off;
}

// Helper to draw pixel-grid rectangles cleanly on the 32x32 ARIA Cadet grid centered at (16, 16)
function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.fillRect(x - 16, y - 16, w, h);
}

// ---------------------------------------------------------------------------
// 1. Playable ARIA Cadet Chibi Mascot Sprite
// ---------------------------------------------------------------------------

export function drawAriaMascot(ctx: CanvasRenderingContext2D, state: AriaRenderState): void {
  const {
    x,
    y,
    vx,
    tilt,
    clock,
    weaponMode,
    muzzleFlash,
    dashTimer,
    hurtTimer,
    isTitle,
    isGhost,
  } = state;

  const expression: AriaExpression =
    hurtTimer > 0
      ? "hurt"
      : dashTimer > 0
      ? "dash"
      : weaponMode === "overdrive"
      ? "overdrive"
      : isTitle
      ? "title"
      : "combat";

  ctx.save();
  ctx.translate(x, y);
  // Subtle agile banking rotation + gentle bob on title screen
  ctx.rotate(tilt * 0.34);
  const scale = isTitle ? 1.85 : 1.54;
  ctx.scale(scale, scale);

  // Ghost afterimage mode for Phase Dash ribbon
  if (isGhost) {
    ctx.fillStyle = "#a78bfa";
    // Helmet dome silhouette
    ctx.beginPath();
    ctx.roundRect(-11, -13, 22, 16, 7);
    ctx.fill();
    // Torso & legs silhouette
    pxRect(ctx, 9, 19, 14, 11);
    // Flowing scarf ribbon silhouette
    const sway = Math.sin(clock * 22) * 1.5;
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.moveTo(-7, 4);
    ctx.quadraticCurveTo(-15, 7 + sway, -18, 12 - sway);
    ctx.lineTo(-14, 14 - sway);
    ctx.quadraticCurveTo(-11, 9 + sway, -6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  // ── 0. Hovering Weapon-Mode Wing Drones (Diegetic Buff Indicator) ──
  if (!isTitle && weaponMode !== "twin") {
    const podColor =
      weaponMode === "overdrive"
        ? "#fbbf24"
        : weaponMode === "homing"
        ? "#c4b5fd"
        : "#f59e0b";
    const podBob = Math.sin(clock * 9) * 1.1;
    for (const side of [-1, 1]) {
      const px = side * 16.5;
      const py = 1.5 + podBob * side;
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = podColor;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -4.5);
      ctx.lineTo(2.8, 0.5);
      ctx.lineTo(0, 3.8);
      ctx.lineTo(-2.8, 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = podColor;
      ctx.beginPath();
      ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ── 1. Animated Multi-Segment Zero-G Nebula-Violet Scarf ───────────
  const scarfDragX = clamp(-vx * 0.012, -3.5, 3.5);
  const waveA = Math.sin(clock * (dashTimer > 0 ? 24 : 11)) * 1.8;
  const waveB = Math.cos(clock * (dashTimer > 0 ? 24 : 11) - 1.1) * 2.4;

  // Obsidian scarf outline
  ctx.strokeStyle = "#090D16";
  ctx.lineWidth = 4.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-6, 4);
  ctx.quadraticCurveTo(-11 + scarfDragX * 0.6, 6.5 + waveA * 0.6, -14.5 + scarfDragX, 11 + waveB);
  ctx.stroke();

  // Deep violet shadow layer
  ctx.strokeStyle = "#6D28D9";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-6, 4.3);
  ctx.quadraticCurveTo(-11 + scarfDragX * 0.6, 6.8 + waveA * 0.6, -14.5 + scarfDragX, 11.2 + waveB);
  ctx.stroke();

  // Bright nebula violet main fabric
  ctx.strokeStyle = "#8B5CF6";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-6, 3.8);
  ctx.quadraticCurveTo(-11 + scarfDragX * 0.6, 6.2 + waveA * 0.6, -14.3 + scarfDragX, 10.6 + waveB);
  ctx.stroke();

  // Luminous lavender top edge highlight
  ctx.strokeStyle = "#C4B5FD";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-6, 3.2);
  ctx.quadraticCurveTo(-10.5 + scarfDragX * 0.5, 5.4 + waveA * 0.5, -13.2 + scarfDragX * 0.85, 9.5 + waveB * 0.85);
  ctx.stroke();

  // ── 2. Twin Titanium Jetpack Canisters & Flickering Flames ─────────
  ctx.fillStyle = "#090D16";
  pxRect(ctx, 5, 18, 5, 7);
  pxRect(ctx, 22, 18, 5, 7);
  ctx.fillStyle = "#334155";
  pxRect(ctx, 6, 19, 3, 5);
  pxRect(ctx, 23, 19, 3, 5);
  ctx.fillStyle = "#64748B";
  pxRect(ctx, 6, 20, 1, 3);
  pxRect(ctx, 25, 20, 1, 3);

  // Layered Plasma Jetpack Thruster Plumes
  const flamePulse = 0.82 + Math.sin(clock * 48) * 0.25;
  const flameLen = (dashTimer > 0 ? 10.5 : isTitle ? 4.8 : 6.8) * flamePulse;
  const outerFlame = dashTimer > 0 ? "#8B5CF6" : "#F97316";
  const midFlame = dashTimer > 0 ? "#C4B5FD" : "#FACC15";
  const coreFlame = "#FEF08A";

  for (const fx of [-8.5, 8.5]) {
    // Outer flame cone
    ctx.fillStyle = outerFlame;
    ctx.beginPath();
    ctx.moveTo(fx - 2.1, 8.2);
    ctx.lineTo(fx + 2.1, 8.2);
    ctx.lineTo(fx, 8.2 + flameLen);
    ctx.closePath();
    ctx.fill();

    // Inner bright flame
    ctx.fillStyle = midFlame;
    ctx.beginPath();
    ctx.moveTo(fx - 1.3, 8.2);
    ctx.lineTo(fx + 1.3, 8.2);
    ctx.lineTo(fx, 8.2 + flameLen * 0.68);
    ctx.closePath();
    ctx.fill();

    // Hot white-gold tip
    ctx.fillStyle = coreFlame;
    ctx.fillRect(fx - 0.6, 8.3, 1.2, flameLen * 0.34);
  }

  // ── 3. Obsidian Armor Base & Chunky Boots ──────────────────────────
  ctx.fillStyle = "#090D16";
  // Torso
  pxRect(ctx, 10, 19, 12, 6);
  // Legs
  pxRect(ctx, 10, 24, 5, 6);
  pxRect(ctx, 17, 24, 5, 6);
  // Boot outer outline
  pxRect(ctx, 9, 28, 6, 3);
  pxRect(ctx, 17, 28, 6, 3);

  // Torso Stealth Plate Fill (#1E293B subtle highlight)
  ctx.fillStyle = "#1E293B";
  pxRect(ctx, 11, 20, 10, 4);

  // Luminous Lavender Harness Piping
  ctx.fillStyle = "#C4B5FD";
  pxRect(ctx, 12, 20, 1, 4);
  pxRect(ctx, 19, 20, 1, 4);

  // Glowing Arc Reactor Diamond Core
  ctx.fillStyle = weaponMode === "overdrive" ? "#FACC15" : "#C4B5FD";
  pxRect(ctx, 15, 21, 2, 2);
  ctx.fillStyle = "#FFFFFF";
  pxRect(ctx, 15, 21, 1, 1);

  // Starlight Gold Belt & Buckle
  ctx.fillStyle = "#D97706";
  pxRect(ctx, 11, 23, 10, 1);
  ctx.fillStyle = "#FACC15";
  pxRect(ctx, 14, 23, 4, 2);
  ctx.fillStyle = "#FFF066";
  pxRect(ctx, 15, 23, 2, 1);

  // Lavender Knee Stripes & Magnetic Gold Boot Soles
  ctx.fillStyle = "#C4B5FD";
  pxRect(ctx, 11, 26, 3, 1);
  pxRect(ctx, 18, 26, 3, 1);
  ctx.fillStyle = "#FACC15";
  pxRect(ctx, 9, 29, 6, 2);
  pxRect(ctx, 17, 29, 6, 2);
  ctx.fillStyle = "#D97706";
  pxRect(ctx, 9, 30, 6, 1);
  pxRect(ctx, 17, 30, 6, 1);

  // ── 4. Articulated Gold Gauntlets + Forward Wrist Plasma Emitters ──
  const recoil = muzzleFlash > 0 ? 1.1 : 0;
  for (const side of [-1, 1]) {
    const gx = side < 0 ? 6.5 : 22.5;
    const gy = isTitle ? 21.5 : 18.5 + recoil;
    // Dark outline
    ctx.fillStyle = "#090D16";
    pxRect(ctx, gx - 0.5, gy - 0.5, 4, 4.5);
    // Gold gauntlet armor
    ctx.fillStyle = "#FACC15";
    pxRect(ctx, gx, gy, 3, 3.5);
    ctx.fillStyle = "#FFF066";
    pxRect(ctx, gx + (side < 0 ? 0 : 1.8), gy, 1.2, 2);

    // Wrist blaster emitter muzzle during combat
    if (!isTitle) {
      ctx.fillStyle = "#C4B5FD";
      pxRect(ctx, gx + 1, gy - 1.5, 1, 1.5);
    }
  }

  // Twin Muzzle Flashes Right Off ARIA's Gauntlets (layered halo, zero shadowBlur)
  if (!isTitle && muzzleFlash > 0) {
    ctx.save();
    const outerCol = weaponMode === "overdrive" ? "#FEF08A" : "#FDE047";
    for (const mx of [-8, 8]) {
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = "#FACC15";
      ctx.beginPath();
      ctx.arc(mx, -0.5, 4.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = outerCol;
      ctx.beginPath();
      ctx.arc(mx, -0.5, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(mx, -0.5, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ── 5. Giant Chibi Helmet Dome (60:40 Signature Silhouette) ────────
  // Outer Obsidian Helmet Outline
  ctx.fillStyle = "#090D16";
  ctx.beginPath();
  ctx.roundRect(-12, -14.8, 24, 19.6, 8.2);
  ctx.fill();

  // Main Starlight Gold Rim (#FACC15)
  ctx.fillStyle = "#FACC15";
  ctx.beginPath();
  ctx.roundRect(-11, -13.8, 22, 17.6, 7.2);
  ctx.fill();

  // Top Rim Specular Bevel (#FFF066)
  ctx.fillStyle = "#FFF066";
  pxRect(ctx, 11, 2.2, 10, 1.3);
  pxRect(ctx, 8, 3.2, 4, 1.1);
  pxRect(ctx, 20, 3.2, 4, 1.1);

  // Lower Amber Shadow Rim (#D97706)
  ctx.fillStyle = "#D97706";
  pxRect(ctx, 9, 18.6, 14, 1.2);

  // Transparent Cosmic Glass Visor Interior (#0D1527)
  ctx.fillStyle = "#0D1527";
  ctx.beginPath();
  ctx.roundRect(-9.2, -12, 18.4, 14.2, 5.4);
  ctx.fill();

  // ── 6. Pilot Inside: Warm Peach Face, Floating Hair & Blush ────────
  // Peach Face (#FDBA74)
  ctx.fillStyle = "#FDBA74";
  pxRect(ctx, 9, 9.5, 14, 7.2);
  pxRect(ctx, 10.5, 16.5, 11, 1.4);

  // Floating Midnight Navy Hair (#0F172A)
  ctx.fillStyle = "#0F172A";
  pxRect(ctx, 10, 4.2, 12, 3);
  pxRect(ctx, 8, 6.2, 16, 2.2);
  // Side hair bangs framing face
  pxRect(ctx, 7.5, 8, 3, 4.5);
  pxRect(ctx, 21.5, 8, 3, 4.5);
  pxRect(ctx, 14.5, 7.8, 2.5, 1.8);

  // Neon Lavender Hair Highlights (#C4B5FD)
  ctx.fillStyle = "#C4B5FD";
  pxRect(ctx, 12, 5.2, 2.2, 1);
  pxRect(ctx, 17, 5.2, 2.2, 1);
  pxRect(ctx, 14.2, 6.4, 2, 1);

  // Rosy Cheek Blush (#FB7185)
  ctx.fillStyle = "#FB7185";
  pxRect(ctx, 8.2, 14.8, 2.2, 1.1);
  pxRect(ctx, 21.6, 14.8, 2.2, 1.1);

  // ── 7. Expressive Reactive Anime Eyes ──────────────────────────────
  const gazeX = clamp(tilt * 2.2, -0.9, 0.9);
  const isBlinking =
    expression === "title" && (clock % 3.8) > 3.68;

  if (isBlinking) {
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 9, 12.6, 5.2, 1.1);
    pxRect(ctx, 17.8, 12.6, 5.2, 1.1);
  } else if (expression === "hurt") {
    // Shocked O_O Eyes + Panic Sweat Drop
    ctx.fillStyle = "#FFFFFF";
    pxRect(ctx, 9, 10.2, 5.5, 5.2);
    pxRect(ctx, 17.5, 10.2, 5.5, 5.2);
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 11, 12, 1.8, 1.8);
    pxRect(ctx, 19.2, 12, 1.8, 1.8);
    // Sweat drop
    ctx.fillStyle = "#38BDF8";
    pxRect(ctx, 23.2, 7.2, 1.1, 2.4);
  } else if (expression === "overdrive") {
    // Blazing 4-Point Starlight Eyes (★ ★)
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 9, 10.8, 5.5, 4.6);
    pxRect(ctx, 17.5, 10.8, 5.5, 4.6);
    ctx.fillStyle = "#FACC15";
    for (const ex of [11.75, 20.25]) {
      pxRect(ctx, ex - 1.6, 12.6, 3.2, 1);
      pxRect(ctx, ex - 0.5, 11.4, 1, 3.4);
    }
    ctx.fillStyle = "#FFFFFF";
    pxRect(ctx, 11.3, 12.6, 0.9, 0.9);
    pxRect(ctx, 19.8, 12.6, 0.9, 0.9);
  } else if (expression === "dash") {
    // Fierce Slanted Sprint Eyes
    ctx.fillStyle = "#FFFFFF";
    pxRect(ctx, 9, 11.6, 5.6, 3.8);
    pxRect(ctx, 17.4, 11.6, 5.6, 3.8);
    // Slanted brow eyeliner
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 8.5, 10.6, 3.5, 1.1);
    pxRect(ctx, 12, 11.5, 3, 1);
    pxRect(ctx, 20, 10.6, 3.5, 1.1);
    pxRect(ctx, 17, 11.5, 3, 1);
    // Focused sprint pupils + lavender glow
    pxRect(ctx, 10.8 + gazeX * 0.6, 12, 3.4, 3.3);
    pxRect(ctx, 17.8 + gazeX * 0.6, 12, 3.4, 3.3);
    ctx.fillStyle = "#C4B5FD";
    pxRect(ctx, 11.7 + gazeX * 0.6, 13.1, 1.6, 1.6);
    pxRect(ctx, 18.7 + gazeX * 0.6, 13.1, 1.6, 1.6);
    ctx.fillStyle = "#FFFFFF";
    pxRect(ctx, 10.8 + gazeX * 0.6, 12, 1, 1);
    pxRect(ctx, 19.8 + gazeX * 0.6, 12, 1, 1);
  } else {
    // Classic Iconic 6x5 Anime Eyes (Combat = sharp determined brow, Title = wide bright)
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 8.5, 10.2, 6.2, 1);
    pxRect(ctx, 17.3, 10.2, 6.2, 1);
    ctx.fillStyle = "#FFFFFF";
    pxRect(ctx, 9, 11, 5.5, 4.6);
    pxRect(ctx, 17.5, 11, 5.5, 4.6);
    // Pupils tracking gaze
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 10.1 + gazeX, 11.1, 3.5, 4.3);
    pxRect(ctx, 18.4 + gazeX, 11.1, 3.5, 4.3);
    // Luminous lavender iris spark
    ctx.fillStyle = "#C4B5FD";
    pxRect(ctx, 11 + gazeX, 13.1, 1.8, 1.8);
    pxRect(ctx, 19.3 + gazeX, 13.1, 1.8, 1.8);
    // Crisp white specular catchlights
    ctx.fillStyle = "#FFFFFF";
    pxRect(ctx, 10 + gazeX, 11.2, 1.4, 1.4);
    pxRect(ctx, 18.3 + gazeX, 11.2, 1.4, 1.4);
  }

  // ── 8. Expressive Mouth ────────────────────────────────────────────
  if (expression === "hurt") {
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 14.5, 16, 3, 2);
    ctx.fillStyle = "#F43F5E";
    pxRect(ctx, 15.2, 16.6, 1.6, 1.2);
  } else if (expression === "title" || expression === "overdrive") {
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 14.6, 16.2, 2.8, 1.2);
    ctx.fillStyle = "#F43F5E";
    pxRect(ctx, 15.2, 16.5, 1.6, 0.8);
  } else {
    ctx.fillStyle = "#090D16";
    pxRect(ctx, 15, 16.4, 2, 0.9);
  }

  // ── 9. Curved Specular Reflection Arc on Cosmic Glass Visor ────────
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  pxRect(ctx, 10.2, 4.5, 3, 0.9);
  pxRect(ctx, 8.6, 5.4, 2.2, 0.9);
  pxRect(ctx, 7.6, 6.4, 1.4, 1.6);
  pxRect(ctx, 7.4, 8.6, 0.9, 1.6);

  // ── 10. Antenna Mast & Starlight Beacon ────────────────────────────
  ctx.fillStyle = "#64748B";
  pxRect(ctx, 15.2, 0.5, 1.6, 1.7);
  ctx.fillStyle = expression === "dash" || expression === "overdrive" ? "#C4B5FD" : "#FACC15";
  pxRect(ctx, 14.8, -0.7, 2.4, 1.4);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 2. High-Craft Multi-Layered Enemy Characters
// ---------------------------------------------------------------------------

export function drawEnemyCharacter(
  ctx: CanvasRenderingContext2D,
  e: EnemyRenderData,
  clock: number
): void {
  // Sniper Telegraphed Sightline + Lock-On Reticle Brackets
  if (e.kind === "sniper" && e.aimTimer > 0) {
    const locked = e.aimTimer < 0.34;
    ctx.save();
    const pulse = 0.42 + Math.abs(Math.sin(clock * 32)) * 0.52;
    ctx.strokeStyle = locked
      ? `rgba(244, 63, 94, ${pulse})`
      : "rgba(251, 191, 36, 0.52)";
    ctx.lineWidth = locked ? 2.4 : 1.3;
    ctx.setLineDash(locked ? [12, 5] : [6, 6]);
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + Math.cos(e.aimAngle) * 1200, e.y + Math.sin(e.aimAngle) * 1200);
    ctx.stroke();
    ctx.setLineDash([]);

    // Glowing charge bead between rail prongs (layered halo)
    const chargeR = locked ? 5.5 + Math.sin(clock * 45) * 1.5 : 3.2;
    const cx = e.x + Math.cos(e.aimAngle) * 16;
    const cy = e.y + Math.sin(e.aimAngle) * 16;
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = locked ? "#f43f5e" : "#fbbf24";
    ctx.beginPath();
    ctx.arc(cx, cy, chargeR * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, chargeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(e.x, e.y);
  const flash = e.hitFlash > 0;

  if (e.kind === "dart") {
    // ── Viper-Class Forward-Swept Interceptor ──
    const bank = clamp(e.vx / 260, -0.25, 0.25);
    ctx.rotate(bank);

    // Rear flickering crimson ion thruster jets
    const jet = 5 + Math.sin(clock * 40 + e.id) * 2.5;
    ctx.fillStyle = "rgba(244, 63, 94, 0.85)";
    for (const tx of [-5.5, 5.5]) {
      ctx.beginPath();
      ctx.moveTo(tx - 2.2, -10);
      ctx.lineTo(tx + 2.2, -10);
      ctx.lineTo(tx, -10 - jet);
      ctx.closePath();
      ctx.fill();
    }

    // Outer swept razor wings
    ctx.fillStyle = flash ? "#ffffff" : "#111827";
    ctx.strokeStyle = flash ? "#ffffff" : "#f43f5e";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 19);
    ctx.lineTo(6.5, 6);
    ctx.lineTo(17, 10);
    ctx.lineTo(14.5, -9);
    ctx.lineTo(6, -12);
    ctx.lineTo(3, -8);
    ctx.lineTo(0, -14);
    ctx.lineTo(-3, -8);
    ctx.lineTo(-6, -12);
    ctx.lineTo(-14.5, -9);
    ctx.lineTo(-17, 10);
    ctx.lineTo(-6.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Inner cobalt armor carapace
      ctx.fillStyle = "#1e1b4b";
      ctx.beginPath();
      ctx.moveTo(0, 15);
      ctx.lineTo(6.5, -4);
      ctx.lineTo(0, -10);
      ctx.lineTo(-6.5, -4);
      ctx.closePath();
      ctx.fill();

      // Crimson wing-tip plasma accent blades
      ctx.fillStyle = "#e11d48";
      ctx.beginPath();
      ctx.moveTo(15.2, 8);
      ctx.lineTo(11, -3);
      ctx.lineTo(13.5, -7);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-15.2, 8);
      ctx.lineTo(-11, -3);
      ctx.lineTo(-13.5, -7);
      ctx.closePath();
      ctx.fill();

      // Menacing glowing V-visor eye slit (layered halo + crisp rose core)
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(0, 5.2, 7.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = "#fda4af";
      ctx.beginPath();
      ctx.moveTo(0, 8.8);
      ctx.lineTo(5.0, 2);
      ctx.lineTo(0, 4.4);
      ctx.lineTo(-5.0, 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (e.kind === "hex") {
    // ── Aegis Prism Sentinel (Counter-Rotating Armored Gun Ring + Iris Eye) ──
    const r = e.radius;
    const preFireGlow = e.fireCooldown < 0.35 ? 1 : 0;

    // Outer rotating armored hex ring with 6 notched gun barrels
    ctx.save();
    ctx.rotate(e.angle);
    ctx.fillStyle = flash ? "#ffffff" : "#0f172a";
    ctx.strokeStyle = flash ? "#ffffff" : preFireGlow ? "#fda4af" : "#fb7185";
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const aNext = ((k + 0.5) / 6) * Math.PI * 2;
      const rx = Math.cos(a) * (r + 3);
      const ry = Math.sin(a) * (r + 3);
      const ix = Math.cos(aNext) * (r * 0.82);
      const iy = Math.sin(aNext) * (r * 0.82);
      if (k === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
      ctx.lineTo(ix, iy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 6 micro-cannon muzzle tips on vertices
    if (!flash) {
      ctx.fillStyle = "#f43f5e";
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (r + 1.5), Math.sin(a) * (r + 1.5), 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Counter-rotating inner metallic core frame
    if (!flash) {
      ctx.save();
      ctx.rotate(-e.angle * 1.4);
      ctx.fillStyle = "#1e1b4b";
      ctx.strokeStyle = "#818cf8";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const rx = Math.cos(a) * (r * 0.62);
        const ry = Math.sin(a) * (r * 0.62);
        if (k === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Pulsing mechanical iris eye (layered halo)
      const irisPulse = 5.2 + Math.sin(clock * 10 + e.id) * 0.9 + preFireGlow * 1.8;
      ctx.globalAlpha = preFireGlow ? 0.4 : 0.25;
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(0, 0, irisPulse * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(0, 0, irisPulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff1f2";
      ctx.beginPath();
      ctx.arc(0, 0, irisPulse * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (e.kind === "sniper") {
    // ── Rail-Valkyrie Hunter (Rotates Toward Aim Lock with Split Accelerator Prongs) ──
    const rot = e.aimTimer > 0 ? e.aimAngle - Math.PI / 2 : 0;
    ctx.rotate(rot);

    const charging = e.aimTimer > 0;
    const prongOpen = charging ? 2.2 : 0;

    // Rear thruster glow
    ctx.fillStyle = "rgba(251, 191, 36, 0.78)";
    ctx.beginPath();
    ctx.moveTo(-4, -17);
    ctx.lineTo(4, -17);
    ctx.lineTo(0, -23 - Math.sin(clock * 32) * 2);
    ctx.closePath();
    ctx.fill();

    // Main swept sniper chassis + armored shoulders
    ctx.fillStyle = flash ? "#ffffff" : "#111827";
    ctx.strokeStyle = flash ? "#ffffff" : charging ? "#f43f5e" : "#f59e0b";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(15, 2);
    ctx.lineTo(17, -11);
    ctx.lineTo(7, -17);
    ctx.lineTo(-7, -17);
    ctx.lineTo(-17, -11);
    ctx.lineTo(-15, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin forward electromagnetic railgun prongs
    for (const side of [-1, 1]) {
      ctx.fillStyle = flash ? "#ffffff" : "#1e1b4b";
      ctx.strokeStyle = flash ? "#ffffff" : charging ? "#fb7185" : "#fbbf24";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(side * (3.2 + prongOpen * 0.5), 4);
      ctx.lineTo(side * (7.2 + prongOpen), 2);
      ctx.lineTo(side * (4.6 + prongOpen), 22);
      ctx.lineTo(side * (2.2 + prongOpen * 0.5), 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (!flash) {
      // Shoulder accelerator coils
      ctx.fillStyle = charging ? "#f43f5e" : "#f59e0b";
      ctx.fillRect(-13.5, -8, 4.5, 2.2);
      ctx.fillRect(9, -8, 4.5, 2.2);

      // Central optical targeting lens (layered halo)
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = charging ? "#f43f5e" : "#fbbf24";
      ctx.beginPath();
      ctx.arc(0, -1, 8.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = charging ? "#fda4af" : "#fde047";
      ctx.beginPath();
      ctx.arc(0, -1, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -1, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (e.kind === "asteroid" || e.kind === "shard") {
    // ── Obsidian Star-Geode (Faceted Rock, Impact Craters & Glowing Crystal Veins) ──
    ctx.rotate(e.angle);
    const isBig = e.kind === "asteroid";
    const pts = isBig ? 9 : 6;
    const r = e.radius;

    // Deterministic silhouette vertices from enemy ID
    const verts: Array<{ x: number; y: number }> = [];
    for (let k = 0; k < pts; k++) {
      const a = (k / pts) * Math.PI * 2;
      const hash = Math.sin(e.id * 17.3 + k * 4.7) * 0.5 + 0.5;
      const rad = r * (0.76 + hash * 0.32);
      verts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    }

    ctx.fillStyle = flash ? "#ffffff" : "#1e293b";
    ctx.strokeStyle = flash ? "#ffffff" : "#64748b";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    verts.forEach((v, idx) => {
      if (idx === 0) ctx.moveTo(v.x, v.y);
      else ctx.lineTo(v.x, v.y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Lit top-left rocky facet
      ctx.fillStyle = "rgba(148, 163, 184, 0.24)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(verts[0].x, verts[0].y);
      ctx.lineTo(verts[1].x, verts[1].y);
      ctx.lineTo(verts[2].x, verts[2].y);
      ctx.closePath();
      ctx.fill();

      // Glowing embedded amethyst / starlight crystal fissure veins (soft outer + crisp inner)
      const crystalColor = e.id % 2 === 0 ? "#a78bfa" : "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.2);
      ctx.lineTo(0, 0.5);
      ctx.lineTo(r * 0.48, r * 0.26);
      if (isBig) {
        ctx.moveTo(0, 0.5);
        ctx.lineTo(-r * 0.14, r * 0.52);
      }
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = crystalColor;
      ctx.lineWidth = isBig ? 4.4 : 3.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = isBig ? 1.8 : 1.5;
      ctx.stroke();

      // Dark craters with rim highlights (large asteroid)
      if (isBig) {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(r * 0.28, -r * 0.26, r * 0.19, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-r * 0.34, r * 0.18, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (e.kind === "cruiser") {
    // ── Nebula Bastion Carrier (Armored Mandibles, Bridge, Sponsons & Shield Arc) ──
    // Twin heavy rear engines
    const thrust = 7 + Math.sin(clock * 30 + e.id) * 2.5;
    ctx.fillStyle = "rgba(167, 139, 250, 0.8)";
    for (const ex of [-11, 11]) {
      ctx.beginPath();
      ctx.moveTo(ex - 3.8, -19);
      ctx.lineTo(ex + 3.8, -19);
      ctx.lineTo(ex, -19 - thrust);
      ctx.closePath();
      ctx.fill();
    }

    // Main capital hull with twin forward mandibles
    ctx.fillStyle = flash ? "#ffffff" : "#0f172a";
    ctx.strokeStyle = flash ? "#ffffff" : "#c4b5fd";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.lineTo(10, 27);
    ctx.lineTo(17, 17);
    ctx.lineTo(28, 5);
    ctx.lineTo(24, -14);
    ctx.lineTo(14, -20);
    ctx.lineTo(-14, -20);
    ctx.lineTo(-24, -14);
    ctx.lineTo(-28, 5);
    ctx.lineTo(-17, 17);
    ctx.lineTo(-10, 27);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Upper armored deck superstructure
      ctx.fillStyle = "#1e1b4b";
      ctx.strokeStyle = "rgba(139, 92, 246, 0.65)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.lineTo(15, 2);
      ctx.lineTo(12, -13);
      ctx.lineTo(-12, -13);
      ctx.lineTo(-15, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Side weapon sponsons
      ctx.fillStyle = "#312e81";
      ctx.fillRect(-25, -4, 6, 11);
      ctx.fillRect(19, -4, 6, 11);
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(-23.5, 6, 3, 3);
      ctx.fillRect(20.5, 6, 3, 3);

      // Command bridge glowing gold viewport strip
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(-7, -9, 14, 2.5);

      // Central pulsing nebula core (layered halo)
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = "#a78bfa";
      ctx.beginPath();
      ctx.arc(0, 3, 12.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = "#8b5cf6";
      ctx.beginPath();
      ctx.arc(0, 3, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ede9fe";
      ctx.beginPath();
      ctx.arc(0, 3, 3, 0, Math.PI * 2);
      ctx.fill();

      // Subtle curved forward energy deflector arc
      ctx.strokeStyle = "rgba(196, 181, 253, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 6, 26, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
    }

    // Clean segmented hull integrity bar
    const ratio = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = "rgba(7, 11, 23, 0.88)";
    ctx.fillRect(-20, -30, 40, 4.5);
    ctx.fillStyle = ratio < 0.35 ? "#f43f5e" : "#c4b5fd";
    ctx.fillRect(-19, -29, 38 * ratio, 2.5);
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3. Three Distinct Multi-Part Boss Designs
// ---------------------------------------------------------------------------

export function drawBossCharacter(
  ctx: CanvasRenderingContext2D,
  boss: BossRenderData,
  clock: number
): void {
  // Telegraphed dual-lance sightline
  if (boss.laserCharge > 0) {
    const locked = boss.laserCharge < 0.3;
    ctx.save();
    ctx.strokeStyle = locked ? "rgba(244, 63, 94, 0.9)" : "rgba(251, 191, 36, 0.48)";
    ctx.lineWidth = locked ? 3.4 : 1.6;
    ctx.setLineDash([12, 6]);
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y + 24);
    ctx.lineTo(
      boss.x + Math.cos(boss.laserAngle) * 1400,
      boss.y + 24 + Math.sin(boss.laserAngle) * 1400
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(boss.x, boss.y);

  const isPhase2 = boss.phase === 2;
  const flash = boss.hitFlash > 0;
  const accent = isPhase2 ? "#f43f5e" : "#8b5cf6";
  const secondary = isPhase2 ? "#fb923c" : "#fbbf24";

  // Armored wing structural pylons connecting wing turrets
  ctx.fillStyle = "#1e1b4b";
  ctx.strokeStyle = isPhase2 ? "rgba(244, 63, 94, 0.65)" : "rgba(196, 181, 253, 0.55)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-72, 6);
  ctx.lineTo(72, 6);
  ctx.lineTo(64, 18);
  ctx.lineTo(-64, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (boss.archetype === "dreadnought") {
    // ── BOSS 1: OBSIDIAN DREADNOUGHT (Armored Battleship + Rotating Shutters) ──
    // Twin rear thruster banks
    const jet = 10 + Math.sin(clock * 28) * 3;
    ctx.fillStyle = isPhase2 ? "rgba(244, 63, 94, 0.85)" : "rgba(139, 92, 246, 0.8)";
    for (const tx of [-24, 0, 24]) {
      ctx.beginPath();
      ctx.moveTo(tx - 6, -38);
      ctx.lineTo(tx + 6, -38);
      ctx.lineTo(tx, -38 - jet);
      ctx.closePath();
      ctx.fill();
    }

    // Layered siege hull (outer glow stroke + crisp fill)
    ctx.beginPath();
    ctx.moveTo(0, 48);
    ctx.lineTo(18, 34);
    ctx.lineTo(32, 42);
    ctx.lineTo(44, 18);
    ctx.lineTo(54, -12);
    ctx.lineTo(34, -38);
    ctx.lineTo(-34, -38);
    ctx.lineTo(-54, -12);
    ctx.lineTo(-44, 18);
    ctx.lineTo(-32, 42);
    ctx.lineTo(-18, 34);
    ctx.closePath();
    if (!flash) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = flash ? "#ffffff" : "#0b1024";
    ctx.strokeStyle = flash ? "#ffffff" : accent;
    ctx.lineWidth = 2.6;
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Inner armored spine & beveled plate lines
      ctx.fillStyle = "#17203d";
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 34);
      ctx.lineTo(28, 14);
      ctx.lineTo(32, -24);
      ctx.lineTo(-32, -24);
      ctx.lineTo(-28, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bridge viewport slits
      ctx.fillStyle = secondary;
      ctx.fillRect(-16, -22, 12, 3);
      ctx.fillRect(4, -22, 12, 3);

      // Rotating containment iris ring around reactor
      ctx.save();
      ctx.translate(0, 4);
      ctx.rotate(clock * (isPhase2 ? 2.6 : 1.1));
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (boss.archetype === "pulsar") {
    // ── BOSS 2: TWIN PULSAR CORE (Counter-Rotating Celestial Astrolabe Rings) ──
    ctx.save();
    ctx.rotate(clock * (isPhase2 ? 1.8 : 0.9));
    ctx.strokeStyle = flash ? "#ffffff" : secondary;
    if (!flash) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();
    // 4 astrolabe cardinal spikes
    ctx.fillStyle = flash ? "#ffffff" : "#1e1b4b";
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(40, -6);
      ctx.lineTo(56, 0);
      ctx.lineTo(40, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Inner counter-rotating containment ring
    ctx.save();
    ctx.rotate(-clock * (isPhase2 ? 2.8 : 1.5));
    ctx.strokeStyle = flash ? "#ffffff" : accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Central armored chalice core
    ctx.fillStyle = flash ? "#ffffff" : "#0b1024";
    ctx.strokeStyle = flash ? "#ffffff" : accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // ── BOSS 3: SINGULARITY SOVEREIGN (Event Horizon + Orbiting Obsidian Crown) ──
    // Accretion lensing halo (cached offscreen sprite, zero per-frame gradient allocs)
    const haloSprite = getSingularityHaloSprite(isPhase2);
    if (haloSprite) {
      ctx.drawImage(haloSprite, -56, -56);
    }

    // Orbiting jagged obsidian crown monoliths
    for (let k = 0; k < 6; k++) {
      const a = clock * (isPhase2 ? 1.7 : 0.9) + (k / 6) * Math.PI * 2;
      const ox = Math.cos(a) * 39;
      const oy = Math.sin(a) * 34;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = flash ? "#ffffff" : "#0f172a";
      ctx.strokeStyle = flash ? "#ffffff" : accent;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(7, 4);
      ctx.lineTo(0, 9);
      ctx.lineTo(-7, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Black event horizon center with blazing photon rim
    const photonCol = isPhase2 ? "#f43f5e" : "#fbbf24";
    ctx.save();
    ctx.globalAlpha = 0.26;
    ctx.strokeStyle = photonCol;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = flash ? "#ffffff" : "#020617";
    ctx.strokeStyle = photonCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Pulsing Core (shared radiant center for Dreadnought & Pulsar)
  if (boss.archetype !== "singularity" && !flash) {
    const pulse = 12 + Math.sin(clock * (isPhase2 ? 13 : 6)) * 2.4;
    const coreY = boss.archetype === "dreadnought" ? 4 : 0;
    const coreCol = isPhase2 ? "#f43f5e" : "#fbbf24";
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = coreCol;
    ctx.beginPath();
    ctx.arc(0, coreY, pulse * 1.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, coreY, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, coreY, pulse * 0.44, 0, Math.PI * 2);
    ctx.fill();
  }

  // Articulated Wing Gunship Turrets (or Scorched Destroyed Sockets)
  for (const t of boss.turrets) {
    ctx.save();
    ctx.translate(t.offsetX, t.offsetY);
    if (!t.alive) {
      // Scorched damaged turret socket
      ctx.fillStyle = "#090d16";
      ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      continue;
    }

    // Armored hexagonal turret housing + twin barrels
    ctx.fillStyle = t.hitFlash > 0 ? "#ffffff" : "#111827";
    ctx.strokeStyle = t.hitFlash > 0 ? "#ffffff" : secondary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const rx = Math.cos(a) * 16;
      const ry = Math.sin(a) * 16;
      if (k === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin forward gun barrels
    ctx.fillStyle = "#475569";
    ctx.fillRect(-6, 10, 3.5, 9);
    ctx.fillRect(2.5, 10, 3.5, 9);

    // Turret sensor eye
    ctx.fillStyle = "#f43f5e";
    ctx.beginPath();
    ctx.arc(0, 2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Mini turret HP arc
    const tRatio = clamp(t.hp / Math.max(1, t.maxHp), 0, 1);
    ctx.strokeStyle = tRatio < 0.35 ? "#f43f5e" : "#fbbf24";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 20, -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 0.7 * tRatio);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 4. Faceted Power-Up Capsules with Bespoke Vector Icons
// ---------------------------------------------------------------------------

export function drawPowerUpCapsule(
  ctx: CanvasRenderingContext2D,
  pu: PowerUpRenderData,
  clock: number
): void {
  const palette = POWERUP_COLORS[pu.kind];
  const bob = Math.sin(pu.age * 6) * 2.5;
  const r = pu.radius;

  ctx.save();
  ctx.translate(pu.x, pu.y + bob);

  // Slowly rotating outer energy halo ring
  ctx.save();
  ctx.rotate(clock * 1.8);
  ctx.strokeStyle = palette.glow;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Faceted hexagonal crystal pod (layered halo + crisp border)
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 - Math.PI / 6;
    const rx = Math.cos(a) * r;
    const ry = Math.sin(a) * r;
    if (k === 0) ctx.moveTo(rx, ry);
    else ctx.lineTo(rx, ry);
  }
  ctx.closePath();
  ctx.save();
  ctx.globalAlpha = 0.26;
  ctx.strokeStyle = palette.color;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = palette.bg;
  ctx.strokeStyle = palette.color;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();

  // Bespoke Crisp Vector Icon per Power-Up
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (pu.kind === "spread") {
    // 3-way fan bolts
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.lineTo(0, -6);
    ctx.moveTo(0, 5);
    ctx.lineTo(-5.5, -4);
    ctx.moveTo(0, 5);
    ctx.lineTo(5.5, -4);
    ctx.stroke();
  } else if (pu.kind === "homing") {
    // Lock-on reticle
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.moveTo(-7, 0);
    ctx.lineTo(-3, 0);
    ctx.moveTo(3, 0);
    ctx.lineTo(7, 0);
    ctx.moveTo(0, -7);
    ctx.lineTo(0, -3);
    ctx.moveTo(0, 3);
    ctx.lineTo(0, 7);
    ctx.stroke();
  } else if (pu.kind === "overdrive") {
    // Lightning bolt
    ctx.beginPath();
    ctx.moveTo(1.5, -6.5);
    ctx.lineTo(-4.5, 0.8);
    ctx.lineTo(0.2, 0.8);
    ctx.lineTo(-1.8, 6.5);
    ctx.lineTo(4.5, -0.8);
    ctx.lineTo(-0.2, -0.8);
    ctx.closePath();
    ctx.fill();
  } else if (pu.kind === "shield") {
    // Aegis shield crest
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5.5, -3.8);
    ctx.lineTo(4.8, 2);
    ctx.lineTo(0, 6.5);
    ctx.lineTo(-4.8, 2);
    ctx.lineTo(-5.5, -3.8);
    ctx.closePath();
    ctx.stroke();
  } else if (pu.kind === "emp") {
    // Concentric nova rings
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Hull repair cross
    ctx.fillRect(-1.8, -5.8, 3.6, 11.6);
    ctx.fillRect(-5.8, -1.8, 11.6, 3.6);
  }

  ctx.restore();
}

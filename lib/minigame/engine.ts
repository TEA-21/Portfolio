/**
 * lib/minigame/engine.ts
 *
 * Starfall Overdrive — Full-Bleed 60fps Space Shooter & Dodge Canvas Engine.
 *
 * Decoupled from React render cycles: runs a delta-time normalized simulation loop,
 * wave & multi-phase boss director, graze & combo system, power-up pickups,
 * parallax cosmic backdrop, and tactile hitstop / screen-shake / particle juice.
 */

import {
  ArcadeGameState,
  ArcadeHudSnapshot,
  BossArchetype,
  EnemyKind,
  PowerUpKind,
  WeaponMode,
  loadArcadeRecords,
  saveArcadeRun,
} from "./types";
import {
  WaveProfile,
  computeAdaptiveSpawnDelay,
  getWaveProfile,
  selectFormation,
} from "./difficulty";
import {
  drawAriaMascot,
  drawBossCharacter,
  drawEnemyCharacter,
  drawPowerUpCapsule,
} from "./sprites";
import {
  playBlasterShotSound,
  playBossExplosionSound,
  playBossWarningSound,
  playComboKillSound,
  playEmpNovaSound,
  playEnemyHitSound,
  playGameOverSound,
  playGrazeTickSound,
  playHullDamageSound,
  playPhaseDashSound,
  playPowerupSound,
} from "@/lib/audio";

interface Star {
  x: number;
  y: number;
  z: number; // 0.3..1.4 parallax speed factor
  size: number;
  color: string;
  alpha: number;
}

interface NebulaPuff {
  x: number;
  y: number;
  r: number;
  color: string;
  speed: number;
  sprite?: HTMLCanvasElement;
}

interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  color: string;
  homing: boolean;
  life: number;
}

interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  grazed: boolean;
  life: number;
}

interface Enemy {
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
  fireCooldown: number;
  angle: number;
  rotSpeed: number;
  hitFlash: number;
  scoreValue: number;
  // Sniper lock-on telegraph state
  aimTimer: number;
  aimAngle: number;
  // Formation target Y
  targetY: number;
  phaseOffset: number;
  guaranteedDrop: boolean;
}

interface BossTurret {
  offsetX: number;
  offsetY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlash: number;
  fireCooldown: number;
}

interface Boss {
  archetype: BossArchetype;
  name: string;
  x: number;
  y: number;
  targetY: number;
  vx: number;
  hp: number;
  maxHp: number;
  radius: number;
  age: number;
  phase: 1 | 2;
  hitFlash: number;
  patternTimer: number;
  patternIndex: number;
  spiralAngle: number;
  laserCharge: number;
  laserAngle: number;
  turrets: BossTurret[];
}

interface PowerUp {
  kind: PowerUpKind;
  x: number;
  y: number;
  vy: number;
  age: number;
  radius: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  drag: number;
  glow?: boolean;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

interface Afterimage {
  x: number;
  y: number;
  tilt: number;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

const MAX_HULL = 4;
const MAX_EMP = 3;
const DASH_DURATION = 0.26;
const DASH_COOLDOWN = 1.55;
const COMBO_WINDOW = 3.2;
const WEAPON_BUFF_DURATION = 11.5;

const BOSS_NAMES: Record<BossArchetype, string> = {
  dreadnought: "Obsidian Dreadnought",
  pulsar: "Twin Pulsar Core",
  singularity: "Singularity Sovereign",
};

const POWERUP_META: Record<
  PowerUpKind,
  { label: string; short: string; color: string; bg: string }
> = {
  spread: { label: "Tri-Spread", short: "W", color: "#fbbf24", bg: "rgba(251,191,36,0.22)" },
  homing: { label: "Homing", short: "H", color: "#c4b5fd", bg: "rgba(139,92,246,0.25)" },
  overdrive: { label: "Overdrive", short: "O", color: "#f59e0b", bg: "rgba(245,158,11,0.24)" },
  shield: { label: "Aegis Shield", short: "S", color: "#38bdf8", bg: "rgba(56,189,248,0.22)" },
  emp: { label: "EMP Nova", short: "E", color: "#a78bfa", bg: "rgba(167,139,250,0.25)" },
  repair: { label: "Hull Repair", short: "+", color: "#4ade80", bg: "rgba(74,222,128,0.22)" },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export class StarfallOverdriveEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: ArcadeHudSnapshot) => void;
  private onRunEnd?: (result: {
    score: number;
    wave: number;
    maxCombo: number;
    isNewRecord: boolean;
  }) => void;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private reducedMotion = false;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastHudPush = 0;
  private running = false;

  // Game State
  private state: ArcadeGameState = "TITLE";
  private score = 0;
  private highScore = 0;
  private isNewRecord = false;
  private wave = 1;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;
  private waveQueueTimer = 0;
  private waveEnemiesRemainingToSpawn = 0;
  private waveSpawnElapsed = 0;
  private waveProfile: WaveProfile = getWaveProfile(1);
  private waveSurgeTriggered = false;
  private bossActiveWave = false;

  // Combo & Stats
  private combo = 0;
  private comboTimer = 0;
  private enemiesDefeated = 0;
  private maxCombo = 0;
  private grazes = 0;
  private bossesDefeated = 0;

  // Player State (ARIA Cadet Mascot)
  private player = {
    x: 640,
    y: 520,
    vx: 0,
    vy: 0,
    tilt: 0,
    radius: 14,
    grazeRadius: 44,
    hull: MAX_HULL,
    shieldActive: true,
    invulnTimer: 0,
    hurtTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 0,
    dashDirY: -1,
    fireCooldown: 0,
    missileCooldown: 0,
    weaponMode: "twin" as WeaponMode,
    weaponTimer: 0,
    empCharges: 1,
    muzzleFlash: 0,
  };

  // Input State
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerX = 640;
  private pointerY = 520;
  private pointerMode: "pointer" | "keyboard" = "pointer";

  // World & Juice
  private stars: Star[] = [];
  private nebulae: NebulaPuff[] = [];
  private playerBullets: PlayerBullet[] = [];
  private enemyBullets: EnemyBullet[] = [];
  private enemies: Enemy[] = [];
  private boss: Boss | null = null;
  private powerUps: PowerUp[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private afterimages: Afterimage[] = [];
  private floatingTexts: FloatingText[] = [];
  private nextEnemyId = 1;

  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private damageFlash = 0;
  private clock = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: ArcadeHudSnapshot) => void,
    onRunEnd?: (result: {
      score: number;
      wave: number;
      maxCombo: number;
      isNewRecord: boolean;
    }) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      throw new Error("Could not acquire 2D rendering context");
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.onRunEnd = onRunEnd;

    if (typeof window !== "undefined") {
      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    const records = loadArcadeRecords();
    this.highScore = records.bestScore;

    this.resize(window.innerWidth, window.innerHeight);
    this.initBackdrop();
    this.centerPlayer();
    this.pushHud(true);
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = Math.min((now - this.lastTimestamp) / 1000, 0.05);
      this.lastTimestamp = now;
      this.update(rawDt, now);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.keys.clear();
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.player.x = clamp(this.player.x, 36, this.width - 36);
    this.player.y = clamp(this.player.y, 76, this.height - 44);
    this.pointerX = clamp(this.pointerX, 36, this.width - 36);
    this.pointerY = clamp(this.pointerY, 76, this.height - 44);
  }

  public startNewRun(): void {
    const records = loadArcadeRecords();
    this.highScore = records.bestScore;
    this.isNewRecord = false;
    this.score = 0;
    this.wave = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.enemiesDefeated = 0;
    this.maxCombo = 0;
    this.grazes = 0;
    this.bossesDefeated = 0;

    this.playerBullets = [];
    this.enemyBullets = [];
    this.enemies = [];
    this.boss = null;
    this.powerUps = [];
    this.particles = [];
    this.shockwaves = [];
    this.afterimages = [];
    this.floatingTexts = [];
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.damageFlash = 0;

    this.centerPlayer();
    this.player.hull = MAX_HULL;
    this.player.shieldActive = true;
    this.player.invulnTimer = 1.25;
    this.player.hurtTimer = 0;
    this.player.dashTimer = 0;
    this.player.dashCooldown = 0;
    this.player.fireCooldown = 0;
    this.player.missileCooldown = 0;
    this.player.weaponMode = "twin";
    this.player.weaponTimer = 0;
    this.player.empCharges = 1;
    this.keys.clear();

    this.state = "PLAYING";
    this.beginWave(1);
    this.spawnShockwave(this.player.x, this.player.y, 110, "#fbbf24", 2.5, 0.35);
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.state === "PLAYING") {
      this.state = "PAUSED";
      this.keys.clear();
      this.pushHud(true);
    } else if (this.state === "PAUSED") {
      this.state = "PLAYING";
      this.lastTimestamp = performance.now();
      this.pushHud(true);
    }
  }

  public resume(): void {
    if (this.state === "PAUSED") {
      this.state = "PLAYING";
      this.lastTimestamp = performance.now();
      this.pushHud(true);
    }
  }

  public getState(): ArcadeGameState {
    return this.state;
  }

  public getRunSummary(): {
    score: number;
    wave: number;
    maxCombo: number;
    isNewRecord: boolean;
  } | null {
    if (this.score <= 0 && this.enemiesDefeated === 0) return null;
    return {
      score: this.score,
      wave: this.wave,
      maxCombo: this.maxCombo,
      isNewRecord: this.isNewRecord,
    };
  }

  // ---------------------------------------------------------------------------
  // Input Handlers
  // ---------------------------------------------------------------------------

  public setPointer(x: number, y: number, active: boolean): void {
    this.pointerX = clamp(x, 28, this.width - 28);
    this.pointerY = clamp(y, 70, this.height - 36);
    this.pointerActive = active;
    this.pointerMode = "pointer";
  }

  public handleKeyDown(code: string): void {
    this.keys.add(code);
    if (
      code === "KeyW" ||
      code === "KeyA" ||
      code === "KeyS" ||
      code === "KeyD" ||
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight"
    ) {
      this.pointerMode = "keyboard";
    }

    if (this.state === "PLAYING") {
      if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight") {
        this.triggerDash();
      } else if (code === "KeyE" || code === "KeyQ") {
        this.triggerEmp();
      }
    }
  }

  public handleKeyUp(code: string): void {
    this.keys.delete(code);
  }

  public clearInputs(): void {
    this.keys.clear();
    this.pointerActive = false;
  }

  public triggerDash(): void {
    if (this.state !== "PLAYING") return;
    if (this.player.dashCooldown > 0 || this.player.dashTimer > 0) return;

    let dx = 0;
    let dy = 0;

    if (this.pointerMode === "keyboard") {
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) dx -= 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) dx += 1;
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) dy -= 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) dy += 1;
    } else {
      const pdx = this.pointerX - this.player.x;
      const pdy = this.pointerY - this.player.y;
      if (Math.hypot(pdx, pdy) > 12) {
        dx = pdx;
        dy = pdy;
      }
    }

    const len = Math.hypot(dx, dy);
    if (len < 0.01) {
      // Default upward evade if stationary
      dx = 0;
      dy = -1;
    } else {
      dx /= len;
      dy /= len;
    }

    this.player.dashDirX = dx;
    this.player.dashDirY = dy;
    this.player.dashTimer = DASH_DURATION;
    this.player.dashCooldown = DASH_COOLDOWN;
    this.player.invulnTimer = Math.max(this.player.invulnTimer, DASH_DURATION + 0.08);

    playPhaseDashSound();
    this.spawnShockwave(this.player.x, this.player.y, 72, "#c4b5fd", 2.2, 0.24);
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 190;
      this.particles.push({
        x: this.player.x,
        y: this.player.y,
        vx: Math.cos(a) * spd - dx * 120,
        vy: Math.sin(a) * spd - dy * 120,
        size: 2.5 + Math.random() * 2.5,
        color: i % 2 === 0 ? "#fbbf24" : "#c4b5fd",
        life: 0.28 + Math.random() * 0.16,
        maxLife: 0.44,
        drag: 0.94,
        glow: true,
      });
    }
    this.pushHud(true);
  }

  public triggerEmp(): void {
    if (this.state !== "PLAYING") return;
    if (this.player.empCharges <= 0) return;

    this.player.empCharges -= 1;
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.75);
    playEmpNovaSound();
    this.triggerShake(12, 0.35);

    const maxR = Math.hypot(this.width, this.height) * 0.72;
    this.spawnShockwave(this.player.x, this.player.y, maxR, "#c4b5fd", 4.5, 0.55);
    this.spawnShockwave(this.player.x, this.player.y, maxR * 0.65, "#fbbf24", 2.5, 0.42);

    // Vaporize all enemy bullets into bonus starlight points
    const clearedBullets = this.enemyBullets.length;
    for (const b of this.enemyBullets) {
      this.particles.push({
        x: b.x,
        y: b.y,
        vx: (Math.random() - 0.5) * 90,
        vy: (Math.random() - 0.5) * 90,
        size: 3,
        color: "#fbbf24",
        life: 0.35,
        maxLife: 0.35,
        drag: 0.92,
      });
    }
    this.enemyBullets = [];
    if (clearedBullets > 0) {
      const bonus = clearedBullets * 25;
      this.addScore(bonus);
      this.spawnFloatingText(
        this.player.x,
        this.player.y - 34,
        `EMP NOVA +${bonus}`,
        "#c4b5fd",
        14
      );
    } else {
      this.spawnFloatingText(this.player.x, this.player.y - 34, "EMP NOVA", "#c4b5fd", 14);
    }

    // Heavy pulse damage to all enemies and boss
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.hp -= 9;
      e.hitFlash = 0.2;
      if (e.hp <= 0) {
        this.destroyEnemy(i);
      }
    }

    if (this.boss) {
      this.damageBossCore(14, this.boss.x, this.boss.y);
      for (const t of this.boss.turrets) {
        if (t.alive) {
          t.hp -= 10;
          t.hitFlash = 0.2;
          if (t.hp <= 0) {
            t.alive = false;
            this.spawnExplosion(this.boss.x + t.offsetX, this.boss.y + t.offsetY, "#fbbf24", 22);
            this.addScore(400);
          }
        }
      }
    }

    this.pushHud(true);
  }

  // ---------------------------------------------------------------------------
  // Setup & Wave Director
  // ---------------------------------------------------------------------------

  private centerPlayer(): void {
    this.player.x = this.width * 0.5;
    this.player.y = this.height * 0.78;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.tilt = 0;
    this.pointerX = this.player.x;
    this.pointerY = this.player.y;
  }

  private initBackdrop(): void {
    this.stars = [];
    const starCount = 135;
    const palette = ["#f8fafc", "#e0f2fe", "#c4b5fd", "#fbbf24"];
    for (let i = 0; i < starCount; i++) {
      const z = 0.25 + Math.random() * 1.15;
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        z,
        size: z > 1.0 ? 2.1 : z > 0.65 ? 1.4 : 0.9,
        color: palette[Math.floor(Math.random() * palette.length)],
        alpha: 0.25 + z * 0.52,
      });
    }

    const createNebulaSprite = (r: number, color: string): HTMLCanvasElement | undefined => {
      if (typeof document === "undefined") return undefined;
      const size = Math.ceil(r * 2);
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const octx = off.getContext("2d");
      if (!octx) return undefined;
      const grad = octx.createRadialGradient(r, r, 10, r, r, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, "rgba(3, 7, 18, 0)");
      octx.fillStyle = grad;
      octx.fillRect(0, 0, size, size);
      return off;
    };

    this.nebulae = [
      { x: this.width * 0.22, y: this.height * 0.28, r: 280, color: "rgba(99, 102, 241, 0.085)", speed: 12 },
      { x: this.width * 0.78, y: this.height * 0.55, r: 320, color: "rgba(139, 92, 246, 0.075)", speed: 9 },
      { x: this.width * 0.5, y: this.height * 0.12, r: 240, color: "rgba(245, 158, 11, 0.045)", speed: 15 },
    ].map((n) => ({ ...n, sprite: createNebulaSprite(n.r, n.color) }));
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    this.waveProfile = getWaveProfile(waveNum);
    this.waveSpawnElapsed = 0;
    this.waveSurgeTriggered = false;
    this.waveQueueTimer = this.waveProfile.initialDelay;
    this.bossActiveWave = this.waveProfile.isBossWave;

    if (this.bossActiveWave && this.waveProfile.bossArchetype) {
      const arch = this.waveProfile.bossArchetype;
      this.waveBanner = `Boss Incoming · ${BOSS_NAMES[arch]}`;
      this.waveBannerTimer = 2.4;
      this.waveEnemiesRemainingToSpawn = 0;
      playBossWarningSound();
      this.spawnBoss(arch, waveNum);
    } else {
      this.waveBanner = waveNum === 1 ? "Wave 1 · Starfall Sector" : `Wave ${waveNum}`;
      this.waveBannerTimer = 1.6;
      this.waveEnemiesRemainingToSpawn = this.waveProfile.totalEnemies;
    }

    this.pushHud(true);
  }

  private spawnBoss(archetype: BossArchetype, waveNum: number): void {
    const scale = 1 + (waveNum - 3) * 0.24;
    const maxHp = Math.round(108 * scale);
    const turretHp = Math.round(30 * scale);

    this.boss = {
      archetype,
      name: BOSS_NAMES[archetype],
      x: this.width * 0.5,
      y: -95,
      targetY: Math.max(132, Math.min(182, this.height * 0.22)),
      vx: 138 + waveNum * 11,
      hp: maxHp,
      maxHp,
      radius: 46,
      age: 0,
      phase: 1,
      hitFlash: 0,
      patternTimer: 1.05,
      patternIndex: 0,
      spiralAngle: 0,
      laserCharge: 0,
      laserAngle: Math.PI / 2,
      turrets: [
        { offsetX: -68, offsetY: 12, hp: turretHp, maxHp: turretHp, alive: true, hitFlash: 0, fireCooldown: 1.15 },
        { offsetX: 68, offsetY: 12, hp: turretHp, maxHp: turretHp, alive: true, hitFlash: 0, fireCooldown: 1.45 },
      ],
    };
  }

  private spawnFormation(forcedKind?: EnemyKind, forcedCount?: number): void {
    const w = this.width;
    const profile = this.waveProfile;
    const diff = profile.hpScale;
    const choice = forcedKind
      ? { kind: forcedKind, count: forcedCount ?? 1 }
      : selectFormation(this.wave, this.waveEnemiesRemainingToSpawn, this.waveSpawnElapsed, Math.random());

    const count = choice.count;

    if (choice.kind === "dart") {
      // Aggressive V-Formation of Viper Dart Interceptors
      const centerX = clamp(120 + Math.random() * (w - 240), 100, w - 100);
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 54;
        this.enemies.push({
          id: this.nextEnemyId++,
          kind: "dart",
          x: clamp(centerX + spread, 48, w - 48),
          y: -34 - Math.abs(spread) * 0.5,
          vx: (i % 2 === 0 ? 1 : -1) * 48,
          vy: (155 + this.wave * 13) * (0.95 + Math.random() * 0.16),
          hp: Math.round(2 * diff),
          maxHp: Math.round(2 * diff),
          radius: 17,
          age: 0,
          fireCooldown: (0.48 + Math.random() * 0.55) * profile.fireRateScale,
          angle: Math.PI / 2,
          rotSpeed: 0,
          hitFlash: 0,
          scoreValue: 130,
          aimTimer: 0,
          aimAngle: Math.PI / 2,
          targetY: 160,
          phaseOffset: i * 1.15,
          guaranteedDrop: false,
        });
      }
      if (!forcedKind) this.waveEnemiesRemainingToSpawn = Math.max(0, this.waveEnemiesRemainingToSpawn - count);
    } else if (choice.kind === "hex") {
      // Aegis Prism Sentinel Drones
      for (let i = 0; i < count; i++) {
        const slot = count === 1 ? 0.25 + Math.random() * 0.5 : (i + 0.5) / count;
        const px = w * slot + (Math.random() * 70 - 35);
        this.enemies.push({
          id: this.nextEnemyId++,
          kind: "hex",
          x: clamp(px, 64, w - 64),
          y: -40 - i * 24,
          vx: (Math.random() - 0.5) * 58,
          vy: 148 + this.wave * 8,
          hp: Math.round(5 * diff),
          maxHp: Math.round(5 * diff),
          radius: 21,
          age: 0,
          fireCooldown: (0.85 + i * 0.3) * profile.fireRateScale,
          angle: 0,
          rotSpeed: 1.7 + this.wave * 0.14,
          hitFlash: 0,
          scoreValue: 240,
          aimTimer: 0,
          aimAngle: 0,
          targetY: 108 + Math.random() * Math.min(180, this.height * 0.26),
          phaseOffset: Math.random() * Math.PI * 2,
          guaranteedDrop: false,
        });
      }
      if (!forcedKind) this.waveEnemiesRemainingToSpawn = Math.max(0, this.waveEnemiesRemainingToSpawn - count);
    } else if (choice.kind === "sniper") {
      // Rail-Valkyrie Hunter(s) with crisp telegraphed lock-on lance
      for (let i = 0; i < count; i++) {
        const x = count === 2
          ? w * (i === 0 ? 0.22 : 0.78) + (Math.random() * 60 - 30)
          : 90 + Math.random() * (w - 180);
        this.enemies.push({
          id: this.nextEnemyId++,
          kind: "sniper",
          x: clamp(x, 70, w - 70),
          y: -44,
          vx: 0,
          vy: 165 + this.wave * 8,
          hp: Math.round(4 * diff),
          maxHp: Math.round(4 * diff),
          radius: 19,
          age: 0,
          fireCooldown: (0.85 + i * 0.35) * profile.fireRateScale,
          angle: Math.PI / 2,
          rotSpeed: 0,
          hitFlash: 0,
          scoreValue: 280,
          aimTimer: 0,
          aimAngle: Math.PI / 2,
          targetY: 96 + Math.random() * 95,
          phaseOffset: Math.random() * 6,
          guaranteedDrop: false,
        });
      }
      if (!forcedKind) this.waveEnemiesRemainingToSpawn = Math.max(0, this.waveEnemiesRemainingToSpawn - count);
    } else if (choice.kind === "asteroid") {
      // Obsidian Star-Geode Splitter Asteroid(s)
      for (let i = 0; i < count; i++) {
        const x = 80 + Math.random() * (w - 160);
        this.enemies.push({
          id: this.nextEnemyId++,
          kind: "asteroid",
          x,
          y: -48 - i * 32,
          vx: (Math.random() - 0.5) * 95,
          vy: 108 + this.wave * 8 + Math.random() * 45,
          hp: Math.round(4.5 * diff),
          maxHp: Math.round(4.5 * diff),
          radius: 25,
          age: 0,
          fireCooldown: 99,
          angle: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() > 0.5 ? 1 : -1) * (1.1 + Math.random() * 1.2),
          hitFlash: 0,
          scoreValue: 190,
          aimTimer: 0,
          aimAngle: 0,
          targetY: this.height + 80,
          phaseOffset: 0,
          guaranteedDrop: false,
        });
      }
      if (!forcedKind) this.waveEnemiesRemainingToSpawn = Math.max(0, this.waveEnemiesRemainingToSpawn - count);
    } else {
      // Nebula Bastion Heavy Cruiser (Guaranteed Power-Up Carrier)
      const x = 130 + Math.random() * (w - 260);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: "cruiser",
        x,
        y: -54,
        vx: (Math.random() > 0.5 ? 1 : -1) * (66 + this.wave * 5),
        vy: 128,
        hp: Math.round(9.5 * diff),
        maxHp: Math.round(9.5 * diff),
        radius: 27,
        age: 0,
        fireCooldown: 0.95 * profile.fireRateScale,
        angle: Math.PI / 2,
        rotSpeed: 0,
        hitFlash: 0,
        scoreValue: 450,
        aimTimer: 0,
        aimAngle: Math.PI / 2,
        targetY: 112 + Math.random() * 90,
        phaseOffset: Math.random() * Math.PI * 2,
        guaranteedDrop: true,
      });
      if (!forcedKind) this.waveEnemiesRemainingToSpawn = Math.max(0, this.waveEnemiesRemainingToSpawn - 1);
    }
  }

  // ---------------------------------------------------------------------------
  // Main Simulation Step
  // ---------------------------------------------------------------------------

  private update(dt: number, now: number): void {
    this.clock += dt;

    // Always animate parallax stars & nebulae (even on Title screen)
    const starSpeedMul = this.state === "PLAYING" ? 1.15 : 0.48;
    for (const s of this.stars) {
      s.y += s.z * 95 * starSpeedMul * dt;
      if (s.y > this.height + 4) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
    }
    for (const n of this.nebulae) {
      n.y += n.speed * starSpeedMul * dt;
      if (n.y - n.r > this.height) {
        n.y = -n.r;
        n.x = Math.random() * this.width;
      }
    }

    // Idle ARIA hover showcase in unobstructed upper starry band on TITLE screen
    if (this.state === "TITLE") {
      this.player.x = this.width * 0.5 + Math.sin(this.clock * 1.25) * 44;
      this.player.y = Math.max(108, this.height * 0.17) + Math.cos(this.clock * 2.1) * 9;
      this.player.vx = Math.cos(this.clock * 1.25) * 55;
      this.player.tilt = Math.cos(this.clock * 1.25) * 0.24;
      this.emitThrusterParticle();
      this.updateParticles(dt);
      return;
    }

    if (this.state !== "PLAYING") {
      this.updateParticles(dt);
      return;
    }

    // Hitstop micro-freeze for crisp combat impact feel
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticles(dt * 0.35);
      return;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.6);
    }
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = null;
      }
    }

    // Combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
      }
    }

    // Weapon buff timer
    if (this.player.weaponMode !== "twin") {
      this.player.weaponTimer -= dt;
      if (this.player.weaponTimer <= 0) {
        this.player.weaponMode = "twin";
        this.player.weaponTimer = 0;
      }
    }

    this.updatePlayer(dt);
    this.updateWaveDirector(dt);
    this.updatePlayerBullets(dt);
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateEnemyBullets(dt);
    this.updatePowerUps(dt);
    this.updateParticles(dt);

    if (now - this.lastHudPush >= 65) {
      this.pushHud(false);
      this.lastHudPush = now;
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.muzzleFlash > 0) p.muzzleFlash = Math.max(0, p.muzzleFlash - dt);

    const prevX = p.x;

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      const dashSpeed = 880;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Afterimage ribbon during dash
      this.afterimages.push({
        x: p.x,
        y: p.y,
        tilt: p.tilt,
        life: 0.22,
        maxLife: 0.22,
      });
    } else if (this.pointerMode === "keyboard") {
      let ix = 0;
      let iy = 0;
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iy -= 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iy += 1;

      const len = Math.hypot(ix, iy);
      const moveSpeed = 480;
      const targetVx = len > 0 ? (ix / len) * moveSpeed : 0;
      const targetVy = len > 0 ? (iy / len) * moveSpeed : 0;
      const accel = 1 - Math.exp(-16 * dt);
      p.vx += (targetVx - p.vx) * accel;
      p.vy += (targetVy - p.vy) * accel;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    } else {
      // Smooth spring-damped pointer tracking (responsive with subtle organic weight)
      const followRate = 1 - Math.exp(-18 * dt);
      const targetX = this.pointerX;
      const targetY = this.pointerY;
      p.vx = (targetX - p.x) * 14;
      p.vy = (targetY - p.y) * 14;
      p.x += (targetX - p.x) * followRate;
      p.y += (targetY - p.y) * followRate;
    }

    p.x = clamp(p.x, 44, this.width - 44);
    p.y = clamp(p.y, 76, this.height - 46);

    // Smooth banking roll tilt
    const deltaX = (p.x - prevX) / Math.max(dt, 0.008);
    const targetTilt = clamp(deltaX / 680, -0.42, 0.42);
    p.tilt += (targetTilt - p.tilt) * (1 - Math.exp(-14 * dt));

    this.emitThrusterParticle();

    // Auto-Fire Weapon Cadence
    p.fireCooldown -= dt;
    const cadence =
      p.weaponMode === "overdrive"
        ? 0.085
        : p.weaponMode === "spread"
        ? 0.145
        : 0.135;

    if (p.fireCooldown <= 0) {
      p.fireCooldown = cadence;
      p.muzzleFlash = 0.055;
      this.firePlayerWeapon();
    }

    // Secondary Homing Missiles while Homing mode active
    if (p.weaponMode === "homing") {
      p.missileCooldown -= dt;
      if (p.missileCooldown <= 0) {
        p.missileCooldown = 0.34;
        for (const side of [-1, 1]) {
          this.playerBullets.push({
            x: p.x + side * 16,
            y: p.y - 4,
            vx: side * 150,
            vy: -360,
            damage: 2.2,
            radius: 5,
            color: "#c4b5fd",
            homing: true,
            life: 2.4,
          });
        }
      }
    }
  }

  private firePlayerWeapon(): void {
    const p = this.player;
    const speed = -900;

    if (p.weaponMode === "spread") {
      const angles = [-0.26, -0.11, 0, 0.11, 0.26];
      angles.forEach((ang, idx) => {
        this.playerBullets.push({
          x: p.x + (idx - 2) * 5,
          y: p.y - 16,
          vx: Math.sin(ang) * 860,
          vy: -Math.cos(ang) * 860,
          damage: 1.05,
          radius: 4.5,
          color: "#fbbf24",
          homing: false,
          life: 1.4,
        });
      });
      playBlasterShotSound(2);
    } else if (p.weaponMode === "overdrive") {
      for (const offset of [-11, 0, 11]) {
        this.playerBullets.push({
          x: p.x + offset,
          y: p.y - 18,
          vx: offset * 2.5,
          vy: speed * 1.15,
          damage: 1.35,
          radius: 5,
          color: offset === 0 ? "#fef08a" : "#f59e0b",
          homing: false,
          life: 1.3,
        });
      }
      playBlasterShotSound(3);
    } else {
      // Twin Starlight Blasters
      for (const offset of [-10, 10]) {
        this.playerBullets.push({
          x: p.x + offset,
          y: p.y - 16,
          vx: 0,
          vy: speed,
          damage: 1.2,
          radius: 4.5,
          color: "#fbbf24",
          homing: false,
          life: 1.4,
        });
      }
      playBlasterShotSound(1);
    }
  }

  private emitThrusterParticle(): void {
    const p = this.player;
    for (const side of [-12, 12]) {
      this.particles.push({
        x: p.x + side + (Math.random() - 0.5) * 2.5,
        y: p.y + 18,
        vx: (Math.random() - 0.5) * 22 - p.vx * 0.08,
        vy: 145 + Math.random() * 95,
        size: 2.2 + Math.random() * 2.2,
        color: p.dashTimer > 0 ? "#c4b5fd" : Math.random() > 0.35 ? "#fbbf24" : "#f97316",
        life: 0.16 + Math.random() * 0.08,
        maxLife: 0.24,
        drag: 0.94,
      });
    }
  }

  private updateWaveDirector(dt: number): void {
    this.waveSpawnElapsed += dt;

    if (this.bossActiveWave) {
      if (!this.boss && this.enemies.length === 0) {
        this.waveQueueTimer -= dt;
        if (this.waveQueueTimer <= 0) {
          this.beginWave(this.wave + 1);
        }
      }
      return;
    }

    // Mid-wave tactical surge once half the wave spawns — keeps pacing sharp and exciting
    if (
      !this.waveSurgeTriggered &&
      this.waveEnemiesRemainingToSpawn > 0 &&
      this.waveEnemiesRemainingToSpawn <= this.waveProfile.surgeThresholdRemaining
    ) {
      this.waveSurgeTriggered = true;
      this.spawnFormation("sniper", this.wave >= 4 ? 2 : 1);
      if (this.wave >= 2) {
        this.spawnFormation("dart", 3);
      }
    }

    if (this.waveEnemiesRemainingToSpawn > 0) {
      this.waveQueueTimer -= dt;
      // If screen clears quickly, pull next formation in immediately with zero dead air
      if (this.enemies.length === 0 && this.waveQueueTimer > 0.26) {
        this.waveQueueTimer = 0.26;
      }
      if (this.waveQueueTimer <= 0) {
        this.spawnFormation();
        this.waveQueueTimer = computeAdaptiveSpawnDelay(this.waveProfile, this.enemies.length);
      }
    } else if (this.enemies.length === 0) {
      this.waveQueueTimer -= dt;
      if (this.waveQueueTimer <= 0) {
        this.beginWave(this.wave + 1);
      }
    }
  }

  private updatePlayerBullets(dt: number): void {
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      b.life -= dt;

      // Smooth homing steering toward nearest target
      if (b.homing) {
        let nearestX: number | null = null;
        let nearestY: number | null = null;
        let bestDist = Infinity;

        for (const e of this.enemies) {
          const d = distSq(b.x, b.y, e.x, e.y);
          if (d < bestDist) {
            bestDist = d;
            nearestX = e.x;
            nearestY = e.y;
          }
        }
        if (this.boss) {
          const d = distSq(b.x, b.y, this.boss.x, this.boss.y);
          if (d < bestDist) {
            nearestX = this.boss.x;
            nearestY = this.boss.y;
          }
        }
        if (nearestX !== null && nearestY !== null) {
          const desiredAngle = Math.atan2(nearestY - b.y, nearestX - b.x);
          const currentAngle = Math.atan2(b.vy, b.vx);
          let diff = desiredAngle - currentAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAngle = currentAngle + clamp(diff, -8.5 * dt, 8.5 * dt);
          const speed = Math.min(760, Math.hypot(b.vx, b.vy) + 420 * dt);
          b.vx = Math.cos(nextAngle) * speed;
          b.vy = Math.sin(nextAngle) * speed;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (
        b.life <= 0 ||
        b.y < -30 ||
        b.y > this.height + 30 ||
        b.x < -30 ||
        b.x > this.width + 30
      ) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      // Check enemy collisions
      let hit = false;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        const r = e.radius + b.radius;
        if (distSq(b.x, b.y, e.x, e.y) <= r * r) {
          e.hp -= b.damage;
          e.hitFlash = 0.11;
          hit = true;
          this.spawnHitSparks(b.x, b.y, b.color, 4);
          if (e.hp <= 0) {
            this.destroyEnemy(j);
          } else {
            playEnemyHitSound();
          }
          break;
        }
      }

      if (hit) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      // Check boss turrets & core
      if (this.boss) {
        const boss = this.boss;
        for (const t of boss.turrets) {
          if (!t.alive) continue;
          const tx = boss.x + t.offsetX;
          const ty = boss.y + t.offsetY;
          if (distSq(b.x, b.y, tx, ty) <= (18 + b.radius) ** 2) {
            t.hp -= b.damage;
            t.hitFlash = 0.11;
            hit = true;
            this.spawnHitSparks(b.x, b.y, "#fbbf24", 5);
            if (t.hp <= 0) {
              t.alive = false;
              this.hitstopTimer = 0.032;
              this.triggerShake(9, 0.25);
              playComboKillSound(this.combo + 2, true);
              this.spawnExplosion(tx, ty, "#fbbf24", 24);
              this.addScore(500);
              this.spawnFloatingText(tx, ty, "TURRET DOWN +500", "#fbbf24", 12);
            } else {
              playEnemyHitSound();
            }
            break;
          }
        }

        if (!hit && distSq(b.x, b.y, boss.x, boss.y) <= (boss.radius + b.radius) ** 2) {
          hit = true;
          this.damageBossCore(b.damage, b.x, b.y);
        }

        if (hit) {
          this.playerBullets.splice(i, 1);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    const profile = this.waveProfile;
    const bSpd = profile.bulletSpeedScale;
    const fScale = profile.fireRateScale;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.kind === "dart") {
        const swayVx = Math.sin(e.age * 3.6 + e.phaseOffset) * (132 + this.wave * 8);
        e.vx = swayVx;
        e.x += swayVx * dt;
        e.y += e.vy * dt;
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.y > 32 && e.y < this.height * 0.74) {
          e.fireCooldown = Math.max(0.78, 1.38 * fScale);
          const ang = Math.atan2(p.y - e.y, p.x - e.x);
          const burst = profile.dartBurstCount;
          for (let b = 0; b < burst; b++) {
            const spread = burst === 1 ? 0 : (b - (burst - 1) / 2) * 0.14;
            const spd = (295 + b * 24) * bSpd;
            this.spawnEnemyBullet(
              e.x,
              e.y + 12,
              Math.cos(ang + spread) * spd,
              Math.sin(ang + spread) * spd,
              5,
              "#f43f5e"
            );
          }
        }
      } else if (e.kind === "hex") {
        if (e.y < e.targetY) {
          e.y += e.vy * dt;
        } else {
          e.x += Math.sin(e.age * 1.9 + e.phaseOffset) * (88 + this.wave * 6) * dt;
          e.y += 22 * dt;
        }
        e.angle += e.rotSpeed * dt;
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.y > 42 && e.y < this.height * 0.76) {
          e.fireCooldown = Math.max(1.05, 1.78 * fScale);
          const count = profile.hexVolleyCount;
          const spd = 225 * bSpd;
          for (let k = 0; k < count; k++) {
            const ang = e.angle + (k / count) * Math.PI * 2;
            this.spawnEnemyBullet(e.x, e.y, Math.cos(ang) * spd, Math.sin(ang) * spd, 5, "#fb7185");
          }
        }
      } else if (e.kind === "sniper") {
        if (e.y < e.targetY) {
          e.y += e.vy * dt;
        } else {
          e.x += Math.sin(e.age * 1.3 + e.phaseOffset) * 54 * dt;
          e.y += 12 * dt;
        }
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.aimTimer <= 0 && e.y > 44) {
          // Crisp 0.72s laser lock-on telegraph
          e.aimTimer = 0.72;
          e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
        }
        if (e.aimTimer > 0) {
          if (e.aimTimer > 0.30) {
            e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
          }
          e.aimTimer -= dt;
          if (e.aimTimer <= 0) {
            // Fire 3-bolt high-velocity railgun lance
            for (let s = 0; s < 3; s++) {
              const spd = (490 + s * 62) * Math.min(1.38, bSpd);
              this.spawnEnemyBullet(
                e.x + Math.cos(e.aimAngle) * 16,
                e.y + Math.sin(e.aimAngle) * 16,
                Math.cos(e.aimAngle) * spd,
                Math.sin(e.aimAngle) * spd,
                5.5,
                "#f43f5e"
              );
            }
            e.fireCooldown = Math.max(1.35, 1.95 * fScale);
          }
        }
      } else if (e.kind === "asteroid" || e.kind === "shard") {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.angle += e.rotSpeed * dt;
        if (e.x < e.radius || e.x > this.width - e.radius) {
          e.vx *= -1;
          e.x = clamp(e.x, e.radius, this.width - e.radius);
        }
      } else if (e.kind === "cruiser") {
        if (e.y < e.targetY) {
          e.y += e.vy * dt;
        } else {
          e.x += e.vx * dt;
          if (e.x < 70 || e.x > this.width - 70) e.vx *= -1;
          e.y += 16 * dt;
        }
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.y > 46) {
          e.fireCooldown = Math.max(1.15, 1.55 * fScale);
          const baseAng = Math.atan2(p.y - e.y, p.x - e.x);
          const fanCount = profile.cruiserSpreadCount;
          const half = (fanCount - 1) / 2;
          const spd = 258 * bSpd;
          for (let f = 0; f < fanCount; f++) {
            const ang = baseAng + (f - half) * 0.15;
            this.spawnEnemyBullet(e.x, e.y + 18, Math.cos(ang) * spd, Math.sin(ang) * spd, 5.5, "#f43f5e");
          }
        }
      }

      e.x = clamp(e.x, 22, this.width - 22);

      // Despawn below viewport
      if (e.y > this.height + 70) {
        this.enemies.splice(i, 1);
        continue;
      }

      // Direct collision with ARIA
      const cr = e.radius + p.radius - 3;
      if (distSq(e.x, e.y, p.x, p.y) <= cr * cr) {
        this.damagePlayer();
        e.hp -= 5;
        if (e.hp <= 0) {
          this.destroyEnemy(i);
        }
      }
    }
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;

    boss.age += dt;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);

    // Entrance glide
    if (boss.y < boss.targetY) {
      boss.y += (boss.targetY - boss.y) * Math.min(1, dt * 3.2) + 45 * dt;
      return;
    }

    // Phase 2 transition at 50% HP — summon Viper Dart escorts & accelerate patterns
    if (boss.phase === 1 && boss.hp <= boss.maxHp * 0.5) {
      boss.phase = 2;
      this.triggerShake(10, 0.32);
      this.spawnShockwave(boss.x, boss.y, 190, "#f43f5e", 3.5, 0.45);
      this.spawnFloatingText(boss.x, boss.y - 54, "PHASE 2 · OVERDRIVE", "#f43f5e", 14);
      playBossWarningSound();
      this.spawnFormation("dart", 2);
    }

    // Horizontal patrol + subtle vertical bob
    const speedMul = boss.phase === 2 ? 1.44 : 1.08;
    boss.x += boss.vx * speedMul * dt;
    const margin = Math.min(130, this.width * 0.16);
    if (boss.x < margin) {
      boss.x = margin;
      boss.vx = Math.abs(boss.vx);
    } else if (boss.x > this.width - margin) {
      boss.x = this.width - margin;
      boss.vx = -Math.abs(boss.vx);
    }
    boss.y = boss.targetY + Math.sin(boss.age * 2.1) * 16;

    // Wing Turrets Firing
    for (const t of boss.turrets) {
      if (!t.alive) continue;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      t.fireCooldown -= dt;
      if (t.fireCooldown <= 0) {
        t.fireCooldown = boss.phase === 2 ? 1.05 : 1.45;
        const tx = boss.x + t.offsetX;
        const ty = boss.y + t.offsetY;
        const ang = Math.atan2(this.player.y - ty, this.player.x - tx);
        for (const d of [-0.15, 0.15]) {
          this.spawnEnemyBullet(tx, ty + 12, Math.cos(ang + d) * 285, Math.sin(ang + d) * 285, 5.5, "#fb7185");
        }
      }
    }

    // Core Attack Patterns
    boss.patternTimer -= dt;
    boss.spiralAngle += dt * (boss.phase === 2 ? 2.8 : 1.75);

    if (boss.patternTimer <= 0) {
      boss.patternIndex = (boss.patternIndex + 1) % 3;

      if (boss.patternIndex === 0) {
        // Radial Nova Ring with crisp dodge gaps
        const count = boss.phase === 2 ? 16 : 12;
        for (let k = 0; k < count; k++) {
          const ang = boss.spiralAngle + (k / count) * Math.PI * 2;
          this.spawnEnemyBullet(boss.x, boss.y + 16, Math.cos(ang) * 240, Math.sin(ang) * 240, 6, "#f43f5e");
        }
        boss.patternTimer = boss.phase === 2 ? 0.78 : 1.12;
      } else if (boss.patternIndex === 1) {
        // Aimed Fan Volley
        const base = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);
        const spreads = boss.phase === 2 ? [-0.45, -0.22, 0, 0.22, 0.45] : [-0.32, -0.16, 0, 0.16, 0.32];
        for (const s of spreads) {
          this.spawnEnemyBullet(
            boss.x,
            boss.y + 24,
            Math.cos(base + s) * 320,
            Math.sin(base + s) * 320,
            6,
            "#fbbf24"
          );
        }
        boss.patternTimer = boss.phase === 2 ? 0.72 : 1.05;
      } else {
        // Telegraphed Dual Lance Charge
        boss.laserCharge = 0.68;
        boss.laserAngle = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);
        boss.patternTimer = boss.phase === 2 ? 1.28 : 1.62;
      }
    }

    if (boss.laserCharge > 0) {
      if (boss.laserCharge > 0.3) {
        boss.laserAngle = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);
      }
      boss.laserCharge -= dt;
      if (boss.laserCharge <= 0) {
        for (let s = 0; s < 4; s++) {
          const spd = 430 + s * 55;
          this.spawnEnemyBullet(
            boss.x,
            boss.y + 22,
            Math.cos(boss.laserAngle) * spd,
            Math.sin(boss.laserAngle) * spd,
            6.5,
            "#f43f5e"
          );
        }
      }
    }
  }

  private damageBossCore(damage: number, hitX: number, hitY: number): void {
    const boss = this.boss;
    if (!boss) return;

    boss.hp -= damage;
    boss.hitFlash = 0.1;
    this.spawnHitSparks(hitX, hitY, "#fbbf24", 4);

    if (boss.hp <= 0) {
      const bx = boss.x;
      const by = boss.y;
      this.boss = null;
      this.bossesDefeated += 1;
      this.hitstopTimer = 0.055;
      this.triggerShake(16, 0.55);
      playBossExplosionSound();

      // Clear remaining enemy bullets safely on boss defeat
      this.enemyBullets = [];
      this.spawnExplosion(bx, by, "#fbbf24", 55);
      this.spawnExplosion(bx - 36, by + 12, "#c4b5fd", 28);
      this.spawnExplosion(bx + 36, by + 12, "#f43f5e", 28);
      this.spawnShockwave(bx, by, 260, "#fbbf24", 4, 0.6);
      this.spawnShockwave(bx, by, 180, "#c4b5fd", 2.5, 0.45);

      const bonus = 1500 * Math.max(1, Math.floor(this.wave / 3));
      this.incrementCombo();
      this.addScore(bonus);
      this.spawnFloatingText(bx, by - 20, `BOSS DEFEATED +${bonus}`, "#fbbf24", 16);

      // Generous victory rewards
      this.player.hull = Math.min(MAX_HULL, this.player.hull + 1);
      this.player.shieldActive = true;
      this.player.empCharges = Math.min(MAX_EMP, this.player.empCharges + 1);
      this.spawnPowerUp(bx - 28, by, "overdrive");
      this.spawnPowerUp(bx + 28, by, "homing");

      this.waveQueueTimer = 2.0;
      this.pushHud(true);
    } else {
      playEnemyHitSound();
    }
  }

  private destroyEnemy(index: number): void {
    const e = this.enemies[index];
    this.enemies.splice(index, 1);

    this.enemiesDefeated += 1;
    this.incrementCombo();
    const mult = this.getMultiplier();
    const pts = e.scoreValue * mult;
    this.addScore(pts);

    const isElite = e.kind === "cruiser" || e.kind === "hex";
    playComboKillSound(this.combo, isElite);
    if (isElite) {
      this.hitstopTimer = 0.025;
      this.triggerShake(6, 0.16);
    }

    const burstColor =
      e.kind === "cruiser"
        ? "#c4b5fd"
        : e.kind === "asteroid" || e.kind === "shard"
        ? "#94a3b8"
        : "#fbbf24";
    this.spawnExplosion(e.x, e.y, burstColor, isElite ? 22 : 13);
    this.spawnFloatingText(
      e.x,
      e.y - 8,
      mult > 1 ? `+${pts} ×${mult}` : `+${pts}`,
      mult >= 4 ? "#fbbf24" : "#f8fafc",
      mult >= 4 ? 13 : 11
    );

    // Splitter Asteroid spawns 2 agile shards
    if (e.kind === "asteroid") {
      for (const dir of [-1, 1]) {
        this.enemies.push({
          id: this.nextEnemyId++,
          kind: "shard",
          x: e.x + dir * 12,
          y: e.y,
          vx: dir * (110 + Math.random() * 55),
          vy: 155 + Math.random() * 50,
          hp: 2,
          maxHp: 2,
          radius: 12,
          age: 0,
          fireCooldown: 99,
          angle: Math.random() * 6,
          rotSpeed: dir * 3.2,
          hitFlash: 0,
          scoreValue: 80,
          aimTimer: 0,
          aimAngle: 0,
          targetY: this.height + 60,
          phaseOffset: 0,
          guaranteedDrop: false,
        });
      }
    }

    // Power-up drop chance
    if (e.guaranteedDrop || Math.random() < (isElite ? 0.36 : 0.11)) {
      const pool: PowerUpKind[] = ["spread", "homing", "overdrive", "shield", "emp", "repair"];
      // Slightly weight repair/shield if player is damaged
      let kind: PowerUpKind;
      if (this.player.hull < MAX_HULL && Math.random() < 0.3) {
        kind = "repair";
      } else if (!this.player.shieldActive && Math.random() < 0.28) {
        kind = "shield";
      } else {
        kind = pool[Math.floor(Math.random() * pool.length)];
      }
      this.spawnPowerUp(e.x, e.y, kind);
    }
  }

  private updateEnemyBullets(dt: number): void {
    const p = this.player;
    const hitR = p.radius - 2; // Generous arcade hitbox (fair bullet-hell dodging)
    const grazeR = p.grazeRadius;

    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (
        b.life <= 0 ||
        b.y < -40 ||
        b.y > this.height + 40 ||
        b.x < -40 ||
        b.x > this.width + 40
      ) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      const d2 = distSq(b.x, b.y, p.x, p.y);
      const colDist = hitR + b.radius;

      if (d2 <= colDist * colDist) {
        if (p.invulnTimer <= 0) {
          this.enemyBullets.splice(i, 1);
          this.damagePlayer();
          continue;
        }
      } else if (!b.grazed && d2 <= (grazeR + b.radius) ** 2) {
        // Near-Miss Graze Reward!
        b.grazed = true;
        this.grazes += 1;
        this.comboTimer = Math.min(COMBO_WINDOW, this.comboTimer + 0.65);
        this.player.dashCooldown = Math.max(0, this.player.dashCooldown - 0.16);
        const bonus = 50 * this.getMultiplier();
        this.addScore(bonus);
        playGrazeTickSound(this.combo);
        this.spawnHitSparks((b.x + p.x) * 0.5, (b.y + p.y) * 0.5, "#e0f2fe", 5);
        this.spawnFloatingText(p.x + (Math.random() - 0.5) * 26, p.y - 26, `GRAZE +${bonus}`, "#e0f2fe", 10);
      }
    }
  }

  private damagePlayer(): void {
    const p = this.player;
    if (p.invulnTimer > 0) return;

    p.hurtTimer = 0.48;

    if (p.shieldActive) {
      p.shieldActive = false;
      p.invulnTimer = 1.15;
      playHullDamageSound(true);
      this.triggerShake(8, 0.22);
      this.spawnShockwave(p.x, p.y, 95, "#38bdf8", 3, 0.3);
      this.spawnFloatingText(p.x, p.y - 32, "SHIELD ABSORBED", "#38bdf8", 12);
      this.pushHud(true);
      return;
    }

    p.hull -= 1;
    p.invulnTimer = 1.4;
    this.combo = 0;
    this.comboTimer = 0;
    this.damageFlash = 0.75;
    this.hitstopTimer = 0.04;
    this.triggerShake(13, 0.34);
    playHullDamageSound(false);
    this.spawnExplosion(p.x, p.y, "#f43f5e", 20);

    if (p.hull <= 0) {
      this.endRun();
    } else {
      this.pushHud(true);
    }
  }

  private endRun(): void {
    this.state = "GAME_OVER";
    playGameOverSound();
    this.spawnExplosion(this.player.x, this.player.y, "#fbbf24", 46);
    this.spawnShockwave(this.player.x, this.player.y, 190, "#f43f5e", 3.5, 0.5);

    const { records, isNewRecord } = saveArcadeRun({
      score: this.score,
      wave: this.wave,
      maxCombo: this.maxCombo,
    });
    this.highScore = records.bestScore;
    this.isNewRecord = isNewRecord;

    this.onRunEnd?.({
      score: this.score,
      wave: this.wave,
      maxCombo: this.maxCombo,
      isNewRecord,
    });

    this.pushHud(true);
  }

  private spawnPowerUp(x: number, y: number, kind: PowerUpKind): void {
    this.powerUps.push({
      kind,
      x: clamp(x, 40, this.width - 40),
      y,
      vy: 82,
      age: 0,
      radius: 15,
    });
  }

  private updatePowerUps(dt: number): void {
    const p = this.player;
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const pu = this.powerUps[i];
      pu.age += dt;
      pu.y += pu.vy * dt;

      // Gentle magnetic pull when player is close
      const dx = p.x - pu.x;
      const dy = p.y - pu.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 135 && dist > 1) {
        const pull = 360 * dt;
        pu.x += (dx / dist) * pull;
        pu.y += (dy / dist) * pull;
      }

      if (dist <= pu.radius + p.radius + 8) {
        this.applyPowerUp(pu);
        this.powerUps.splice(i, 1);
        continue;
      }

      if (pu.y > this.height + 40) {
        this.powerUps.splice(i, 1);
      }
    }
  }

  private applyPowerUp(pu: PowerUp): void {
    const p = this.player;
    const meta = POWERUP_META[pu.kind];
    playPowerupSound();
    this.spawnShockwave(p.x, p.y, 68, meta.color, 2, 0.26);

    if (pu.kind === "spread" || pu.kind === "homing" || pu.kind === "overdrive") {
      p.weaponMode = pu.kind;
      p.weaponTimer = WEAPON_BUFF_DURATION;
      this.spawnFloatingText(p.x, p.y - 30, meta.label.toUpperCase(), meta.color, 13);
    } else if (pu.kind === "shield") {
      if (p.shieldActive) {
        this.addScore(350);
        this.spawnFloatingText(p.x, p.y - 30, "SHIELD +350", meta.color, 12);
      } else {
        p.shieldActive = true;
        this.spawnFloatingText(p.x, p.y - 30, "AEGIS SHIELD", meta.color, 13);
      }
    } else if (pu.kind === "emp") {
      if (p.empCharges < MAX_EMP) {
        p.empCharges += 1;
        this.spawnFloatingText(p.x, p.y - 30, "+1 EMP NOVA", meta.color, 13);
      } else {
        this.addScore(400);
        this.spawnFloatingText(p.x, p.y - 30, "EMP FULL +400", meta.color, 12);
      }
    } else if (pu.kind === "repair") {
      if (p.hull < MAX_HULL) {
        p.hull += 1;
        this.spawnFloatingText(p.x, p.y - 30, "HULL REPAIRED", meta.color, 13);
      } else {
        this.addScore(400);
        this.spawnFloatingText(p.x, p.y - 30, "HULL FULL +400", meta.color, 12);
      }
    }

    this.pushHud(true);
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vx *= Math.pow(pt.drag, dt * 60);
      pt.vy *= Math.pow(pt.drag, dt * 60);
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - progress, 3));
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const ai = this.afterimages[i];
      ai.life -= dt;
      if (ai.life <= 0) this.afterimages.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private spawnEnemyBullet(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    color: string
  ): void {
    this.enemyBullets.push({
      x,
      y,
      vx,
      vy,
      radius,
      color,
      grazed: false,
      life: 6,
    });
  }

  private spawnHitSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 165;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 1.8 + Math.random() * 2,
        color,
        life: 0.16 + Math.random() * 0.12,
        maxLife: 0.28,
        drag: 0.9,
      });
    }
  }

  private spawnExplosion(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 260;
      const life = 0.24 + Math.random() * 0.34;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 3.8,
        color: i % 3 === 0 ? "#ffffff" : color,
        life,
        maxLife: life,
        drag: 0.92,
        glow: i % 2 === 0,
      });
    }
    this.spawnShockwave(x, y, count > 24 ? 84 : 44, color, 2, 0.25);
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    lineWidth: number,
    duration: number
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 4,
      maxRadius,
      color,
      lineWidth,
      life: duration,
      maxLife: duration,
    });
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    size: number
  ): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -38,
      text,
      color,
      size,
      life: 0.72,
      maxLife: 0.72,
    });
  }

  private incrementCombo(): void {
    this.combo += 1;
    this.comboTimer = COMBO_WINDOW;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }
  }

  private getMultiplier(): number {
    return Math.min(8, 1 + Math.floor(this.combo / 4));
  }

  private addScore(points: number): void {
    this.score += Math.round(points);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewRecord = true;
    }
  }

  private triggerShake(mag: number, duration: number): void {
    if (this.reducedMotion) return;
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private pushHud(force: boolean): void {
    if (!force && !this.running) return;
    this.onHudUpdate({
      state: this.state,
      score: this.score,
      highScore: this.highScore,
      isNewRecord: this.isNewRecord,
      wave: this.wave,
      waveBanner: this.waveBanner,
      combo: this.combo,
      multiplier: this.getMultiplier(),
      comboRatio: this.combo > 0 ? clamp(this.comboTimer / COMBO_WINDOW, 0, 1) : 0,
      hull: this.player.hull,
      maxHull: MAX_HULL,
      shieldActive: this.player.shieldActive,
      weaponMode: this.player.weaponMode,
      weaponRatio:
        this.player.weaponMode !== "twin"
          ? clamp(this.player.weaponTimer / WEAPON_BUFF_DURATION, 0, 1)
          : 0,
      dashReady: this.player.dashCooldown <= 0,
      dashRatio: clamp(1 - this.player.dashCooldown / DASH_COOLDOWN, 0, 1),
      empCharges: this.player.empCharges,
      maxEmpCharges: MAX_EMP,
      boss: this.boss
        ? {
            name: this.boss.name,
            hp: Math.max(0, Math.ceil(this.boss.hp)),
            maxHp: this.boss.maxHp,
            phase: this.boss.phase,
          }
        : null,
      stats: {
        enemiesDefeated: this.enemiesDefeated,
        maxCombo: this.maxCombo,
        grazes: this.grazes,
        bossesDefeated: this.bossesDefeated,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // High-Craft 2D Canvas Renderer
  // ---------------------------------------------------------------------------

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();

    // Directional micro screen-shake
    if (this.shakeTimer > 0 && !this.reducedMotion) {
      const mag = this.shakeMag * (this.shakeTimer / 0.35);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // 1. Deep Obsidian Space Void (60% calm canvas)
    ctx.fillStyle = "#030712";
    ctx.fillRect(0, 0, w, h);

    // Subtle Nebula Depth Clouds (pre-rendered offscreen sprites, zero per-frame gradient allocs)
    for (const n of this.nebulae) {
      if (n.sprite) {
        ctx.drawImage(n.sprite, n.x - n.r, n.y - n.r);
      }
    }

    // Subtle Observatory Coordinate Grid
    ctx.strokeStyle = "rgba(139, 92, 246, 0.035)";
    ctx.lineWidth = 1;
    const gridGap = 64;
    const gridOffset = (this.clock * 28) % gridGap;
    ctx.beginPath();
    for (let gx = 0; gx < w; gx += gridGap) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    for (let gy = gridOffset; gy < h; gy += gridGap) {
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    ctx.stroke();

    // 2. Parallax Starfield
    for (const s of this.stars) {
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, s.y, s.size, s.size * (this.state === "PLAYING" ? 1.5 : 1));
    }
    ctx.globalAlpha = 1;

    // 3. Shockwaves
    for (const sw of this.shockwaves) {
      const alpha = clamp(sw.life / sw.maxLife, 0, 1);
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Faceted Power-Up Capsules with Custom Vector Icons
    for (const pu of this.powerUps) {
      drawPowerUpCapsule(ctx, pu, this.clock);
    }

    // 5. Player Bullets (Layered halo + white core, zero shadowBlur stall)
    for (const b of this.playerBullets) {
      ctx.save();
      if (b.homing) {
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang + Math.PI / 2);
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(7, 8);
        ctx.lineTo(0, 4.5);
        ctx.lineTo(-7, 8);
        ctx.closePath();
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(4.5, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-4.5, 6);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.roundRect(b.x - 4.4, b.y - 11, 8.8, 22, 4);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.roundRect(b.x - 2.3, b.y - 9, 4.6, 18, 2.3);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(b.x - 1, b.y - 7, 2, 10);
      }
      ctx.restore();
    }

    // 6. Upgraded Multi-Layered Enemy Characters & Sniper Telegraphs
    for (const e of this.enemies) {
      drawEnemyCharacter(ctx, e, this.clock);
    }

    // 7. Distinct Multi-Part Boss Character
    if (this.boss) {
      drawBossCharacter(ctx, this.boss, this.clock);
    }

    // 8. Enemy Bullets (Crisp high-contrast core + layered rose halo)
    for (const b of this.enemyBullets) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff1f2";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 9. ARIA Phase Dash Afterimages
    for (const ai of this.afterimages) {
      const alpha = (ai.life / ai.maxLife) * 0.42;
      ctx.save();
      ctx.globalAlpha = alpha;
      drawAriaMascot(ctx, {
        x: ai.x,
        y: ai.y,
        vx: this.player.vx,
        vy: this.player.vy,
        tilt: ai.tilt,
        clock: this.clock,
        weaponMode: this.player.weaponMode,
        muzzleFlash: 0,
        dashTimer: 0.2,
        hurtTimer: 0,
        shieldActive: false,
        isTitle: false,
        isGhost: true,
      });
      ctx.restore();
    }

    // 10. Playable ARIA Cadet Mascot (if alive or hovering on title)
    if (this.state !== "GAME_OVER") {
      const blinking =
        this.player.invulnTimer > 0 &&
        this.player.dashTimer <= 0 &&
        Math.floor(this.clock * 18) % 2 === 0;
      ctx.save();
      if (blinking) ctx.globalAlpha = 0.45;
      drawAriaMascot(ctx, {
        x: this.player.x,
        y: this.player.y,
        vx: this.player.vx,
        vy: this.player.vy,
        tilt: this.player.tilt,
        clock: this.clock,
        weaponMode: this.player.weaponMode,
        muzzleFlash: this.player.muzzleFlash,
        dashTimer: this.player.dashTimer,
        hurtTimer: this.player.hurtTimer,
        shieldActive: this.player.shieldActive,
        isTitle: this.state === "TITLE",
        isGhost: false,
      });
      ctx.restore();

      // Hexagonal Aegis Shield Barrier & Phase Dash Readiness Ring
      if (this.state === "PLAYING") {
        if (this.player.shieldActive) {
          const shieldR = 33 + Math.sin(this.clock * 5) * 1.4;
          ctx.save();
          ctx.translate(this.player.x, this.player.y);
          ctx.rotate(this.clock * 0.45);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.58)";
          ctx.fillStyle = "rgba(56, 189, 248, 0.06)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const sx = Math.cos(a) * shieldR;
            const sy = Math.sin(a) * shieldR;
            if (k === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        if (this.player.dashCooldown > 0) {
          const ratio = clamp(1 - this.player.dashCooldown / DASH_COOLDOWN, 0, 1);
          ctx.save();
          ctx.strokeStyle = "rgba(196, 181, 253, 0.55)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(
            this.player.x,
            this.player.y,
            38,
            -Math.PI / 2,
            -Math.PI / 2 + ratio * Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 11. Particles (Fast crisp glows without shadowBlur)
    for (const pt of this.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.save();
      ctx.fillStyle = pt.color;
      if (pt.glow) {
        ctx.globalAlpha = alpha * 0.3;
        ctx.fillRect(pt.x - pt.size, pt.y - pt.size, pt.size * 2, pt.size * 2);
      }
      ctx.globalAlpha = alpha;
      ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      ctx.restore();
    }

    // 12. Floating Score / Graze Popups
    for (const ft of this.floatingTexts) {
      const alpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${ft.size}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // 13. Subtle Pointer Aiming Crosshair (in pointer mode during play)
    if (this.state === "PLAYING" && this.pointerMode === "pointer" && this.pointerActive) {
      ctx.save();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.34)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(this.pointerX, this.pointerY, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 14. Hull Damage Edge Vignette Flash
    if (this.damageFlash > 0) {
      const grad = ctx.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * 0.28,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.72
      );
      grad.addColorStop(0, "rgba(244, 63, 94, 0)");
      grad.addColorStop(1, `rgba(244, 63, 94, ${this.damageFlash * 0.36})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }
}

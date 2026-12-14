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
  private bossActiveWave = false;

  // Combo & Stats
  private combo = 0;
  private comboTimer = 0;
  private enemiesDefeated = 0;
  private maxCombo = 0;
  private grazes = 0;
  private bossesDefeated = 0;

  // Player State
  private player = {
    x: 640,
    y: 520,
    vx: 0,
    vy: 0,
    tilt: 0,
    radius: 13,
    grazeRadius: 42,
    hull: MAX_HULL,
    shieldActive: true,
    invulnTimer: 0,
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
    this.player.invulnTimer = 1.2;
    this.player.dashTimer = 0;
    this.player.dashCooldown = 0;
    this.player.fireCooldown = 0;
    this.player.missileCooldown = 0;
    this.player.weaponMode = "twin";
    this.player.weaponTimer = 0;
    this.player.empCharges = 1;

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

    this.nebulae = [
      { x: this.width * 0.22, y: this.height * 0.28, r: 280, color: "rgba(99, 102, 241, 0.085)", speed: 12 },
      { x: this.width * 0.78, y: this.height * 0.55, r: 320, color: "rgba(139, 92, 246, 0.075)", speed: 9 },
      { x: this.width * 0.5, y: this.height * 0.12, r: 240, color: "rgba(245, 158, 11, 0.045)", speed: 15 },
    ];
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    this.waveSpawnElapsed = 0;
    this.waveQueueTimer = 0.85;
    this.bossActiveWave = waveNum % 3 === 0;

    if (this.bossActiveWave) {
      const bossIndex = Math.floor((waveNum / 3 - 1) % 3);
      const archetypes: BossArchetype[] = ["dreadnought", "pulsar", "singularity"];
      const arch = archetypes[bossIndex];
      this.waveBanner = `Boss Incoming · ${BOSS_NAMES[arch]}`;
      this.waveBannerTimer = 2.6;
      this.waveEnemiesRemainingToSpawn = 0;
      playBossWarningSound();
      this.spawnBoss(arch, waveNum);
    } else {
      this.waveBanner = `Wave ${waveNum}`;
      this.waveBannerTimer = 1.9;
      this.waveEnemiesRemainingToSpawn = 8 + waveNum * 3;
    }

    this.pushHud(true);
  }

  private spawnBoss(archetype: BossArchetype, waveNum: number): void {
    const scale = 1 + (waveNum - 3) * 0.2;
    const maxHp = Math.round(95 * scale);
    const turretHp = Math.round(28 * scale);

    this.boss = {
      archetype,
      name: BOSS_NAMES[archetype],
      x: this.width * 0.5,
      y: -90,
      targetY: Math.max(132, Math.min(180, this.height * 0.22)),
      vx: 115 + waveNum * 8,
      hp: maxHp,
      maxHp,
      radius: 44,
      age: 0,
      phase: 1,
      hitFlash: 0,
      patternTimer: 1.5,
      patternIndex: 0,
      spiralAngle: 0,
      laserCharge: 0,
      laserAngle: Math.PI / 2,
      turrets: [
        { offsetX: -66, offsetY: 12, hp: turretHp, maxHp: turretHp, alive: true, hitFlash: 0, fireCooldown: 1.6 },
        { offsetX: 66, offsetY: 12, hp: turretHp, maxHp: turretHp, alive: true, hitFlash: 0, fireCooldown: 1.9 },
      ],
    };
  }

  private spawnFormation(): void {
    const w = this.width;
    const roll = Math.random();
    const diff = 1 + (this.wave - 1) * 0.14;

    if (roll < 0.34) {
      // V-Formation of Dart Interceptors
      const count = Math.min(4, Math.max(2, this.waveEnemiesRemainingToSpawn));
      const centerX = clamp(120 + Math.random() * (w - 240), 100, w - 100);
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 56;
        this.enemies.push({
          id: this.nextEnemyId++,
          kind: "dart",
          x: clamp(centerX + spread, 48, w - 48),
          y: -36 - Math.abs(spread) * 0.55,
          vx: (i % 2 === 0 ? 1 : -1) * 35,
          vy: (130 + this.wave * 9) * (0.95 + Math.random() * 0.15),
          hp: Math.round(2 * diff),
          maxHp: Math.round(2 * diff),
          radius: 16,
          age: 0,
          fireCooldown: 0.75 + Math.random() * 0.85,
          angle: Math.PI / 2,
          rotSpeed: 0,
          hitFlash: 0,
          scoreValue: 120,
          aimTimer: 0,
          aimAngle: Math.PI / 2,
          targetY: 160,
          phaseOffset: i * 1.1,
          guaranteedDrop: false,
        });
      }
      this.waveEnemiesRemainingToSpawn -= count;
    } else if (roll < 0.56) {
      // Hex Turret Drone
      const count = Math.min(2, this.waveEnemiesRemainingToSpawn);
      for (let i = 0; i < count; i++) {
        const px = count === 2 ? w * (i === 0 ? 0.3 : 0.7) + (Math.random() * 80 - 40) : 110 + Math.random() * (w - 220);
        this.enemies.push({
          id: this.nextEnemyId++,
          kind: "hex",
          x: clamp(px, 64, w - 64),
          y: -40,
          vx: (Math.random() - 0.5) * 45,
          vy: 120,
          hp: Math.round(5 * diff),
          maxHp: Math.round(5 * diff),
          radius: 20,
          age: 0,
          fireCooldown: 1.2 + i * 0.4,
          angle: 0,
          rotSpeed: 1.4,
          hitFlash: 0,
          scoreValue: 220,
          aimTimer: 0,
          aimAngle: 0,
          targetY: 115 + Math.random() * Math.min(180, this.height * 0.25),
          phaseOffset: Math.random() * Math.PI * 2,
          guaranteedDrop: false,
        });
      }
      this.waveEnemiesRemainingToSpawn -= count;
    } else if (roll < 0.74 && this.wave >= 2) {
      // Sniper Cruiser with Telegraphed Laser Lance
      const x = 90 + Math.random() * (w - 180);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: "sniper",
        x,
        y: -44,
        vx: 0,
        vy: 135,
        hp: Math.round(4 * diff),
        maxHp: Math.round(4 * diff),
        radius: 18,
        age: 0,
        fireCooldown: 1.5,
        angle: Math.PI / 2,
        rotSpeed: 0,
        hitFlash: 0,
        scoreValue: 260,
        aimTimer: 0,
        aimAngle: Math.PI / 2,
        targetY: 105 + Math.random() * 90,
        phaseOffset: Math.random() * 6,
        guaranteedDrop: false,
      });
      this.waveEnemiesRemainingToSpawn -= 1;
    } else if (roll < 0.9) {
      // Splitter Crystalline Asteroid
      const x = 80 + Math.random() * (w - 160);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: "asteroid",
        x,
        y: -48,
        vx: (Math.random() - 0.5) * 70,
        vy: 85 + Math.random() * 45,
        hp: Math.round(5 * diff),
        maxHp: Math.round(5 * diff),
        radius: 24,
        age: 0,
        fireCooldown: 99,
        angle: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() > 0.5 ? 1 : -1) * (0.9 + Math.random() * 1.1),
        hitFlash: 0,
        scoreValue: 180,
        aimTimer: 0,
        aimAngle: 0,
        targetY: this.height + 80,
        phaseOffset: 0,
        guaranteedDrop: false,
      });
      this.waveEnemiesRemainingToSpawn -= 1;
    } else {
      // Heavy Shielded Cruiser (Guaranteed Power-Up Carrier)
      const x = 130 + Math.random() * (w - 260);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: "cruiser",
        x,
        y: -52,
        vx: (Math.random() > 0.5 ? 1 : -1) * 52,
        vy: 105,
        hp: Math.round(10 * diff),
        maxHp: Math.round(10 * diff),
        radius: 26,
        age: 0,
        fireCooldown: 1.35,
        angle: Math.PI / 2,
        rotSpeed: 0,
        hitFlash: 0,
        scoreValue: 420,
        aimTimer: 0,
        aimAngle: Math.PI / 2,
        targetY: 120 + Math.random() * 95,
        phaseOffset: Math.random() * Math.PI * 2,
        guaranteedDrop: true,
      });
      this.waveEnemiesRemainingToSpawn -= 1;
    }
  }

  // ---------------------------------------------------------------------------
  // Main Simulation Step
  // ---------------------------------------------------------------------------

  private update(dt: number, now: number): void {
    this.clock += dt;

    // Always animate parallax stars & nebulae (even on Title screen)
    const starSpeedMul = this.state === "PLAYING" ? 1 : 0.42;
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

    // Idle hover animation on TITLE screen
    if (this.state === "TITLE") {
      this.player.x = this.width * 0.5 + Math.sin(this.clock * 1.1) * 34;
      this.player.y = this.height * 0.74 + Math.cos(this.clock * 1.7) * 10;
      this.player.tilt = Math.cos(this.clock * 1.1) * 0.2;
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

    p.x = clamp(p.x, 26, this.width - 26);
    p.y = clamp(p.y, 70, this.height - 34);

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
    for (const side of [-7, 7]) {
      this.particles.push({
        x: p.x + side + (Math.random() - 0.5) * 2.5,
        y: p.y + 18,
        vx: (Math.random() - 0.5) * 24 - p.vx * 0.08,
        vy: 140 + Math.random() * 90,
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

    if (this.waveEnemiesRemainingToSpawn > 0) {
      this.waveQueueTimer -= dt;
      if (this.waveQueueTimer <= 0) {
        this.spawnFormation();
        const baseInterval = Math.max(0.75, 1.85 - this.wave * 0.1);
        this.waveQueueTimer = baseInterval;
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

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.kind === "dart") {
        e.x += Math.sin(e.age * 3.2 + e.phaseOffset) * 115 * dt;
        e.y += e.vy * dt;
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.y > 40 && e.y < this.height * 0.68) {
          e.fireCooldown = Math.max(1.15, 1.9 - this.wave * 0.06);
          const ang = Math.atan2(p.y - e.y, p.x - e.x);
          this.spawnEnemyBullet(e.x, e.y + 12, Math.cos(ang) * 280, Math.sin(ang) * 280, 5, "#f43f5e");
        }
      } else if (e.kind === "hex") {
        if (e.y < e.targetY) {
          e.y += e.vy * dt;
        } else {
          e.x += Math.sin(e.age * 1.6 + e.phaseOffset) * 75 * dt;
          e.y += 18 * dt;
        }
        e.angle += e.rotSpeed * dt;
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.y > 50 && e.y < this.height * 0.72) {
          e.fireCooldown = Math.max(1.55, 2.35 - this.wave * 0.06);
          const count = 6;
          for (let k = 0; k < count; k++) {
            const ang = e.angle + (k / count) * Math.PI * 2;
            this.spawnEnemyBullet(e.x, e.y, Math.cos(ang) * 215, Math.sin(ang) * 215, 5, "#fb7185");
          }
        }
      } else if (e.kind === "sniper") {
        if (e.y < e.targetY) {
          e.y += e.vy * dt;
        } else {
          e.x += Math.sin(e.age * 1.1 + e.phaseOffset) * 42 * dt;
          e.y += 10 * dt;
        }
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.aimTimer <= 0 && e.y > 55) {
          // Begin clear 0.85s laser lock-on telegraph
          e.aimTimer = 0.85;
          e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
        }
        if (e.aimTimer > 0) {
          // Track softly for the first 0.5s, then lock angle for fair dodging
          if (e.aimTimer > 0.35) {
            e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
          }
          e.aimTimer -= dt;
          if (e.aimTimer <= 0) {
            // Fire 3-bolt high-velocity lance
            for (let s = 0; s < 3; s++) {
              const spd = 470 + s * 55;
              this.spawnEnemyBullet(
                e.x + Math.cos(e.aimAngle) * 14,
                e.y + Math.sin(e.aimAngle) * 14,
                Math.cos(e.aimAngle) * spd,
                Math.sin(e.aimAngle) * spd,
                5.5,
                "#f43f5e"
              );
            }
            e.fireCooldown = 2.45;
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
          e.y += 14 * dt;
        }
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && e.y > 55) {
          e.fireCooldown = 1.85;
          const baseAng = Math.atan2(p.y - e.y, p.x - e.x);
          for (const spread of [-0.32, -0.16, 0, 0.16, 0.32]) {
            const ang = baseAng + spread;
            this.spawnEnemyBullet(e.x, e.y + 18, Math.cos(ang) * 245, Math.sin(ang) * 245, 5.5, "#f43f5e");
          }
        }
      }

      e.x = clamp(e.x, 22, this.width - 22);

      // Despawn below viewport
      if (e.y > this.height + 70) {
        this.enemies.splice(i, 1);
        continue;
      }

      // Direct collision with player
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

    // Phase 2 transition at 50% HP
    if (boss.phase === 1 && boss.hp <= boss.maxHp * 0.5) {
      boss.phase = 2;
      this.triggerShake(10, 0.32);
      this.spawnShockwave(boss.x, boss.y, 180, "#f43f5e", 3.5, 0.45);
      this.spawnFloatingText(boss.x, boss.y - 54, "PHASE 2 · OVERDRIVE", "#f43f5e", 14);
      playBossWarningSound();
    }

    // Horizontal patrol + subtle vertical bob
    const speedMul = boss.phase === 2 ? 1.38 : 1;
    boss.x += boss.vx * speedMul * dt;
    const margin = Math.min(130, this.width * 0.16);
    if (boss.x < margin) {
      boss.x = margin;
      boss.vx = Math.abs(boss.vx);
    } else if (boss.x > this.width - margin) {
      boss.x = this.width - margin;
      boss.vx = -Math.abs(boss.vx);
    }
    boss.y = boss.targetY + Math.sin(boss.age * 1.9) * 14;

    // Wing Turrets Firing
    for (const t of boss.turrets) {
      if (!t.alive) continue;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      t.fireCooldown -= dt;
      if (t.fireCooldown <= 0) {
        t.fireCooldown = boss.phase === 2 ? 1.35 : 1.85;
        const tx = boss.x + t.offsetX;
        const ty = boss.y + t.offsetY;
        const ang = Math.atan2(this.player.y - ty, this.player.x - tx);
        for (const d of [-0.14, 0.14]) {
          this.spawnEnemyBullet(tx, ty + 10, Math.cos(ang + d) * 255, Math.sin(ang + d) * 255, 5.5, "#fb7185");
        }
      }
    }

    // Core Attack Patterns
    boss.patternTimer -= dt;
    boss.spiralAngle += dt * (boss.phase === 2 ? 2.4 : 1.5);

    if (boss.patternTimer <= 0) {
      boss.patternIndex = (boss.patternIndex + 1) % 3;

      if (boss.patternIndex === 0) {
        // Radial Nova Ring with wide dodge gaps
        const count = boss.phase === 2 ? 14 : 10;
        for (let k = 0; k < count; k++) {
          const ang = boss.spiralAngle + (k / count) * Math.PI * 2;
          this.spawnEnemyBullet(boss.x, boss.y + 16, Math.cos(ang) * 215, Math.sin(ang) * 215, 6, "#f43f5e");
        }
        boss.patternTimer = boss.phase === 2 ? 0.95 : 1.35;
      } else if (boss.patternIndex === 1) {
        // Aimed Fan Volley
        const base = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);
        const spreads = boss.phase === 2 ? [-0.42, -0.21, 0, 0.21, 0.42] : [-0.3, 0, 0.3];
        for (const s of spreads) {
          this.spawnEnemyBullet(
            boss.x,
            boss.y + 24,
            Math.cos(base + s) * 295,
            Math.sin(base + s) * 295,
            6,
            "#fbbf24"
          );
        }
        boss.patternTimer = boss.phase === 2 ? 0.85 : 1.25;
      } else {
        // Telegraphed Dual Lance Charge
        boss.laserCharge = 0.78;
        boss.laserAngle = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);
        boss.patternTimer = boss.phase === 2 ? 1.55 : 1.95;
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

    if (p.shieldActive) {
      p.shieldActive = false;
      p.invulnTimer = 1.25;
      playHullDamageSound(true);
      this.triggerShake(8, 0.22);
      this.spawnShockwave(p.x, p.y, 95, "#38bdf8", 3, 0.3);
      this.spawnFloatingText(p.x, p.y - 28, "SHIELD ABSORBED", "#38bdf8", 12);
      this.pushHud(true);
      return;
    }

    p.hull -= 1;
    p.invulnTimer = 1.5;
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

    // Subtle Nebula Depth Clouds
    for (const n of this.nebulae) {
      const grad = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
      grad.addColorStop(0, n.color);
      grad.addColorStop(1, "rgba(3, 7, 18, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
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

    // 4. Power-Ups
    for (const pu of this.powerUps) {
      this.drawPowerUp(ctx, pu);
    }

    // 5. Player Bullets
    for (const b of this.playerBullets) {
      ctx.save();
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      if (b.homing) {
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(4.5, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-4.5, 6);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.roundRect(b.x - 2.2, b.y - 9, 4.4, 18, 2.2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(b.x - 1, b.y - 7, 2, 10);
      }
      ctx.restore();
    }

    // 6. Enemies & Sniper Telegraphs
    for (const e of this.enemies) {
      this.drawEnemy(ctx, e);
    }

    // 7. Boss
    if (this.boss) {
      this.drawBoss(ctx, this.boss);
    }

    // 8. Enemy Bullets (Crisp high-contrast core + rose halo)
    for (const b of this.enemyBullets) {
      ctx.save();
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff1f2";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 9. Phase Dash Afterimages
    for (const ai of this.afterimages) {
      const alpha = (ai.life / ai.maxLife) * 0.42;
      ctx.save();
      ctx.globalAlpha = alpha;
      this.drawStarfighter(ctx, ai.x, ai.y, ai.tilt, true);
      ctx.restore();
    }

    // 10. ARIA Starfighter (if alive or on title)
    if (this.state !== "GAME_OVER") {
      const blinking =
        this.player.invulnTimer > 0 &&
        this.player.dashTimer <= 0 &&
        Math.floor(this.clock * 18) % 2 === 0;
      ctx.save();
      if (blinking) ctx.globalAlpha = 0.42;
      this.drawStarfighter(ctx, this.player.x, this.player.y, this.player.tilt, false);
      ctx.restore();

      // Subtle Ship Cooldown & Shield Ring
      if (this.state === "PLAYING") {
        if (this.player.shieldActive) {
          ctx.save();
          ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(
            this.player.x,
            this.player.y,
            25 + Math.sin(this.clock * 5) * 1.2,
            0,
            Math.PI * 2
          );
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
            30,
            -Math.PI / 2,
            -Math.PI / 2 + ratio * Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 11. Particles
    for (const pt of this.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      if (pt.glow) {
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = 8;
      }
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
      ctx.strokeStyle = "rgba(251, 191, 36, 0.32)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(this.pointerX, this.pointerY, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 14. Hull Damage Edge Vignette Flash
    if (this.damageFlash > 0) {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
      grad.addColorStop(0, "rgba(244, 63, 94, 0)");
      grad.addColorStop(1, `rgba(244, 63, 94, ${this.damageFlash * 0.36})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  private drawStarfighter(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tilt: number,
    isGhost: boolean
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt * 0.42);
    const wingSquash = 1 - Math.abs(tilt) * 0.25;
    ctx.scale(wingSquash, 1);

    // Muzzle flash
    if (!isGhost && this.player.muzzleFlash > 0) {
      ctx.fillStyle = "rgba(254, 240, 138, 0.85)";
      ctx.beginPath();
      ctx.arc(-10, -18, 5, 0, Math.PI * 2);
      ctx.arc(10, -18, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Outer swept wings (Obsidian + Starlight Gold trim)
    ctx.fillStyle = isGhost ? "#8b5cf6" : "#0f172a";
    ctx.strokeStyle = isGhost ? "#c4b5fd" : "#fbbf24";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(7, -5);
    ctx.lineTo(22, 11);
    ctx.lineTo(16, 17);
    ctx.lineTo(6, 12);
    ctx.lineTo(0, 18);
    ctx.lineTo(-6, 12);
    ctx.lineTo(-16, 17);
    ctx.lineTo(-22, 11);
    ctx.lineTo(-7, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!isGhost) {
      // Gold accent wing stripes
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.moveTo(-17, 10);
      ctx.lineTo(-9, 3);
      ctx.lineTo(-8, 10);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(17, 10);
      ctx.lineTo(9, 3);
      ctx.lineTo(8, 10);
      ctx.closePath();
      ctx.fill();

      // Luminous Nebula-Violet Cockpit Canopy
      ctx.fillStyle = "#c4b5fd";
      ctx.shadowColor = "#8b5cf6";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(0, -3, 3.8, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny specular highlight
      ctx.fillStyle = "#ffffff";
      ctx.shadowBlur = 0;
      ctx.fillRect(-1.2, -7.5, 1.8, 3.8);
    }

    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy): void {
    // Sniper telegraphed sightline (high readability before lance fires)
    if (e.kind === "sniper" && e.aimTimer > 0) {
      ctx.save();
      const pulse = 0.35 + Math.abs(Math.sin(this.clock * 28)) * 0.5;
      ctx.strokeStyle = e.aimTimer < 0.3 ? `rgba(244, 63, 94, ${pulse})` : "rgba(251, 191, 36, 0.45)";
      ctx.lineWidth = e.aimTimer < 0.3 ? 2.2 : 1.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(e.aimAngle) * 1200, e.y + Math.sin(e.aimAngle) * 1200);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(e.x, e.y);
    const flash = e.hitFlash > 0;

    if (e.kind === "dart") {
      ctx.fillStyle = flash ? "#ffffff" : "#1e1b4b";
      ctx.strokeStyle = flash ? "#ffffff" : "#f43f5e";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 17);
      ctx.lineTo(14, -10);
      ctx.lineTo(4, -6);
      ctx.lineTo(0, -14);
      ctx.lineTo(-4, -6);
      ctx.lineTo(-14, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.arc(0, 2, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === "hex") {
      ctx.rotate(e.angle);
      ctx.fillStyle = flash ? "#ffffff" : "#172554";
      ctx.strokeStyle = flash ? "#ffffff" : "#fb7185";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const rx = Math.cos(a) * e.radius;
        const ry = Math.sin(a) * e.radius;
        if (k === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === "sniper") {
      ctx.fillStyle = flash ? "#ffffff" : "#1e1b4b";
      ctx.strokeStyle = flash ? "#ffffff" : "#f59e0b";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 20);
      ctx.lineTo(13, 0);
      ctx.lineTo(8, -16);
      ctx.lineTo(-8, -16);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = e.aimTimer > 0 ? "#f43f5e" : "#fbbf24";
      ctx.beginPath();
      ctx.arc(0, 5, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === "asteroid" || e.kind === "shard") {
      ctx.rotate(e.angle);
      ctx.fillStyle = flash ? "#ffffff" : "#1e293b";
      ctx.strokeStyle = flash ? "#ffffff" : "#94a3b8";
      ctx.lineWidth = 1.8;
      const pts = e.kind === "asteroid" ? 7 : 5;
      ctx.beginPath();
      for (let k = 0; k < pts; k++) {
        const a = (k / pts) * Math.PI * 2;
        const wobble = k % 2 === 0 ? 1 : 0.78;
        const rx = Math.cos(a) * e.radius * wobble;
        const ry = Math.sin(a) * e.radius * wobble;
        if (k === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === "cruiser") {
      ctx.fillStyle = flash ? "#ffffff" : "#1e1b4b";
      ctx.strokeStyle = flash ? "#ffffff" : "#c4b5fd";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 24);
      ctx.lineTo(26, 4);
      ctx.lineTo(20, -18);
      ctx.lineTo(-20, -18);
      ctx.lineTo(-26, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Core + mini HP bar for heavy carrier
      ctx.fillStyle = "#8b5cf6";
      ctx.beginPath();
      ctx.arc(0, 2, 7, 0, Math.PI * 2);
      ctx.fill();

      const ratio = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(-18, -28, 36, 4);
      ctx.fillStyle = "#c4b5fd";
      ctx.fillRect(-18, -28, 36 * ratio, 4);
    }

    ctx.restore();
  }

  private drawBoss(ctx: CanvasRenderingContext2D, boss: Boss): void {
    // Boss telegraphed lance preview
    if (boss.laserCharge > 0) {
      ctx.save();
      const alpha = boss.laserCharge < 0.3 ? 0.85 : 0.4;
      ctx.strokeStyle = `rgba(244, 63, 94, ${alpha})`;
      ctx.lineWidth = boss.laserCharge < 0.3 ? 3 : 1.5;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y + 22);
      ctx.lineTo(
        boss.x + Math.cos(boss.laserAngle) * 1400,
        boss.y + 22 + Math.sin(boss.laserAngle) * 1400
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(boss.x, boss.y);

    const isPhase2 = boss.phase === 2;
    const accent = isPhase2 ? "#f43f5e" : "#8b5cf6";
    const flash = boss.hitFlash > 0;

    // Wing strut bridges
    ctx.strokeStyle = "rgba(196, 181, 253, 0.45)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-66, 12);
    ctx.lineTo(66, 12);
    ctx.stroke();

    // Main Dreadnought / Sovereign Hull
    ctx.fillStyle = flash ? "#ffffff" : "#0b1024";
    ctx.strokeStyle = flash ? "#ffffff" : accent;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.lineTo(38, 18);
    ctx.lineTo(48, -14);
    ctx.lineTo(24, -36);
    ctx.lineTo(-24, -36);
    ctx.lineTo(-48, -14);
    ctx.lineTo(-38, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Pulsing Energy Core
    const pulse = 13 + Math.sin(this.clock * (isPhase2 ? 12 : 6)) * 2.5;
    ctx.fillStyle = isPhase2 ? "#f43f5e" : "#fbbf24";
    ctx.shadowColor = isPhase2 ? "#f43f5e" : "#fbbf24";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(0, 4, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 4, pulse * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Wing Turrets
    for (const t of boss.turrets) {
      if (!t.alive) continue;
      ctx.save();
      ctx.translate(t.offsetX, t.offsetY);
      ctx.fillStyle = t.hitFlash > 0 ? "#ffffff" : "#1e1b4b";
      ctx.strokeStyle = t.hitFlash > 0 ? "#ffffff" : "#fbbf24";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(0, 5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawPowerUp(ctx: CanvasRenderingContext2D, pu: PowerUp): void {
    const meta = POWERUP_META[pu.kind];
    const bob = Math.sin(pu.age * 6) * 2.5;

    ctx.save();
    ctx.translate(pu.x, pu.y + bob);

    // Outer hexagonal capsule
    ctx.fillStyle = meta.bg;
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2;
    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 - Math.PI / 6;
      const rx = Math.cos(a) * pu.radius;
      const ry = Math.sin(a) * pu.radius;
      if (k === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crisp symbol
    ctx.shadowBlur = 0;
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(meta.short, 0, 1);

    ctx.restore();
  }
}

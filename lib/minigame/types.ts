/**
 * lib/minigame/types.ts
 *
 * Core types, state machine definitions, and localStorage persistence
 * for Starfall Overdrive — standalone full-bleed space arcade shooter.
 */

export type ArcadeGameState = "TITLE" | "PLAYING" | "PAUSED" | "GAME_OVER";

export type WeaponMode = "twin" | "spread" | "homing" | "overdrive";

export type PowerUpKind =
  | "spread"
  | "homing"
  | "overdrive"
  | "shield"
  | "emp"
  | "repair";

export type EnemyKind =
  | "dart"
  | "hex"
  | "sniper"
  | "asteroid"
  | "shard"
  | "cruiser";

export type BossArchetype = "dreadnought" | "pulsar" | "singularity";

export interface BossHudSnapshot {
  name: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
}

export interface RunStatsSnapshot {
  enemiesDefeated: number;
  maxCombo: number;
  grazes: number;
  bossesDefeated: number;
}

export interface ArcadeHudSnapshot {
  state: ArcadeGameState;
  score: number;
  highScore: number;
  isNewRecord: boolean;
  wave: number;
  waveBanner: string | null;
  combo: number;
  multiplier: number;
  comboRatio: number; // 0..1 remaining decay window
  hull: number;
  maxHull: number;
  shieldActive: boolean;
  weaponMode: WeaponMode;
  weaponRatio: number; // 0..1 remaining buff time
  dashReady: boolean;
  dashRatio: number; // 0..1 readiness
  empCharges: number;
  maxEmpCharges: number;
  boss: BossHudSnapshot | null;
  stats: RunStatsSnapshot;
}

export interface LocalArcadeRecords {
  bestScore: number;
  bestWave: number;
  bestCombo: number;
  runsPlayed: number;
}

const STORAGE_KEY = "starfall_overdrive_records_v1";

export function loadArcadeRecords(): LocalArcadeRecords {
  if (typeof window === "undefined") {
    return { bestScore: 0, bestWave: 0, bestCombo: 0, runsPlayed: 0 };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { bestScore: 0, bestWave: 0, bestCombo: 0, runsPlayed: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<LocalArcadeRecords>;
    return {
      bestScore: typeof parsed.bestScore === "number" && Number.isFinite(parsed.bestScore) ? parsed.bestScore : 0,
      bestWave: typeof parsed.bestWave === "number" && Number.isFinite(parsed.bestWave) ? parsed.bestWave : 0,
      bestCombo: typeof parsed.bestCombo === "number" && Number.isFinite(parsed.bestCombo) ? parsed.bestCombo : 0,
      runsPlayed: typeof parsed.runsPlayed === "number" && Number.isFinite(parsed.runsPlayed) ? parsed.runsPlayed : 0,
    };
  } catch {
    return { bestScore: 0, bestWave: 0, bestCombo: 0, runsPlayed: 0 };
  }
}

export function saveArcadeRun(run: {
  score: number;
  wave: number;
  maxCombo: number;
}): { records: LocalArcadeRecords; isNewRecord: boolean } {
  const prev = loadArcadeRecords();
  const isNewRecord = run.score > prev.bestScore && run.score > 0;
  const updated: LocalArcadeRecords = {
    bestScore: Math.max(prev.bestScore, run.score),
    bestWave: Math.max(prev.bestWave, run.wave),
    bestCombo: Math.max(prev.bestCombo, run.maxCombo),
    runsPlayed: prev.runsPlayed + 1,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
  }
  return { records: updated, isNewRecord };
}

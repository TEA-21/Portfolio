/**
 * lib/minigame/difficulty.ts
 *
 * Pure, deterministic difficulty director & wave pacing math for Starfall Overdrive.
 * Tuned for brisk escalation so combat gets exciting within the first 8-12 seconds
 * while preserving a readable opening breath and fair bullet-hell dodge lanes.
 */

import type { BossArchetype, EnemyKind } from "./types";

export interface WaveProfile {
  wave: number;
  isBossWave: boolean;
  bossArchetype: BossArchetype | null;
  totalEnemies: number;
  initialDelay: number;
  baseSpawnInterval: number;
  minActiveFloor: number;
  hpScale: number;
  bulletSpeedScale: number;
  fireRateScale: number; // < 1.0 means enemies fire faster
  dartBurstCount: number;
  hexVolleyCount: number;
  cruiserSpreadCount: number;
  allowSniper: boolean;
  allowCruiser: boolean;
  surgeThresholdRemaining: number;
}

export interface FormationChoice {
  kind: EnemyKind;
  count: number;
}

const BOSS_ROTATION: BossArchetype[] = ["dreadnought", "pulsar", "singularity"];

/**
 * Computes all multi-knob difficulty parameters for a given wave number (1-indexed).
 * Every wave scales spawn density, enemy aggression, projectile velocity, and archetype mix.
 */
export function getWaveProfile(wave: number): WaveProfile {
  const safeWave = Math.max(1, Math.floor(wave));
  const isBossWave = safeWave % 3 === 0;
  const bossArchetype = isBossWave
    ? BOSS_ROTATION[Math.floor((safeWave / 3 - 1) % BOSS_ROTATION.length)]
    : null;

  const totalEnemies = isBossWave ? 0 : 12 + (safeWave - 1) * 5;
  // Opening breath on Wave 1 so player survives first ~2s with no input, faster thereafter
  const initialDelay = safeWave === 1 ? 0.65 : isBossWave ? 0.55 : 0.42;

  // Brisk spawn interval that ramps sharply across waves 1 -> 8+
  const baseSpawnInterval = Math.max(0.44, 1.18 - (safeWave - 1) * 0.11);

  // Never let the arena go empty mid-wave; force an immediate next spawn if active count drops below floor
  const minActiveFloor = Math.min(7, 2 + Math.floor((safeWave + 1) / 2));

  // Multi-knob combat scaling
  const hpScale = 1 + (safeWave - 1) * 0.18;
  const bulletSpeedScale = Math.min(1.68, 1.1 + (safeWave - 1) * 0.085);
  const fireRateScale = Math.max(0.54, 0.92 - (safeWave - 1) * 0.055);

  const dartBurstCount = safeWave >= 4 ? 3 : safeWave >= 2 ? 2 : 1;
  const hexVolleyCount = safeWave >= 5 ? 10 : safeWave >= 2 ? 8 : 6;
  const cruiserSpreadCount = safeWave >= 4 ? 7 : 5;

  // Snipers enter in Wave 1 (second half) and full pool from Wave 2+; Cruisers enter from Wave 2+ (and late Wave 1 surge)
  const allowSniper = true;
  const allowCruiser = safeWave >= 2;

  // Mid-wave surge triggers once roughly half the wave has been spawned
  const surgeThresholdRemaining = isBossWave ? 0 : Math.floor(totalEnemies * 0.48);

  return {
    wave: safeWave,
    isBossWave,
    bossArchetype,
    totalEnemies,
    initialDelay,
    baseSpawnInterval,
    minActiveFloor,
    hpScale,
    bulletSpeedScale,
    fireRateScale,
    dartBurstCount,
    hexVolleyCount,
    cruiserSpreadCount,
    allowSniper,
    allowCruiser,
    surgeThresholdRemaining,
  };
}

/**
 * Picks the next formation composition based on wave progress and a [0, 1) roll.
 * Guarantees varied tactics early (V-darts, rotating hex drones, rail snipers, split geodes, heavy cruisers).
 */
export function selectFormation(
  wave: number,
  remainingToSpawn: number,
  elapsedInWave: number,
  roll: number
): FormationChoice {
  const safeRemaining = Math.max(1, remainingToSpawn);
  const r = Math.max(0, Math.min(0.9999, roll));

  // Wave 1 opens with a crisp V-squadron of darts, then quickly introduces hexes, geodes, and snipers
  if (wave === 1 && elapsedInWave < 2.2) {
    return { kind: "dart", count: Math.min(3, safeRemaining) };
  }

  // Late Wave 1 introduces snipers & asteroids aggressively so pressure ramps within ~8s
  if (wave === 1) {
    if (r < 0.34) return { kind: "dart", count: Math.min(4, Math.max(2, safeRemaining)) };
    if (r < 0.60) return { kind: "hex", count: Math.min(2, safeRemaining) };
    if (r < 0.80) return { kind: "sniper", count: 1 };
    return { kind: "asteroid", count: Math.min(2, safeRemaining) };
  }

  // Wave 2+ full high-tempo tactical mix
  const maxDart = wave >= 4 ? 5 : 4;
  const maxHex = wave >= 4 ? 3 : 2;
  const maxSniper = wave >= 4 ? 2 : 1;

  if (r < 0.30) {
    return { kind: "dart", count: Math.min(maxDart, Math.max(2, safeRemaining)) };
  }
  if (r < 0.52) {
    return { kind: "hex", count: Math.min(maxHex, safeRemaining) };
  }
  if (r < 0.72) {
    return { kind: "sniper", count: Math.min(maxSniper, safeRemaining) };
  }
  if (r < 0.86) {
    return { kind: "asteroid", count: Math.min(2, safeRemaining) };
  }
  return { kind: "cruiser", count: 1 };
}

/**
 * Determines whether the wave director should shorten the spawn queue delay
 * because the player cleared the screen quickly (keeps adrenaline high with zero dead air).
 */
export function computeAdaptiveSpawnDelay(
  profile: WaveProfile,
  activeEnemyCount: number
): number {
  if (activeEnemyCount === 0) {
    return Math.min(0.28, profile.baseSpawnInterval * 0.32);
  }
  if (activeEnemyCount < profile.minActiveFloor) {
    return profile.baseSpawnInterval * 0.62;
  }
  return profile.baseSpawnInterval;
}

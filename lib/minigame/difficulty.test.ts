import test from "node:test";
import assert from "node:assert/strict";
import {
  getWaveProfile,
  selectFormation,
  computeAdaptiveSpawnDelay,
} from "./difficulty.ts";

test("difficulty knobs ramp monotonically across waves 1 through 8", () => {
  const w1 = getWaveProfile(1);
  const w2 = getWaveProfile(2);
  const w4 = getWaveProfile(4);
  const w7 = getWaveProfile(7);

  assert.ok(w1.baseSpawnInterval > w2.baseSpawnInterval, "spawn interval tightens by wave 2");
  assert.ok(w2.baseSpawnInterval > w4.baseSpawnInterval, "spawn interval tightens by wave 4");
  assert.ok(w4.baseSpawnInterval >= w7.baseSpawnInterval, "spawn interval continues tightening");

  assert.ok(w1.bulletSpeedScale < w2.bulletSpeedScale, "bullet speed scales up by wave 2");
  assert.ok(w2.bulletSpeedScale < w4.bulletSpeedScale, "bullet speed scales up by wave 4");

  assert.ok(w1.fireRateScale > w2.fireRateScale, "enemy fire cadence speeds up by wave 2");
  assert.ok(w2.fireRateScale > w4.fireRateScale, "enemy fire cadence speeds up by wave 4");

  assert.ok(w2.dartBurstCount >= 2, "dart interceptors fire multi-shot bursts from wave 2+");
  assert.ok(w2.hexVolleyCount >= 8, "hex sentinels fire denser radial volleys from wave 2+");
  assert.ok(w4.cruiserSpreadCount >= 7, "cruisers fire 7-way fans from wave 4+");
});

test("wave 1 opens cleanly then introduces snipers and hexes within the first wave", () => {
  const opening = selectFormation(1, 12, 0.5, 0.9);
  assert.equal(opening.kind, "dart");
  assert.equal(opening.count, 3);

  const midWaveSniper = selectFormation(1, 6, 5.0, 0.72);
  assert.equal(midWaveSniper.kind, "sniper");

  const wave2Cruiser = selectFormation(2, 10, 4.0, 0.95);
  assert.equal(wave2Cruiser.kind, "cruiser");
});

test("boss rotation occurs every 3 waves with distinct archetypes", () => {
  const w3 = getWaveProfile(3);
  const w6 = getWaveProfile(6);
  const w9 = getWaveProfile(9);

  assert.equal(w3.isBossWave, true);
  assert.equal(w3.bossArchetype, "dreadnought");
  assert.equal(w6.bossArchetype, "pulsar");
  assert.equal(w9.bossArchetype, "singularity");
});

test("adaptive spawn delay eliminates dead air when player clears screen quickly", () => {
  const w2 = getWaveProfile(2);
  const emptyDelay = computeAdaptiveSpawnDelay(w2, 0);
  const lowDelay = computeAdaptiveSpawnDelay(w2, 1);
  const fullDelay = computeAdaptiveSpawnDelay(w2, 6);

  assert.ok(emptyDelay <= 0.3, "empty screen triggers rapid next formation");
  assert.ok(emptyDelay < lowDelay && lowDelay < fullDelay);
});

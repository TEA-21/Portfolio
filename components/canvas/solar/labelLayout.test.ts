import test from "node:test";
import assert from "node:assert/strict";
import { computeLabelVisibility, type LabelCandidate } from "./labelLayout";

function makeLabel(overrides: Partial<LabelCandidate>): LabelCandidate {
  return {
    key: "item",
    sx: 400,
    sy: 400,
    ndcZ: 0.5,
    halfW: 50,
    halfH: 10,
    priority: 1,
    edgeAlpha: 1,
    targetAlpha: 1,
    offsetY: 0,
    ...overrides,
  };
}

test("higher priority planet hub keeps full opacity while overlapping moon fades or nudges cleanly", () => {
  const hub = makeLabel({ key: "hub:zero-trust", sx: 400, sy: 400, priority: 2, halfW: 52, halfH: 11 });
  const moon = makeLabel({ key: "moon:privguard", sx: 410, sy: 402, priority: 1, halfW: 54, halfH: 10 });
  const list = [moon, hub];

  computeLabelVisibility(list, 720, 450, 72, 0.4);

  const outHub = list.find((l) => l.key === "hub:zero-trust")!;
  const outMoon = list.find((l) => l.key === "moon:privguard")!;
  assert.equal(outHub.targetAlpha, 1);
  assert.ok(
    outMoon.targetAlpha < 0.25 || Math.abs(outMoon.offsetY) >= 10,
    "overlapping moon should either nudge clear or fade down"
  );
});

test("hovered moon always retains priority over unhovered planet or moon", () => {
  const hub = makeLabel({ key: "hub:vision", sx: 700, sy: 380, priority: 2 });
  const hoveredMoon = makeLabel({ key: "moon:dryaf", sx: 705, sy: 380, priority: 3 });
  const list = [hub, hoveredMoon];

  computeLabelVisibility(list, 200, 200, 60, 0.4);

  assert.equal(hoveredMoon.targetAlpha, 1);
});

test("non-hovered moon directly behind the sun core attenuates cleanly", () => {
  const moonBehindSun = makeLabel({ key: "moon:mrz-read", sx: 720, sy: 450, ndcZ: 0.6, priority: 1 });
  const list = [moonBehindSun];

  computeLabelVisibility(list, 720, 450, 75, 0.4);

  assert.ok(moonBehindSun.targetAlpha < 0.05);
});

test("unresolved multi-label pileup hides lower-priority moon completely without ghosting", () => {
  const hub = makeLabel({ key: "hub:vision", sx: 500, sy: 400, priority: 2, halfW: 70, halfH: 13 });
  const blocker = makeLabel({ key: "hub:other", sx: 500, sy: 428, priority: 2, halfW: 70, halfH: 13 });
  const trappedMoon = makeLabel({ key: "moon:trapped", sx: 505, sy: 412, priority: 1, halfW: 48, halfH: 13 });
  const list = [trappedMoon, blocker, hub];

  computeLabelVisibility(list, 200, 200, 60, 0.4);

  assert.equal(trappedMoon.targetAlpha, 0);
});

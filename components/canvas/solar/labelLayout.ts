/**
 * components/canvas/solar/labelLayout.ts
 *
 * Pure, zero-allocation screen-space label de-cluttering & priority visibility math
 * for the 3D Solar System HUD overlay.
 */

export interface LabelCandidate {
  key: string;
  sx: number;
  sy: number;
  ndcZ: number;
  halfW: number;
  halfH: number;
  priority: number; // 3: hovered, 2: planet hub, 1: moon
  edgeAlpha: number;
  /** Output target alpha [0..1] computed in-place */
  targetAlpha: number;
  /** Output vertical nudge in pixels computed in-place */
  offsetY: number;
}

export interface ScreenOccluder {
  sx: number;
  sy: number;
  radiusPx: number;
  ndcZ: number;
}

export function computeLabelVisibility(
  candidates: LabelCandidate[],
  sunScreenX: number,
  sunScreenY: number,
  sunOcclusionRadiusPx: number,
  sunNdcZ: number,
  planetOccluders: ScreenOccluder[] = [],
  isCompact = false
): void {
  const n = candidates.length;
  // Reset outputs
  for (let i = 0; i < n; i++) {
    const c = candidates[i];
    c.offsetY = 0;
    if (c.edgeAlpha <= 0.02) {
      c.targetAlpha = 0;
      continue;
    }
    let alpha = c.edgeAlpha;
    // Cleanly hide non-hovered labels that pass behind or across the bright solar core
    if (c.priority < 3) {
      const dx = c.sx - sunScreenX;
      const dy = c.sy - sunScreenY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < sunOcclusionRadiusPx && c.ndcZ >= sunNdcZ - 0.015) {
        c.targetAlpha = 0;
        continue;
      }
      // Also hide non-hovered moon labels passing directly across or behind a planet disc
      if (c.priority === 1 && alpha > 0.02) {
        let occludedByPlanet = false;
        for (let p = 0; p < planetOccluders.length; p++) {
          const occ = planetOccluders[p];
          const pdx = c.sx - occ.sx;
          const pdy = c.sy - occ.sy;
          const pdist = Math.sqrt(pdx * pdx + pdy * pdy);
          if (pdist < occ.radiusPx && c.ndcZ >= occ.ndcZ - 0.01) {
            occludedByPlanet = true;
            break;
          }
        }
        if (occludedByPlanet) {
          c.targetAlpha = 0;
          continue;
        }
      }
    }
    c.targetAlpha = alpha < 0.5 ? 0 : alpha;
  }

  // Sort indices by descending priority (hovered -> planet hubs -> moons), then closer depth
  // Use simple insertion sort in-place on the small fixed-size array (zero allocs)
  for (let i = 1; i < n; i++) {
    const keyItem = candidates[i];
    let j = i - 1;
    while (
      j >= 0 &&
      (candidates[j].priority < keyItem.priority ||
        (candidates[j].priority === keyItem.priority && candidates[j].ndcZ > keyItem.ndcZ))
    ) {
      candidates[j + 1] = candidates[j];
      j--;
    }
    candidates[j + 1] = keyItem;
  }

  const padX = isCompact ? 6 : 12;
  const padY = isCompact ? 4 : 6;
  const maxNudge = isCompact ? 72 : 48;

  // Resolve overlaps against higher-priority already-accepted labels (zero allocation)
  for (let i = 0; i < n; i++) {
    const curr = candidates[i];
    if (curr.targetAlpha <= 0.05) continue;

    let collidesAtOrigin = false;
    for (let j = 0; j < i; j++) {
      const prev = candidates[j];
      if (prev.targetAlpha <= 0.05) continue;
      if (
        Math.abs(curr.sx - prev.sx) < curr.halfW + prev.halfW + padX &&
        Math.abs(curr.sy - (prev.sy + prev.offsetY)) < curr.halfH + prev.halfH + padY
      ) {
        collidesAtOrigin = true;
        break;
      }
    }
    if (!collidesAtOrigin) continue;

    // Pick closest non-overlapping vertical stagger above/below any earlier x-overlapping label
    let found = false;
    let bestOffset = maxNudge + 1;
    let bestAbs = maxNudge + 1;

    for (let j = 0; j < i; j++) {
      const anchor = candidates[j];
      if (anchor.targetAlpha <= 0.05) continue;
      if (Math.abs(curr.sx - anchor.sx) >= curr.halfW + anchor.halfW + padX) continue;

      const ay = anchor.sy + anchor.offsetY;
      const requiredDy = curr.halfH + anchor.halfH + padY + 2;

      for (let dir = -1; dir <= 1; dir += 2) {
        const testOffset = ay + dir * requiredDy - curr.sy;
        const absOffset = Math.abs(testOffset);
        if (absOffset > maxNudge || absOffset >= bestAbs) continue;

        let blocked = false;
        const testY = curr.sy + testOffset;
        for (let k = 0; k < i; k++) {
          const other = candidates[k];
          if (other.targetAlpha <= 0.05) continue;
          if (
            Math.abs(curr.sx - other.sx) < curr.halfW + other.halfW + padX &&
            Math.abs(testY - (other.sy + other.offsetY)) < curr.halfH + other.halfH + padY
          ) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          bestOffset = testOffset;
          bestAbs = absOffset;
          found = true;
        }
      }
    }

    if (found) {
      curr.offsetY = bestOffset;
    } else {
      curr.offsetY = 0;
      if (curr.priority < 3) {
        curr.targetAlpha = 0;
      }
    }
  }
}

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
  planetOccluders: ScreenOccluder[] = []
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
    // Cleanly fade non-hovered labels that pass directly behind or across the bright solar core
    if (c.priority < 3) {
      const dx = c.sx - sunScreenX;
      const dy = c.sy - sunScreenY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < sunOcclusionRadiusPx && c.ndcZ >= sunNdcZ - 0.015) {
        const t = Math.max(0, Math.min(1, dist / Math.max(sunOcclusionRadiusPx, 1)));
        alpha *= t * t * t;
      }
      // Also tuck away non-hovered moon labels passing directly across or behind a planet disc
      if (c.priority === 1 && alpha > 0.02) {
        for (let p = 0; p < planetOccluders.length; p++) {
          const occ = planetOccluders[p];
          const pdx = c.sx - occ.sx;
          const pdy = c.sy - occ.sy;
          const pdist = Math.sqrt(pdx * pdx + pdy * pdy);
          if (pdist < occ.radiusPx && c.ndcZ >= occ.ndcZ - 0.01) {
            const pt = Math.max(0, Math.min(1, pdist / Math.max(occ.radiusPx, 1)));
            alpha *= pt * pt;
            break;
          }
        }
      }
    }
    c.targetAlpha = alpha;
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

  const padX = 12;
  const padY = 6;

  // Resolve overlaps against higher-priority already-accepted labels
  for (let i = 0; i < n; i++) {
    const curr = candidates[i];
    if (curr.targetAlpha <= 0.05) continue;

    let overlapped = false;
    for (let j = 0; j < i; j++) {
      const prev = candidates[j];
      if (prev.targetAlpha < 0.35) continue;

      const py = prev.sy + prev.offsetY;
      const cy = curr.sy + curr.offsetY;
      const dx = Math.abs(curr.sx - prev.sx);
      const dy = Math.abs(cy - py);

      if (dx < curr.halfW + prev.halfW + padX && dy < curr.halfH + prev.halfH + padY) {
        // Try a subtle vertical nudge away from the higher-priority label first
        const nudgeDir = curr.sy >= py ? 1 : -1;
        const testOffset = nudgeDir * (curr.halfH + prev.halfH + padY - dy + 2);
        if (Math.abs(testOffset) <= 24) {
          curr.offsetY += testOffset;
          // Re-check against all earlier labels after nudge
          let stillBlocked = false;
          for (let k = 0; k < i; k++) {
            const other = candidates[k];
            if (other.targetAlpha < 0.35) continue;
            const oy = other.sy + other.offsetY;
            if (
              Math.abs(curr.sx - other.sx) < curr.halfW + other.halfW + padX &&
              Math.abs(curr.sy + curr.offsetY - oy) < curr.halfH + other.halfH + padY
            ) {
              stillBlocked = true;
              break;
            }
          }
          if (stillBlocked) {
            curr.offsetY = 0;
            overlapped = true;
            break;
          }
        } else {
          overlapped = true;
          break;
        }
      }
    }

    if (overlapped && curr.priority < 3) {
      curr.targetAlpha = 0;
    }
  }
}

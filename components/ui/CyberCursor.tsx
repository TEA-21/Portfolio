"use client";

/**
 * components/ui/CyberCursor.tsx
 *
 * High-Frequency Spline Comet Cursor with Instant Head Tracking:
 * - Instant Head Tracking: Starlight gold nucleus locks directly to the latest
 *   pointer coordinates with zero rubber-band lag.
 * - Zero Jagged Edges: Captures high-frequency hardware samples via
 *   `getCoalescedEvents()`, ages points using delta-time (`performance.now()`),
 *   and subdivides the trail with a Centripetal Catmull-Rom spline (alpha = 0.5)
 *   which mathematically prevents cusps, kinks, or overshoot loops on fast flicks.
 * - Zero Per-Segment `shadowBlur`: Renders a smooth, antialiased tapered ribbon
 *   in 3 layered fill passes (outer celestial aura -> violet-lavender coma ->
 *   white-hot ion core) plus a pre-rendered offscreen starlight head halo.
 * - Idle Auto-Sleep: Halts the rAF loop completely when stationary and faded.
 */

import { useEffect, useRef } from "react";
import { usePortfolioStore } from "@/lib/store";

interface RawPoint {
  x: number;
  y: number;
  time: number;
}

interface CurvePoint {
  x: number;
  y: number;
  t: number; // Normalized 0 (tail tip) -> 1 (comet head)
}

const MAX_RAW_POINTS = 48;
const TRAIL_LIFETIME_MS = 165;
const MIN_SAMPLE_DIST_SQ = 2.25; // 1.5px^2 minimum spacing to filter micro-jitter
const SUBDIV_PIXEL_STEP = 5.5; // Target pixels per Catmull-Rom subdivision

/**
 * Evaluate a single Centripetal Catmull-Rom spline point (alpha = 0.5)
 * between p1 and p2 given neighbors p0 and p3, at local parameter u in [0, 1].
 */
function evalCentripetalCatmullRom(
  p0: RawPoint,
  p1: RawPoint,
  p2: RawPoint,
  p3: RawPoint,
  u: number,
  out: { x: number; y: number }
): void {
  const dist01 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const dist12 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const dist23 = Math.hypot(p3.x - p2.x, p3.y - p2.y);

  const t0 = 0;
  const t1 = t0 + Math.sqrt(Math.max(dist01, 0.001));
  const t2 = t1 + Math.sqrt(Math.max(dist12, 0.001));
  const t3 = t2 + Math.sqrt(Math.max(dist23, 0.001));

  const t = t1 + u * (t2 - t1);

  const f01a = (t1 - t) / (t1 - t0);
  const f01b = (t - t0) / (t1 - t0);
  const A1x = f01a * p0.x + f01b * p1.x;
  const A1y = f01a * p0.y + f01b * p1.y;

  const f12a = (t2 - t) / (t2 - t1);
  const f12b = (t - t1) / (t2 - t1);
  const A2x = f12a * p1.x + f12b * p2.x;
  const A2y = f12a * p1.y + f12b * p2.y;

  const f23a = (t3 - t) / (t3 - t2);
  const f23b = (t - t2) / (t3 - t2);
  const A3x = f23a * p2.x + f23b * p3.x;
  const A3y = f23a * p2.y + f23b * p3.y;

  const f02a = (t2 - t) / (t2 - t0);
  const f02b = (t - t0) / (t2 - t0);
  const B1x = f02a * A1x + f02b * A2x;
  const B1y = f02a * A1y + f02b * A2y;

  const f13a = (t3 - t) / (t3 - t1);
  const f13b = (t - t1) / (t3 - t1);
  const B2x = f13a * A2x + f13b * A3x;
  const B2y = f13a * A2y + f13b * A3y;

  out.x = f12a * B1x + f12b * B2x;
  out.y = f12a * B1y + f12b * B2y;
}

/**
 * Pre-renders a soft starlight glow sprite onto a tiny offscreen canvas once,
 * replacing per-frame Canvas2D `shadowBlur` Gaussian blurs.
 */
function createGlowSprite(size: number, innerColor: string, midColor: string, outerColor: string): HTMLCanvasElement {
  const off = document.createElement("canvas");
  off.width = size;
  off.height = size;
  const octx = off.getContext("2d");
  if (octx) {
    const half = size / 2;
    const grad = octx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.28, midColor);
    grad.addColorStop(0.62, outerColor);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    octx.fillStyle = grad;
    octx.fillRect(0, 0, size, size);
  }
  return off;
}

/**
 * Draws a continuous antialiased tapered ribbon polygon along a slice of CurvePoints.
 */
function drawTaperedRibbon(
  ctx: CanvasRenderingContext2D,
  pts: CurvePoint[],
  startIdx: number,
  maxHalfWidth: number,
  power: number,
  fillStyle: string | CanvasGradient
): void {
  const count = pts.length - startIdx;
  if (count < 2) return;

  const leftX: number[] = new Array(count);
  const leftY: number[] = new Array(count);
  const rightX: number[] = new Array(count);
  const rightY: number[] = new Array(count);

  const tStart = pts[startIdx].t;
  const tSpan = Math.max(1 - tStart, 0.001);

  let prevNx = 0;
  let prevNy = -1;

  for (let k = 0; k < count; k++) {
    const idx = startIdx + k;
    const curr = pts[idx];
    const prev = idx > startIdx ? pts[idx - 1] : curr;
    const next = idx < pts.length - 1 ? pts[idx + 1] : curr;

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);

    let nx = prevNx;
    let ny = prevNy;
    if (len > 0.0001) {
      nx = -dy / len;
      ny = dx / len;
      prevNx = nx;
      prevNy = ny;
    }

    const localT = Math.min(1, Math.max(0, (curr.t - tStart) / tSpan));
    const halfW = maxHalfWidth * Math.pow(localT, power);

    leftX[k] = curr.x + nx * halfW;
    leftY[k] = curr.y + ny * halfW;
    rightX[k] = curr.x - nx * halfW;
    rightY[k] = curr.y - ny * halfW;
  }

  ctx.beginPath();
  // Start at tail tip
  ctx.moveTo(pts[startIdx].x, pts[startIdx].y);
  // Trace left flank up to the head
  for (let k = 1; k < count; k++) {
    ctx.lineTo(leftX[k], leftY[k]);
  }
  // Smooth rounded cap at the head
  const head = pts[pts.length - 1];
  ctx.lineTo(head.x, head.y);
  // Trace right flank back down to the tail tip
  for (let k = count - 1; k >= 1; k--) {
    ctx.lineTo(rightX[k], rightY[k]);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

export function CyberCursor() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    // Gracefully disable custom cursor on touch/coarse-pointer devices
    if (window.matchMedia("(pointer: coarse)").matches) {
      return;
    }

    document.body.classList.add("custom-cursor-active");

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // Pre-rendered offscreen glow sprites for the starlight head (zero shadowBlur)
    const normalHeadGlow = createGlowSprite(
      48,
      "rgba(255, 255, 255, 0.95)",
      "rgba(251, 191, 36, 0.55)",
      "rgba(139, 92, 246, 0.16)"
    );
    const hoverHeadGlow = createGlowSprite(
      64,
      "rgba(255, 255, 255, 1.0)",
      "rgba(254, 240, 138, 0.65)",
      "rgba(196, 181, 253, 0.24)"
    );

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let viewWidth = window.innerWidth;
    let viewHeight = window.innerHeight;

    const resizeCanvas = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewWidth = window.innerWidth;
      viewHeight = window.innerHeight;
      canvas.width = Math.round(viewWidth * dpr);
      canvas.height = Math.round(viewHeight * dpr);
      canvas.style.width = `${viewWidth}px`;
      canvas.style.height = `${viewHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas, { passive: true });

    // Mutable animation state (zero React re-renders)
    const headPos = { x: -100, y: -100 };
    const trail: RawPoint[] = [];
    const curvePoints: CurvePoint[] = [];
    const scratchPt = { x: 0, y: 0 };

    let isVisible = false;
    let isHovered = false;
    let hoverBlend = 0; // Smoothly damped 0..1 hover state
    let lastCheckedTarget: EventTarget | null = null;
    let animFrameId: number | null = null;
    let lastFrameTime = performance.now();
    let dirtyHeadDraw = false;

    const wakeLoop = () => {
      if (animFrameId === null) {
        lastFrameTime = performance.now();
        animFrameId = requestAnimationFrame(render);
      }
    };

    const pushSample = (x: number, y: number, time: number) => {
      const len = trail.length;
      if (len > 0) {
        const last = trail[len - 1];
        const dx = x - last.x;
        const dy = y - last.y;
        if (dx * dx + dy * dy < MIN_SAMPLE_DIST_SQ) {
          // Update timestamp on head-adjacent point so slow moves stay fresh
          last.x = x;
          last.y = y;
          last.time = time;
          return;
        }
      }
      trail.push({ x, y, time });
      if (trail.length > MAX_RAW_POINTS) {
        trail.shift();
      }
    };

    const checkInteractiveTarget = (rawTarget: EventTarget | null) => {
      if (rawTarget === lastCheckedTarget) return;
      lastCheckedTarget = rawTarget;

      if (rawTarget && rawTarget instanceof Element) {
        const tag = rawTarget.tagName;
        isHovered =
          tag === "BUTTON" ||
          tag === "A" ||
          tag === "INPUT" ||
          rawTarget.getAttribute("role") === "button" ||
          rawTarget.classList.contains("interactive") ||
          rawTarget.classList.contains("cursor-pointer") ||
          rawTarget.closest("button, a, [role='button'], [data-project-moon]") !== null;
      } else {
        isHovered = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;

      const now = performance.now();
      const coalesced =
        typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : null;

      if (coalesced && coalesced.length > 0) {
        const count = coalesced.length;
        // Distribute timestamps smoothly across the coalesced slice so aging stays monotonic
        const span = Math.min(16, count * 1.5);
        for (let i = 0; i < count; i++) {
          const ce = coalesced[i];
          const sampleTime = now - span * (1 - (i + 1) / count);
          pushSample(ce.clientX, ce.clientY, sampleTime);
        }
        const latest = coalesced[count - 1];
        headPos.x = latest.clientX;
        headPos.y = latest.clientY;
      } else {
        pushSample(e.clientX, e.clientY, now);
        headPos.x = e.clientX;
        headPos.y = e.clientY;
      }

      if (!isVisible) isVisible = true;
      dirtyHeadDraw = true;
      checkInteractiveTarget(e.target);
      wakeLoop();
    };

    const onPointerLeave = () => {
      isVisible = false;
      trail.length = 0;
      lastCheckedTarget = null;
      isHovered = false;
      dirtyHeadDraw = true;
      wakeLoop();
    };

    const onPointerEnter = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      isVisible = true;
      headPos.x = e.clientX;
      headPos.y = e.clientY;
      trail.length = 0;
      pushSample(e.clientX, e.clientY, performance.now());
      dirtyHeadDraw = true;
      wakeLoop();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave, { passive: true });
    document.addEventListener("pointerenter", onPointerEnter, { passive: true });

    const render = (now: number) => {
      animFrameId = null;

      const dt = Math.min(Math.max((now - lastFrameTime) / 1000, 0.001), 0.05);
      lastFrameTime = now;

      // Frame-rate independent hover scale damping
      const targetHover = isHovered ? 1 : 0;
      const hoverFactor = 1 - Math.exp(-16 * dt);
      hoverBlend += (targetHover - hoverBlend) * hoverFactor;
      if (Math.abs(targetHover - hoverBlend) < 0.005) {
        hoverBlend = targetHover;
      }

      // Prune expired points from the tail
      while (trail.length > 0 && now - trail[0].time > TRAIL_LIFETIME_MS) {
        trail.shift();
      }

      ctx.clearRect(0, 0, viewWidth, viewHeight);

      if (isVisible && headPos.x >= -10 && headPos.y >= -10) {
        // Ensure spline terminates cleanly at the exact instant head position
        const controlPts: RawPoint[] = trail.slice();
        if (controlPts.length === 0) {
          controlPts.push({ x: headPos.x, y: headPos.y, time: now });
        } else {
          const last = controlPts[controlPts.length - 1];
          const dx = headPos.x - last.x;
          const dy = headPos.y - last.y;
          if (dx * dx + dy * dy > 0.25) {
            controlPts.push({ x: headPos.x, y: headPos.y, time: now });
          } else {
            last.x = headPos.x;
            last.y = headPos.y;
          }
        }

        // Subdivide into a smooth Centripetal Catmull-Rom curve
        curvePoints.length = 0;
        const n = controlPts.length;

        if (n >= 2) {
          // Compute cumulative arc length to evaluate true normalized progress `t`
          let totalDist = 0;
          const segDists: number[] = new Array(n - 1);
          for (let i = 0; i < n - 1; i++) {
            const d = Math.hypot(
              controlPts[i + 1].x - controlPts[i].x,
              controlPts[i + 1].y - controlPts[i].y
            );
            segDists[i] = d;
            totalDist += d;
          }

          if (totalDist > 2.0) {
            let accumDist = 0;
            for (let i = 0; i < n - 1; i++) {
              const p0 = controlPts[Math.max(0, i - 1)];
              const p1 = controlPts[i];
              const p2 = controlPts[i + 1];
              const p3 = controlPts[Math.min(n - 1, i + 2)];

              const segLen = segDists[i];
              const steps = Math.max(1, Math.min(14, Math.ceil(segLen / SUBDIV_PIXEL_STEP)));

              for (let s = 0; s < steps; s++) {
                const u = s / steps;
                evalCentripetalCatmullRom(p0, p1, p2, p3, u, scratchPt);
                // Blend spatial progress with temporal freshness so tail dissolves smoothly when stopping
                const sampleTime = p1.time + (p2.time - p1.time) * u;
                const freshness = Math.max(0, 1 - (now - sampleTime) / TRAIL_LIFETIME_MS);
                const spatialT = (accumDist + segLen * u) / totalDist;
                const combinedT = Math.min(1, spatialT * (0.45 + 0.55 * freshness));
                curvePoints.push({ x: scratchPt.x, y: scratchPt.y, t: combinedT });
              }
              accumDist += segLen;
            }
            // Exact head anchor
            curvePoints.push({ x: headPos.x, y: headPos.y, t: 1.0 });

            const tailPt = curvePoints[0];
            const headPt = curvePoints[curvePoints.length - 1];

            // 1. Soft Outer Celestial Aura Ribbon (Amber -> Nebula Violet -> Luminous Lavender)
            const outerGrad = ctx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
            outerGrad.addColorStop(0.0, "rgba(251, 191, 36, 0.0)");
            outerGrad.addColorStop(0.22, "rgba(251, 191, 36, 0.14)");
            outerGrad.addColorStop(0.55, "rgba(139, 92, 246, 0.28)");
            outerGrad.addColorStop(1.0, "rgba(196, 181, 253, 0.36)");
            drawTaperedRibbon(ctx, curvePoints, 0, 5.2 + hoverBlend * 1.2, 1.55, outerGrad);

            // 2. Crisp Mid Comet Coma Ribbon (Nebula Violet -> Lavender Starlight)
            const midStart = Math.floor(curvePoints.length * 0.12);
            const midTail = curvePoints[midStart];
            const midGrad = ctx.createLinearGradient(midTail.x, midTail.y, headPt.x, headPt.y);
            midGrad.addColorStop(0.0, "rgba(251, 191, 36, 0.0)");
            midGrad.addColorStop(0.25, "rgba(139, 92, 246, 0.55)");
            midGrad.addColorStop(0.72, "rgba(196, 181, 253, 0.82)");
            midGrad.addColorStop(1.0, "rgba(245, 243, 255, 0.92)");
            drawTaperedRibbon(ctx, curvePoints, midStart, 2.5 + hoverBlend * 0.6, 1.35, midGrad);

            // 3. White-Hot Inner Ion Core (Leading 60% of comet)
            const coreStart = Math.floor(curvePoints.length * 0.42);
            const coreTail = curvePoints[coreStart];
            const coreGrad = ctx.createLinearGradient(coreTail.x, coreTail.y, headPt.x, headPt.y);
            coreGrad.addColorStop(0.0, "rgba(255, 255, 255, 0.0)");
            coreGrad.addColorStop(0.35, "rgba(255, 255, 255, 0.68)");
            coreGrad.addColorStop(1.0, "rgba(255, 255, 255, 0.96)");
            drawTaperedRibbon(ctx, curvePoints, coreStart, 1.15 + hoverBlend * 0.25, 1.25, coreGrad);
          }
        }

        // 4. Instant-Tracking Starlight Comet Head (Pre-rendered soft glow + crisp nucleus)
        const glowSprite = hoverBlend > 0.5 ? hoverHeadGlow : normalHeadGlow;
        const glowRadius = 11 + hoverBlend * 5.5;
        ctx.drawImage(
          glowSprite,
          headPos.x - glowRadius,
          headPos.y - glowRadius,
          glowRadius * 2,
          glowRadius * 2
        );

        const coreRadius = 2.4 + hoverBlend * 0.85;
        ctx.fillStyle = hoverBlend > 0.5 ? "#fef08a" : "#fbbf24";
        ctx.beginPath();
        ctx.arc(headPos.x, headPos.y, coreRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(headPos.x, headPos.y, coreRadius * 0.54, 0, Math.PI * 2);
        ctx.fill();
      }

      dirtyHeadDraw = false;

      // Auto-sleep when tail has fully decayed and hover animation has settled
      const hasActiveTrail = trail.length > 1 || (trail.length === 1 && now - trail[0].time <= TRAIL_LIFETIME_MS);
      const isHoverAnimating = Math.abs(targetHover - hoverBlend) > 0.005;

      if ((isVisible && (hasActiveTrail || isHoverAnimating)) || dirtyHeadDraw) {
        animFrameId = requestAnimationFrame(render);
      }
    };

    return () => {
      document.body.classList.remove("custom-cursor-active");
      window.removeEventListener("resize", resizeCanvas);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("pointerenter", onPointerEnter);
      if (animFrameId !== null) cancelAnimationFrame(animFrameId);
    };
  }, []);

  const isMinigameOpen = usePortfolioStore((s) => s.isMinigameOpen);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none fixed inset-0 z-[100005] overflow-hidden select-none transition-opacity duration-150 ${
        isMinigameOpen ? "opacity-0" : "opacity-100"
      }`}
    />
  );
}

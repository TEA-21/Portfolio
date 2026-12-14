"use client";

/**
 * components/ui/MinigameCutsceneStage.tsx
 *
 * High-Craft 2D Canvas FX Layer for ARIA's Playful Minigame Cutscenes.
 * Renders:
 *  - Organic swirling emerald-lime dimensional portal vortex (sine-wobbled caustic rings,
 *    inner depth glow, orbiting plasma droplets, and spring scale envelope).
 *  - Warp-in loop thruster ribbon, suction streaks, and radial star-streak flash.
 *  - Warp-out ejection speed lines, orbiting dizzy stars, and a physics-driven comedic
 *    puke droplet fountain + reactive splat puddle with ripples & wavy comic wisps.
 *  - Viewport-clamped comic quip bubble and subtle click/key skip capture.
 */

import React, { useEffect, useRef } from "react";

export type CutsceneStagePhase =
  | "none"
  | "warp_in_loop"
  | "warp_in_suction"
  | "warp_in_flash"
  | "warp_out_portal"
  | "warp_out_eject"
  | "warp_out_puke"
  | "warp_out_recover";

export interface CutsceneStageProps {
  phase: CutsceneStagePhase;
  portalPos: { x: number; y: number };
  mascotPosRef: React.MutableRefObject<{ x: number; y: number }>;
  quip: string | null;
  onSkip: (e?: React.SyntheticEvent) => void;
}

interface RibbonPt {
  x: number;
  y: number;
  life: number;
}

interface PukeDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  isChunk: boolean;
  life: number;
  groundY: number;
}

interface PuddleRipple {
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
}

interface StinkWisp {
  x: number;
  y: number;
  vy: number;
  phase: number;
  life: number;
  maxLife: number;
}

interface PortalSpark {
  angle: number;
  radiusMul: number;
  speed: number;
  size: number;
  color: string;
}

export function MinigameCutsceneStage({
  phase,
  portalPos,
  mascotPosRef,
  quip,
  onSkip,
}: CutsceneStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<CutsceneStagePhase>(phase);
  const portalPosRef = useRef(portalPos);

  phaseRef.current = phase;
  portalPosRef.current = portalPos;

  useEffect(() => {
    if (phase === "none") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const ribbon: RibbonPt[] = [];
    const droplets: PukeDroplet[] = [];
    const ripples: PuddleRipple[] = [];
    const wisps: StinkWisp[] = [];
    const portalSparks: PortalSpark[] = Array.from({ length: 24 }, (_, idx) => ({
      angle: (idx / 24) * Math.PI * 2,
      radiusMul: 0.78 + Math.random() * 0.45,
      speed: (idx % 2 === 0 ? 1 : -1) * (1.8 + Math.random() * 2.2),
      size: 2.2 + Math.random() * 3.5,
      color: idx % 3 === 0 ? "#bef264" : idx % 2 === 0 ? "#4ade80" : "#a3e635",
    }));

    let portalScale = 0;
    let puddleSize = 0;
    let puddleAlpha = 0;
    let puddleAnchorX = 0;
    let puddleAnchorY = 0;
    let pukeEmitAcc = 0;
    let wispAcc = 0;
    let flashProgress = 0;
    let clock = 0;
    let lastNow = performance.now();
    let rafId = 0;

    const drawOrganicPortal = (
      cx: number,
      cy: number,
      scale: number,
      t: number,
      suctionIntensity: number
    ) => {
      if (scale <= 0.02) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      const rx = 56;
      const ry = 84;

      // 1. Ambient emerald-lime bloom
      const bloom = ctx.createRadialGradient(0, 0, 12, 0, 0, ry * 1.6);
      bloom.addColorStop(0, "rgba(163, 230, 53, 0.55)");
      bloom.addColorStop(0.48, "rgba(74, 222, 128, 0.28)");
      bloom.addColorStop(1, "rgba(34, 197, 94, 0)");
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.7, ry * 1.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Organic wobbly fluid silhouette (multi-harmonic sine oval)
      const traceBlob = (mulX: number, mulY: number, phaseOffset: number, wobbleAmp: number) => {
        ctx.beginPath();
        const steps = 48;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const wob =
            1 +
            Math.sin(a * 5 + t * 6.5 + phaseOffset) * wobbleAmp +
            Math.cos(a * 3 - t * 4.2) * (wobbleAmp * 0.7);
          const px = Math.cos(a) * rx * mulX * wob;
          const py = Math.sin(a) * ry * mulY * wob;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      // Outer bubbling neon-lime corona
      ctx.fillStyle = "#4ade80";
      ctx.shadowColor = "#4ade80";
      ctx.shadowBlur = 22;
      traceBlob(1.04, 1.04, 0, 0.065);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Mid chartreuse swirl layer
      ctx.fillStyle = "#a3e635";
      traceBlob(0.86, 0.88, 1.8, 0.075);
      ctx.fill();

      // Deep emerald vortex abyss
      const coreGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, ry * 0.76);
      coreGrad.addColorStop(0, "#ecfccb");
      coreGrad.addColorStop(0.26, "#4ade80");
      coreGrad.addColorStop(0.68, "#15803d");
      coreGrad.addColorStop(1, "#052e16");
      ctx.fillStyle = coreGrad;
      traceBlob(0.72, 0.74, 3.1, 0.055);
      ctx.fill();

      // Swirling spiral caustic arcs inside the portal
      ctx.save();
      ctx.strokeStyle = "rgba(236, 252, 203, 0.75)";
      ctx.lineCap = "round";
      for (let arm = 0; arm < 4; arm++) {
        ctx.beginPath();
        ctx.lineWidth = 2.6 - arm * 0.3;
        const baseA = t * 4.8 + (arm * Math.PI) / 2;
        for (let step = 0; step <= 18; step++) {
          const u = step / 18;
          const a = baseA + u * 2.7;
          const px = Math.cos(a) * rx * 0.62 * u;
          const py = Math.sin(a) * ry * 0.62 * u;
          if (step === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Orbiting plasma droplets peeling off the rim
      for (const sp of portalSparks) {
        const a = sp.angle + t * sp.speed;
        const sx = Math.cos(a) * rx * sp.radiusMul;
        const sy = Math.sin(a) * ry * sp.radiusMul;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sy, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Radial suction streaks when slurping ARIA into the portal
      if (suctionIntensity > 0) {
        ctx.strokeStyle = `rgba(190, 242, 100, ${0.65 * suctionIntensity})`;
        ctx.lineWidth = 2;
        for (let k = 0; k < 10; k++) {
          const ang = (k / 10) * Math.PI * 2 + t * 2.5;
          const rOut = 95 + ((t * 140 + k * 23) % 60);
          const rIn = Math.max(16, rOut - 42);
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * rOut, Math.sin(ang) * rOut);
          ctx.lineTo(Math.cos(ang) * rIn, Math.sin(ang) * rIn);
          ctx.stroke();
        }
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      clock += dt;

      const curPhase = phaseRef.current;
      const pPos = portalPosRef.current;
      const mPos = mascotPosRef.current;
      const mCenterX = mPos.x + 29;
      const mCenterY = mPos.y + 29;

      ctx.clearRect(0, 0, width, height);

      // ── 1. Portal Scale Envelope ─────────────────────────────────
      const portalWanted =
        curPhase === "warp_in_suction" ||
        curPhase === "warp_out_portal" ||
        curPhase === "warp_out_eject" ||
        curPhase === "warp_out_puke";

      const targetScale =
        curPhase === "warp_out_puke" ? 0.45 : portalWanted ? 1 : 0;
      const lerpSpeed = portalWanted ? 11 : 9;
      portalScale += (targetScale - portalScale) * Math.min(1, dt * lerpSpeed);

      if (portalScale > 0.02) {
        drawOrganicPortal(
          pPos.x,
          pPos.y,
          portalScale,
          clock,
          curPhase === "warp_in_suction" ? 1 : 0
        );
      }

      // ── 2. Warp-In Loop Thruster Ribbon ──────────────────────────
      if (curPhase === "warp_in_loop" || curPhase === "warp_in_suction") {
        ribbon.push({ x: mCenterX, y: mCenterY, life: 0.42 });
      }
      for (let i = ribbon.length - 1; i >= 0; i--) {
        ribbon[i].life -= dt;
        if (ribbon[i].life <= 0) ribbon.splice(i, 1);
      }
      if (ribbon.length > 1) {
        ctx.save();
        ctx.lineCap = "round";
        for (let i = 1; i < ribbon.length; i++) {
          const prev = ribbon[i - 1];
          const curr = ribbon[i];
          const alpha = Math.max(0, curr.life / 0.42);
          ctx.strokeStyle = i % 2 === 0 ? `rgba(251, 191, 36, ${alpha * 0.8})` : `rgba(196, 181, 253, ${alpha * 0.75})`;
          ctx.lineWidth = 2 + alpha * 7;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // ── 3. Warp-In Radial Star-Streak Flash ──────────────────────
      if (curPhase === "warp_in_flash") {
        flashProgress = Math.min(1, flashProgress + dt * 5.2);
        const cx = pPos.x;
        const cy = pPos.y;
        const maxR = Math.hypot(width, height);
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * flashProgress);
        grad.addColorStop(0, "rgba(254, 240, 138, 0.92)");
        grad.addColorStop(0.35, "rgba(139, 92, 246, 0.75)");
        grad.addColorStop(1, "rgba(3, 7, 18, 0.96)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      } else {
        flashProgress = 0;
      }

      // ── 4. Warp-Out Ejection Speed Lines & Dizzy Stars ───────────
      if (curPhase === "warp_out_eject") {
        ctx.save();
        ctx.strokeStyle = "rgba(190, 242, 100, 0.55)";
        ctx.lineWidth = 2.5;
        ctx.lineCap = "round";
        for (let k = 0; k < 5; k++) {
          const sy = mCenterY + (k - 2) * 14;
          const len = 36 + ((k * 19) % 32);
          ctx.beginPath();
          ctx.moveTo(mCenterX - 34, sy);
          ctx.lineTo(mCenterX - 34 - len, sy);
          ctx.stroke();
        }
        ctx.restore();
      }

      // ── 5. Upgraded Comedic Puke Fountain & Reactive Puddle ──────
      if (curPhase === "warp_out_puke") {
        // Determine spray direction so it never sprays off-screen
        const sprayDir = mCenterX > width * 0.72 ? -1 : 1;
        const mouthX = mCenterX + sprayDir * 14;
        const mouthY = mCenterY + 6;
        const groundY = Math.min(height - 32, mCenterY + 54);
        puddleAnchorX = mouthX + sprayDir * 44;
        puddleAnchorY = groundY;

        // Pulsing comic retch waves (2 strong heaves)
        const heavePulse = 0.55 + Math.max(0, Math.sin(clock * 11)) * 0.9;
        pukeEmitAcc += dt * 52 * heavePulse;
        while (pukeEmitAcc >= 1) {
          pukeEmitAcc -= 1;
          const isChunk = Math.random() < 0.24;
          const colors = isChunk
            ? ["#facc15", "#fde047", "#fb923c"]
            : ["#4ade80", "#a3e635", "#86efac", "#22c55e"];
          droplets.push({
            x: mouthX + (Math.random() - 0.5) * 4,
            y: mouthY + (Math.random() - 0.5) * 4,
            vx: sprayDir * (120 + Math.random() * 115),
            vy: -40 - Math.random() * 75,
            size: isChunk ? 3.5 + Math.random() * 3.5 : 3 + Math.random() * 4.5,
            color: colors[Math.floor(Math.random() * colors.length)],
            isChunk,
            life: 0.95,
            groundY: groundY + (Math.random() * 10 - 5),
          });
        }

        // Comic stink wisps rising from puddle
        wispAcc += dt * 4.5;
        if (wispAcc >= 1 && puddleSize > 16) {
          wispAcc = 0;
          wisps.push({
            x: puddleAnchorX + (Math.random() - 0.5) * 38,
            y: puddleAnchorY - 6,
            vy: -28 - Math.random() * 18,
            phase: Math.random() * Math.PI * 2,
            life: 0.85,
            maxLife: 0.85,
          });
        }

        puddleAlpha = Math.min(1, puddleAlpha + dt * 3.5);
      } else if (curPhase === "warp_out_recover") {
        puddleAlpha = Math.max(0, puddleAlpha - dt * 2.8);
      }

      // Update & draw puke droplets with gravity + splatter on puddle impact
      for (let i = droplets.length - 1; i >= 0; i--) {
        const d = droplets[i];
        d.life -= dt;
        d.vy += 580 * dt; // Gravity arc
        d.x += d.vx * dt;
        d.y += d.vy * dt;

        if (d.y >= d.groundY) {
          // Splash into puddle!
          puddleSize = Math.min(46, puddleSize + 1.15);
          if (Math.random() < 0.32) {
            ripples.push({
              r: 6,
              maxR: 28 + Math.random() * 18,
              life: 0.45,
              maxLife: 0.45,
            });
          }
          droplets.splice(i, 1);
          continue;
        }

        if (d.life <= 0) {
          droplets.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.fillStyle = d.color;
        ctx.shadowColor = d.color;
        ctx.shadowBlur = 7;
        if (d.isChunk) {
          ctx.translate(d.x, d.y);
          ctx.rotate(clock * 8 + i);
          ctx.fillRect(-d.size * 0.5, -d.size * 0.5, d.size, d.size);
        } else {
          ctx.beginPath();
          ctx.ellipse(d.x, d.y, d.size * 0.9, d.size * 0.65, Math.atan2(d.vy, d.vx), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw reactive organic splat puddle + ripples + rising comic wisps
      if (puddleSize > 2 && puddleAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = puddleAlpha;
        ctx.translate(puddleAnchorX, puddleAnchorY);

        // Concentric splash ripples
        for (let i = ripples.length - 1; i >= 0; i--) {
          const rp = ripples[i];
          rp.life -= dt;
          if (rp.life <= 0) {
            ripples.splice(i, 1);
            continue;
          }
          const prog = 1 - rp.life / rp.maxLife;
          rp.r = 8 + (rp.maxR - 8) * prog;
          ctx.strokeStyle = `rgba(163, 230, 53, ${(1 - prog) * 0.75})`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(0, 0, rp.r, rp.r * 0.42, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Organic bumpy puddle silhouette
        const drawPuddleBlob = (scaleX: number, scaleY: number, fill: string) => {
          ctx.fillStyle = fill;
          ctx.beginPath();
          const pts = 24;
          for (let k = 0; k <= pts; k++) {
            const a = (k / pts) * Math.PI * 2;
            const bump = 1 + Math.sin(a * 5 + 0.7) * 0.14 + Math.cos(a * 3) * 0.09;
            const px = Math.cos(a) * puddleSize * scaleX * bump;
            const py = Math.sin(a) * puddleSize * 0.4 * scaleY * bump;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        };

        ctx.shadowColor = "rgba(74, 222, 128, 0.75)";
        ctx.shadowBlur = 14;
        drawPuddleBlob(1.05, 1.05, "#22c55e");
        ctx.shadowBlur = 0;
        drawPuddleBlob(0.84, 0.82, "#4ade80");
        drawPuddleBlob(0.55, 0.52, "#a3e635");

        // Little golden comic chunks & specular gloss dots inside the puddle
        ctx.fillStyle = "#facc15";
        ctx.fillRect(-puddleSize * 0.3, -3, 5, 4);
        ctx.fillRect(puddleSize * 0.18, 1, 4, 4);
        ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
        ctx.beginPath();
        ctx.ellipse(-puddleSize * 0.18, -puddleSize * 0.12, 5, 2, -0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // Draw rising wavy stink wisps
      for (let i = wisps.length - 1; i >= 0; i--) {
        const w = wisps[i];
        w.life -= dt;
        w.y += w.vy * dt;
        if (w.life <= 0) {
          wisps.splice(i, 1);
          continue;
        }
        const alpha = (w.life / w.maxLife) * puddleAlpha * 0.75;
        ctx.save();
        ctx.strokeStyle = `rgba(163, 230, 53, ${alpha})`;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let s = 0; s <= 12; s++) {
          const wy = w.y - s * 2.2;
          const wx = w.x + Math.sin(s * 0.65 + clock * 7 + w.phase) * 4;
          if (s === 0) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Orbiting dizzy stars above ARIA during eject & puke
      if (curPhase === "warp_out_eject" || curPhase === "warp_out_puke") {
        ctx.save();
        for (let k = 0; k < 3; k++) {
          const ang = clock * 5.2 + (k * Math.PI * 2) / 3;
          const sx = mCenterX + Math.cos(ang) * 24;
          const sy = mCenterY - 34 + Math.sin(ang) * 8;
          ctx.fillStyle = k === 0 ? "#fbbf24" : "#bef264";
          ctx.beginPath();
          ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [phase, mascotPosRef]);

  if (phase === "none") return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const mPos = mascotPosRef.current;
  const quipLeft = Math.max(16, Math.min(vw - 332, mPos.x - 95));
  const quipTop = Math.max(16, Math.min(vh - 110, mPos.y - 84));

  return (
    <>
      {/* Full-Viewport Organic Portal & Puke Physics Canvas */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 pointer-events-none z-[99998]"
      />

      {/* Screen-Clamped Comic Quip Bubble */}
      {quip && (
        <div
          id="cutscene-dialogue-quip"
          data-testid="cutscene-dialogue-quip"
          className="fixed pointer-events-none z-[100004] will-change-transform animate-in zoom-in-75 duration-200"
          style={{ left: quipLeft, top: quipTop }}
        >
          <div className="relative rounded-xl bg-[#070b17]/[0.96] border border-lime-400/65 text-lime-200 shadow-[0_14px_36px_-8px_rgba(0,0,0,0.9),0_0_24px_rgba(74,222,128,0.28)] px-3.5 py-2.5 max-w-[316px]">
            <p className="font-sans text-[12.5px] leading-snug font-medium">
              {quip}
            </p>
          </div>
        </div>
      )}

      {/* Fullscreen Skip Capture with Quiet Unboxed Prompt */}
      <div
        className="fixed inset-0 z-[100001] cursor-pointer bg-transparent pointer-events-auto"
        onClick={onSkip}
        onTouchStart={onSkip}
      >
        <div className="absolute bottom-6 right-6 font-mono text-xs text-slate-300/90 bg-[#070b17]/85 border border-white/15 px-3 py-1.5 rounded-lg backdrop-blur-sm pointer-events-none select-none">
          Click or press any key to skip
        </div>
      </div>
    </>
  );
}

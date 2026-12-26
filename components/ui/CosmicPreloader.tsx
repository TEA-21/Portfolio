"use client";

import React, { useEffect, useRef, useState } from "react";
import { flightTelemetry } from "@/lib/flightTelemetry";
import { PixelAstronaut } from "./PixelAstronaut";

const HARD_TIMEOUT_MS = 5000;
const ORBIT_SPEED_LOADING = 2.75; // rad/s
const MIN_DISPLAY_MS = Math.ceil(((2 * Math.PI) / ORBIT_SPEED_LOADING) * 1000); // 1 full orbit (2285ms)

interface Star {
  angle: number;
  dist: number;
  prevDist: number;
  speed: number;
  size: number;
  alpha: number;
  twinklePhase: number;
  color: string;
}

interface DiskFilament {
  radius: number;
  angle: number;
  speed: number;
  arcLen: number;
  thickness: number;
  alpha: number;
  warmth: number; // 0 = violet/amber outer, 1 = hot white-gold inner
}

interface TrailNode {
  x: number;
  y: number;
  depth: number;
  age: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  depth: number;
  life: number;
  maxLife: number;
  size: number;
  gold: boolean;
}

const STAR_COLORS = ["#ffffff", "#fef3c7", "#fbbf24", "#c4b5fd", "#cbd5e1"];

const STAGE_W = 460;
const STAGE_H = 320;
const STAGE_CX = STAGE_W / 2;
const STAGE_CY = STAGE_H / 2;
const CORE_R = 54;
const DISK_TILT_RAD = (-11 * Math.PI) / 180;
const ORBIT_RX = 162;
const ORBIT_RY = 46;
const COS_TILT = Math.cos(DISK_TILT_RAD);
const SIN_TILT = Math.sin(DISK_TILT_RAD);

function getQuip(pct: number, ready: boolean): string {
  if (ready || pct >= 100) return "Entering orbit...";
  if (pct >= 78) return "Aligning photon rings...";
  if (pct >= 38) return "Bending spacetime...";
  return "Igniting accretion core...";
}

export function CosmicPreloader() {
  const [cosmicReady, setCosmicReady] = useState(false);
  const [solarReady, setSolarReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [isFullyReady, setIsFullyReady] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [ariaFlipX, setAriaFlipX] = useState(false);
  const [quip, setQuip] = useState("Igniting accretion core...");

  const starCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const backStageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frontStageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ariaWrapRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const progressTipRef = useRef<HTMLDivElement | null>(null);
  const progressPctRef = useRef<HTMLSpanElement | null>(null);

  const readyFlagsRef = useRef({ cosmic: false, solar: false, timedOut: false });
  const launchingRef = useRef(false);
  const fullyReadyRef = useRef(false);
  const lastFlipRef = useRef(false);
  const lastQuipRef = useRef("Igniting accretion core...");

  useEffect(() => {
    readyFlagsRef.current.cosmic = cosmicReady;
    readyFlagsRef.current.solar = solarReady;
    readyFlagsRef.current.timedOut = timedOut;
  }, [cosmicReady, solarReady, timedOut]);

  // Sync with real WebGL readiness signals + hard safety timeout
  useEffect(() => {
    if (flightTelemetry.cosmicBgReady) setCosmicReady(true);
    if (flightTelemetry.solarReady) setSolarReady(true);

    const onCosmic = () => setCosmicReady(true);
    const onSolar = () => setSolarReady(true);

    window.addEventListener("cosmic-bg-ready", onCosmic, { once: true });
    window.addEventListener("solar-system-ready", onSolar, { once: true });

    const safetyTimer = window.setTimeout(() => {
      setTimedOut(true);
    }, HARD_TIMEOUT_MS);

    return () => {
      window.removeEventListener("cosmic-bg-ready", onCosmic);
      window.removeEventListener("solar-system-ready", onSolar);
      window.clearTimeout(safetyTimer);
    };
  }, []);

  // Skip preloader only when reduced motion is preferred (SSR-safe)
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setIsDismissed(true);
    }
  }, []);

  // Lock page scroll while preloader curtain is active
  useEffect(() => {
    if (isDismissed) return;
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prevOverflow;
    };
  }, [isDismissed]);

  // Smooth cross-dissolve handoff into the live WebGL2 black hole once 100% ready
  useEffect(() => {
    if (!isFullyReady || isDismissed) return;
    const holdTimer = window.setTimeout(() => {
      launchingRef.current = true;
      setIsLaunching(true);
    }, 220);
    const unmountTimer = window.setTimeout(() => {
      setIsDismissed(true);
    }, 1080);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [isFullyReady, isDismissed]);

  // Single 60fps engine: volumetric relativistic black hole (back + front Canvas2D passes),
  // 3D elliptical ARIA orbit + dual-depth ion ribbon, parallax starfield, smooth 0->100% progress
  useEffect(() => {
    if (isDismissed) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const starCanvas = starCanvasRef.current;
    const backCanvas = backStageCanvasRef.current;
    const frontCanvas = frontStageCanvasRef.current;
    if (!starCanvas || !backCanvas || !frontCanvas) return;

    const starCtx = starCanvas.getContext("2d");
    const backCtx = backCanvas.getContext("2d");
    const frontCtx = frontCanvas.getContext("2d");
    if (!starCtx || !backCtx || !frontCtx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let vw = window.innerWidth;
    let vh = window.innerHeight;

    const sizeStarCanvas = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      starCanvas.width = Math.floor(vw * dpr);
      starCanvas.height = Math.floor(vh * dpr);
      starCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    sizeStarCanvas();
    window.addEventListener("resize", sizeStarCanvas);

    backCanvas.width = Math.floor(STAGE_W * dpr);
    backCanvas.height = Math.floor(STAGE_H * dpr);
    backCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    frontCanvas.width = Math.floor(STAGE_W * dpr);
    frontCanvas.height = Math.floor(STAGE_H * dpr);
    frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const maxR = Math.hypot(vw, vh) * 0.6;
    const stars: Star[] = Array.from({ length: 76 }, () => {
      const dist = 36 + Math.random() * maxR;
      return {
        angle: Math.random() * Math.PI * 2,
        dist,
        prevDist: dist,
        speed: 0.1 + Math.random() * 0.24,
        size: 0.65 + Math.random() * 1.25,
        alpha: 0.25 + Math.random() * 0.6,
        twinklePhase: Math.random() * Math.PI * 2,
        color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
      };
    });

    // Organic plasma filaments orbiting inside the tilted accretion disk
    const filaments: DiskFilament[] = Array.from({ length: 42 }, (_, idx) => {
      const t = idx / 41; // 0 = inner hot photon edge, 1 = outer cool dusty rim
      return {
        radius: CORE_R * 1.18 + t * 116 + (Math.random() - 0.5) * 10,
        angle: Math.random() * Math.PI * 2,
        speed: (1.55 - t * 0.95) * (0.85 + Math.random() * 0.3),
        arcLen: 0.45 + Math.random() * 1.15,
        thickness: 1.0 + (1 - t) * 2.4 + Math.random() * 1.4,
        alpha: (0.14 + (1 - t) * 0.34) * (0.7 + Math.random() * 0.5),
        warmth: Math.max(0, Math.min(1, 1 - t * 1.15 + (Math.random() - 0.5) * 0.2)),
      };
    });

    const trail: TrailNode[] = [];
    const sparks: Spark[] = [];

    const startTime = performance.now();
    let prevTime = startTime;
    let displayProgress = 0;
    let orbitAngle = 0.4;
    let warpFactor = 0;
    let rafId = 0;

    // Draw relativistic accretion plasma half-plane (isFront = false -> back half, true -> front half)
    const drawAccretionHalf = (ctx: CanvasRenderingContext2D, isFront: boolean) => {
      ctx.save();
      ctx.translate(STAGE_CX, STAGE_CY);
      ctx.rotate(DISK_TILT_RAD);

      // Clip to top half (behind event horizon) or bottom half (in front of event horizon)
      ctx.beginPath();
      if (isFront) {
        ctx.rect(-STAGE_W, 0, STAGE_W * 2, STAGE_H);
      } else {
        ctx.rect(-STAGE_W, -STAGE_H, STAGE_W * 2, STAGE_H);
      }
      ctx.clip();

      ctx.globalCompositeOperation = "lighter";

      // Soft volumetric plasma base sheet (foreshortened ellipse)
      ctx.save();
      ctx.scale(1, 0.24);
      const sheetGrad = ctx.createRadialGradient(-16, 0, CORE_R * 0.96, 0, 0, 185);
      sheetGrad.addColorStop(0, "rgba(255, 250, 235, 0.42)");
      sheetGrad.addColorStop(0.2, "rgba(251, 191, 36, 0.32)");
      sheetGrad.addColorStop(0.5, "rgba(180, 83, 9, 0.16)");
      sheetGrad.addColorStop(0.76, "rgba(109, 40, 217, 0.08)");
      sheetGrad.addColorStop(1, "rgba(3, 7, 18, 0)");
      ctx.fillStyle = sheetGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 185, 0, Math.PI * 2);
      ctx.fill();

      // Swirling relativistic plasma filaments with subtle Doppler beaming (brighter on left)
      for (let i = 0; i < filaments.length; i++) {
        const f = filaments[i];
        const midAngle = f.angle + f.arcLen * 0.5;
        const doppler = 0.68 + 0.52 * (-Math.cos(midAngle)); // left side brighter
        const a = Math.min(0.85, f.alpha * doppler * (isFront ? 1.05 : 0.82));

        let stroke: string;
        if (f.warmth > 0.72) {
          stroke = `rgba(255, 244, 214, ${a.toFixed(3)})`;
        } else if (f.warmth > 0.36) {
          stroke = `rgba(245, 158, 11, ${a.toFixed(3)})`;
        } else {
          stroke = `rgba(139, 92, 246, ${(a * 0.75).toFixed(3)})`;
        }

        ctx.beginPath();
        ctx.arc(0, 0, f.radius, f.angle, f.angle + f.arcLen);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = f.thickness * 3.1;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    };

    // Draw soft gravitational lensing halo + dark feathered event horizon shadow
    const drawBlackHoleCore = (ctx: CanvasRenderingContext2D, elapsed: number) => {
      ctx.save();
      ctx.translate(STAGE_CX, STAGE_CY);

      // 1. Soft upper & lower gravitational lensing arcs (additive golden-amber light)
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.rotate(DISK_TILT_RAD);

      const pulse = 0.92 + 0.08 * Math.sin(elapsed * 0.0022);

      // Upper lensed disk image
      const upperGrad = ctx.createRadialGradient(-6, -CORE_R * 0.2, CORE_R * 0.82, 0, 0, CORE_R * 1.72);
      upperGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
      upperGrad.addColorStop(0.46, `rgba(255, 244, 214, ${(0.36 * pulse).toFixed(3)})`);
      upperGrad.addColorStop(0.62, `rgba(245, 158, 11, ${(0.22 * pulse).toFixed(3)})`);
      upperGrad.addColorStop(0.82, `rgba(124, 58, 237, ${(0.08 * pulse).toFixed(3)})`);
      upperGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = upperGrad;
      ctx.beginPath();
      ctx.arc(0, 0, CORE_R * 1.72, Math.PI * 1.04, Math.PI * 1.96);
      ctx.fill();

      // Lower subtle lensed light echo
      const lowerGrad = ctx.createRadialGradient(-4, CORE_R * 0.15, CORE_R * 0.86, 0, 0, CORE_R * 1.45);
      lowerGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
      lowerGrad.addColorStop(0.55, `rgba(251, 191, 36, ${(0.18 * pulse).toFixed(3)})`);
      lowerGrad.addColorStop(0.8, `rgba(139, 92, 246, ${(0.07 * pulse).toFixed(3)})`);
      lowerGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = lowerGrad;
      ctx.beginPath();
      ctx.arc(0, 0, CORE_R * 1.45, Math.PI * 0.06, Math.PI * 0.94);
      ctx.fill();
      ctx.restore();

      // 2. Soft-feathered pitch-black event horizon (NO hard cartoon stroke)
      const shadowGrad = ctx.createRadialGradient(0, 0, CORE_R * 0.78, 0, 0, CORE_R * 1.08);
      shadowGrad.addColorStop(0, "rgba(2, 4, 10, 1)");
      shadowGrad.addColorStop(0.82, "rgba(2, 4, 10, 0.99)");
      shadowGrad.addColorStop(0.94, "rgba(2, 4, 10, 0.72)");
      shadowGrad.addColorStop(1, "rgba(2, 4, 10, 0)");
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(0, 0, CORE_R * 1.08, 0, Math.PI * 2);
      ctx.fill();

      // 3. Hairline optical photon ring (delicate, slightly warmer on left for Doppler realism)
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const ringGrad = ctx.createLinearGradient(-CORE_R, -12, CORE_R, 12);
      ringGrad.addColorStop(0, "rgba(255, 250, 235, 0.65)");
      ringGrad.addColorStop(0.5, "rgba(251, 191, 36, 0.34)");
      ringGrad.addColorStop(1, "rgba(196, 181, 253, 0.24)");
      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, CORE_R * 0.98, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    const drawAriaTrail = (ctx: CanvasRenderingContext2D, isFront: boolean) => {
      if (trail.length < 2) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        const segFront = (a.depth + b.depth) * 0.5 >= 0;
        if (segFront !== isFront) continue;

        const life = Math.max(0, 1 - b.age / 0.48);
        if (life <= 0) continue;

        const depthGlow = isFront ? 1 : 0.4;
        const width = (1.0 + life * 4.2) * (isFront ? 1 : 0.7);

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = `rgba(56, 189, 248, ${(life * 0.28 * depthGlow).toFixed(3)})`;
        ctx.lineWidth = width * 2.2;
        ctx.lineCap = "round";
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = `rgba(254, 240, 138, ${(life * 0.78 * depthGlow).toFixed(3)})`;
        ctx.lineWidth = width * 0.65;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        if ((s.depth >= 0) !== isFront) continue;
        const alpha = Math.max(0, 1 - s.life / s.maxLife) * (isFront ? 0.9 : 0.4);
        ctx.fillStyle = s.gold
          ? `rgba(251, 191, 36, ${alpha.toFixed(3)})`
          : `rgba(103, 232, 249, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;
      const elapsed = now - startTime;

      // 1. Smooth eased progress target
      const { cosmic, solar, timedOut: isTimedOut } = readyFlagsRef.current;
      const bothWebGLReady = (cosmic && solar) || isTimedOut;
      const minDone = elapsed >= MIN_DISPLAY_MS;

      let target = Math.min(86, (elapsed / MIN_DISPLAY_MS) * 86);
      if (cosmic && !solar) target = Math.max(target, 62);
      if (solar && !cosmic) target = Math.max(target, 56);
      if (bothWebGLReady && minDone) {
        target = 100;
      }

      const ease = target === 100 ? 9.5 : 5.2;
      displayProgress += (target - displayProgress) * Math.min(1, dt * ease);
      if (target === 100 && displayProgress > 99.4) {
        displayProgress = 100;
      }

      const pctInt = Math.round(displayProgress);
      if (progressFillRef.current) {
        progressFillRef.current.style.width = `${displayProgress.toFixed(2)}%`;
      }
      if (progressTipRef.current) {
        progressTipRef.current.style.left = `${displayProgress.toFixed(2)}%`;
      }
      if (progressPctRef.current) {
        progressPctRef.current.textContent = `${pctInt}%`;
      }

      const nextQuip = getQuip(pctInt, fullyReadyRef.current);
      if (nextQuip !== lastQuipRef.current) {
        lastQuipRef.current = nextQuip;
        setQuip(nextQuip);
      }

      if (displayProgress >= 100 && !fullyReadyRef.current) {
        fullyReadyRef.current = true;
        setIsFullyReady(true);
      }

      // 2. Parallax starfield + subtle radial warp streaks on handoff
      const cx = vw * 0.5;
      const cy = vh * 0.5;
      starCtx.clearRect(0, 0, vw, vh);

      if (launchingRef.current && !reducedMotion) {
        warpFactor = Math.min(1, warpFactor + dt * 2.2);
      }

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.prevDist = s.dist;

        if (!reducedMotion) {
          const boost = 1 + warpFactor * 16;
          s.dist += s.speed * boost * (dt * 60) * (0.45 + (s.dist / Math.max(maxR, 1)) * 1.25);
          if (s.dist > maxR + 40) {
            s.dist = 28 + Math.random() * 52;
            s.prevDist = s.dist;
            s.angle = Math.random() * Math.PI * 2;
          }
        }

        const x = cx + Math.cos(s.angle) * s.dist;
        const y = cy + Math.sin(s.angle) * s.dist;
        const twinkle = reducedMotion
          ? 0.85
          : 0.62 + 0.38 * Math.sin(elapsed * 0.0028 + s.twinklePhase);
        const alpha = s.alpha * twinkle;

        if (warpFactor > 0.05) {
          const tailDist = Math.max(12, s.prevDist - warpFactor * (12 + s.speed * 26));
          const tx = cx + Math.cos(s.angle) * tailDist;
          const ty = cy + Math.sin(s.angle) * tailDist;
          starCtx.beginPath();
          starCtx.moveTo(tx, ty);
          starCtx.lineTo(x, y);
          starCtx.strokeStyle = s.color;
          starCtx.globalAlpha = Math.min(0.9, alpha * (0.75 + warpFactor * 0.25));
          starCtx.lineWidth = s.size * (0.85 + warpFactor * 0.4);
          starCtx.lineCap = "round";
          starCtx.stroke();
        } else {
          starCtx.fillStyle = s.color;
          starCtx.globalAlpha = alpha;
          starCtx.beginPath();
          starCtx.arc(x, y, s.size, 0, Math.PI * 2);
          starCtx.fill();
        }
      }
      starCtx.globalAlpha = 1;

      // 3. Advance accretion plasma + ARIA 3D elliptical orbit
      if (!reducedMotion) {
        for (let i = 0; i < filaments.length; i++) {
          filaments[i].angle += filaments[i].speed * dt;
        }
        const orbitSpeed = launchingRef.current
          ? 4.6
          : fullyReadyRef.current
          ? 0.5
          : ORBIT_SPEED_LOADING;
        orbitAngle += dt * orbitSpeed;
      }

      const rawX = Math.cos(orbitAngle) * ORBIT_RX;
      const rawY = Math.sin(orbitAngle) * ORBIT_RY;
      const depth = Math.sin(orbitAngle);

      const rotX = rawX * COS_TILT - rawY * SIN_TILT;
      const rotY = rawX * SIN_TILT + rawY * COS_TILT;
      const ax = STAGE_CX + rotX;
      const ay = STAGE_CY + rotY;

      const vx =
        -Math.sin(orbitAngle) * ORBIT_RX * COS_TILT -
        Math.cos(orbitAngle) * ORBIT_RY * SIN_TILT;
      const facingLeft = vx < 0;
      if (facingLeft !== lastFlipRef.current && !fullyReadyRef.current) {
        lastFlipRef.current = facingLeft;
        setAriaFlipX(facingLeft);
      }

      const scale = 0.72 + (depth + 1) * 0.2;
      const opacity = launchingRef.current ? 0 : 0.56 + (depth + 1) * 0.22;
      const bankDeg = fullyReadyRef.current
        ? 0
        : Math.max(-16, Math.min(16, vx * 0.1));

      if (ariaWrapRef.current) {
        ariaWrapRef.current.style.transform = `translate3d(${ax.toFixed(1)}px, ${ay.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)}) rotate(${bankDeg.toFixed(1)}deg)`;
        ariaWrapRef.current.style.opacity = opacity.toFixed(3);
        ariaWrapRef.current.style.zIndex = depth >= 0 ? "35" : "15";
      }

      if (!reducedMotion) {
        trail.push({ x: ax, y: ay + 4, depth, age: 0 });
        for (let i = trail.length - 1; i >= 0; i--) {
          trail[i].age += dt;
          if (trail[i].age > 0.48) trail.splice(i, 1);
        }

        if (!fullyReadyRef.current && Math.random() < 0.6) {
          sparks.push({
            x: ax + (Math.random() - 0.5) * 6,
            y: ay + 4 + (Math.random() - 0.5) * 6,
            vx: -vx * 0.07 + (Math.random() - 0.5) * 22,
            vy: (Math.random() - 0.5) * 18,
            depth,
            life: 0,
            maxLife: 0.3 + Math.random() * 0.26,
            size: 0.9 + Math.random() * 1.2,
            gold: Math.random() > 0.42,
          });
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.life += dt;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          if (sp.life >= sp.maxLife) sparks.splice(i, 1);
        }
      }

      // 4. Composite volumetric black hole back & front passes
      backCtx.clearRect(0, 0, STAGE_W, STAGE_H);
      drawAccretionHalf(backCtx, false);
      drawAriaTrail(backCtx, false);

      frontCtx.clearRect(0, 0, STAGE_W, STAGE_H);
      drawBlackHoleCore(frontCtx, elapsed);
      drawAccretionHalf(frontCtx, true);
      drawAriaTrail(frontCtx, true);

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", sizeStarCanvas);
    };
  }, [isDismissed]);

  if (isDismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={isFullyReady ? "Observatory Online" : "Loading portfolio"}
      className={`fixed inset-0 z-[99999] flex items-center justify-center overflow-hidden bg-[#030712] transition-opacity duration-[850ms] ease-out ${
        isLaunching ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Full-viewport living parallax starfield & subtle warp streaks */}
      <canvas
        ref={starCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Restrained deep-space horizon glow dead-center */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[480px] w-[480px] rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.12)_0%,rgba(139,92,246,0.09)_38%,rgba(3,7,18,0)_72%)] blur-2xl"
      />

      {/* ── Dead-Center Volumetric Relativistic Black Hole + Orbiting ARIA ── */}
      {/* Aligned dead-center so it cross-dissolves seamlessly into the live WebGL2 black hole */}
      <div
        className={`relative z-10 flex items-center justify-center transition-transform duration-[850ms] ease-out will-change-transform ${
          isLaunching ? "scale-[1.12]" : "scale-100"
        }`}
        style={{ width: STAGE_W, height: STAGE_H }}
      >
        {/* Back accretion plasma + back ARIA ion trail */}
        <canvas
          ref={backStageCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 h-full w-full"
        />

        {/* Orbiting ARIA Cadet (flips zIndex 15 behind core / 35 in front of core) */}
        <div
          ref={ariaWrapRef}
          className="pointer-events-none absolute top-0 left-0 transition-opacity duration-300 will-change-transform"
          style={{
            zIndex: 35,
            transform: `translate3d(${STAGE_CX + ORBIT_RX}px, ${STAGE_CY}px, 0) translate(-50%, -50%)`,
          }}
        >
          <PixelAstronaut
            pose={isFullyReady ? "wave" : "thrust"}
            flipX={ariaFlipX}
            size={36}
          />
        </div>

        {/* Feathered event horizon + lensing arcs + front accretion plasma + front ARIA trail */}
        <canvas
          ref={frontStageCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        />
      </div>

      {/* ── Bottom-Anchored Kinetic Wordmark + Smooth Progress Rail ── */}
      <div
        className={`absolute bottom-[13vh] left-1/2 z-30 flex w-[280px] -translate-x-1/2 flex-col items-center gap-3 text-center transition-[opacity,transform] duration-500 ease-out ${
          isLaunching
            ? "opacity-0 translate-y-3"
            : "opacity-100 translate-y-0"
        }`}
      >
        <p className="animate-preloader-bloom animate-preloader-sheen whitespace-nowrap bg-gradient-to-r from-white/85 via-amber-200 to-white/85 bg-clip-text font-mono text-xs font-semibold uppercase tracking-[0.26em] pl-[0.26em] text-transparent select-none drop-shadow-[0_0_18px_rgba(251,191,36,0.24)]">
          Taanush Emmanuel Abraham
        </p>

        <div className="relative h-[2px] w-full rounded-full bg-white/[0.09]">
          <div
            ref={progressFillRef}
            className="h-full rounded-full bg-gradient-to-r from-nebula-violet via-starlight-gold to-white shadow-[0_0_10px_rgba(251,191,36,0.75)]"
            style={{ width: "0%" }}
          />
          <div
            ref={progressTipRef}
            className="pointer-events-none absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_#fbbf24,0_0_16px_#fbbf24]"
            style={{ left: "0%" }}
          />
        </div>

        <div className="flex w-full items-center justify-between font-mono text-[10px] uppercase tracking-[0.2em]">
          <span
            className={`transition-colors duration-300 ${
              isFullyReady ? "text-starlight-gold" : "text-slate-300/90"
            }`}
          >
            {quip}
          </span>
          <span ref={progressPctRef} className="tabular-nums text-slate-400">
            0%
          </span>
        </div>
      </div>
    </div>
  );
}

"use client";

/**
 * components/ui/CosmicFlightJourney.tsx
 *
 * Unified Single-Camera 3D Fly-Through Stage Orchestrator.
 * - Replaces stacked vertical webpage scrolling with a pinned 100vh 3D viewport
 *   flying along a continuous Z-axis corridor driven by a native 480vh scroll runway.
 * - Updates all floating stations (Hero @ z=0, Staggered Bio Copy @ z=-53 & Portrait @ z=-60,
 *   3D Solar System @ z=-105, Docked Footer) strictly via GPU compositor transforms & opacity
 *   inside one rAF loop with zero React re-renders on scroll.
 */

import React, { useEffect, useRef } from "react";
import { AboutMeHero } from "@/components/ui/AboutMeHero";
import { BioDetails } from "@/components/ui/BioDetails";
import { ProjectWebGraph } from "@/components/ui/ProjectWebGraph";
import { Footer } from "@/components/ui/Footer";
import { usePortfolioStore } from "@/lib/store";
import {
  flightTelemetry,
  stepFlightTelemetry,
  isFlightTelemetrySettled,
  scrollToFlightProgress,
  FLIGHT_STOPS,
} from "@/lib/flightTelemetry";

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Maps a station's relative Z distance into CSS perspective translation pixels
 * with a gentle flat reading dwell band around 0 so typography stays razor-sharp
 * at focal lock while sweeping smoothly forward/backward outside the band.
 */
function computeDwellTranslateZ(relZ: number, dwellHalfBand: number, pxPerUnit: number): number {
  if (relZ < -dwellHalfBand) {
    return (relZ + dwellHalfBand) * pxPerUnit;
  }
  if (relZ > dwellHalfBand) {
    return (relZ - dwellHalfBand) * pxPerUnit;
  }
  // Subtle micro-drift inside focal dwell so the scene stays alive without blurring text
  return relZ * (pxPerUnit * 0.14);
}

export function CosmicFlightJourney() {
  const isSolarTourActive = usePortfolioStore((s) => s.isSolarTourActive);
  const isSpeedRunActive = usePortfolioStore((s) => s.isSpeedRunActive);
  const isMinigameOpen = usePortfolioStore((s) => s.isMinigameOpen);
  const tourActiveRef = useRef(false);
  const minigameOpenRef = useRef(false);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    tourActiveRef.current = isSolarTourActive || isSpeedRunActive;
    wakeRef.current?.();
  }, [isSolarTourActive, isSpeedRunActive]);

  useEffect(() => {
    minigameOpenRef.current = isMinigameOpen;
    if (!isMinigameOpen) {
      wakeRef.current?.();
    }
  }, [isMinigameOpen]);

  const runwayRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const bioSectionRef = useRef<HTMLElement>(null);
  const bioCopyRef = useRef<HTMLDivElement>(null);
  const bioPortraitRef = useRef<HTMLDivElement>(null);
  const solarRef = useRef<HTMLElement>(null);
  const footerWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    flightTelemetry.isMounted = true;

    let rafId: number | null = null;
    let lastTime = performance.now();
    let cachedWidth = window.innerWidth || 1280;
    let cachedHeight = window.innerHeight || 720;

    const wakeLoop = () => {
      if (rafId === null && !document.hidden && !minigameOpenRef.current) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };
    wakeRef.current = wakeLoop;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    flightTelemetry.reducedMotion = reducedMotionQuery.matches;
    const handleMotionChange = (e: MediaQueryListEvent) => {
      flightTelemetry.reducedMotion = e.matches;
      wakeLoop();
    };
    reducedMotionQuery.addEventListener("change", handleMotionChange);

    const updateRawScroll = () => {
      cachedWidth = window.innerWidth || 1280;
      cachedHeight = window.innerHeight || 720;
      const maxScroll = Math.max(
        document.documentElement.scrollHeight - cachedHeight,
        1
      );
      flightTelemetry.rawProgress = clamp(window.scrollY / maxScroll, 0, 1);
      wakeLoop();
    };
    updateRawScroll();
    // Snap initial damped state to match restored scroll position on page reload
    flightTelemetry.progress = flightTelemetry.rawProgress;

    const handleMouseMove = (e: MouseEvent) => {
      flightTelemetry.targetPointerX = clamp((e.clientX / cachedWidth) * 2 - 1, -1, 1);
      flightTelemetry.targetPointerY = clamp((e.clientY / cachedHeight) * 2 - 1, -1, 1);
      wakeLoop();
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        const touch = e.touches[0];
        flightTelemetry.targetPointerX = clamp((touch.clientX / cachedWidth) * 2 - 1, -1, 1);
        flightTelemetry.targetPointerY = clamp((touch.clientY / cachedHeight) * 2 - 1, -1, 1);
        wakeLoop();
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        wakeLoop();
      }
    };

    const handleSummonBio = () => {
      if (flightTelemetry.rawProgress < 0.42 || flightTelemetry.rawProgress > 0.62) {
        scrollToFlightProgress(FLIGHT_STOPS.BIO_FOCUS, "smooth");
      }
    };

    window.addEventListener("scroll", updateRawScroll, { passive: true });
    window.addEventListener("resize", updateRawScroll, { passive: true });
    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("summon-mascot-to-bio", handleSummonBio);

    function tick(now: number) {
      rafId = null;
      if (document.hidden || minigameOpenRef.current) return;

      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      stepFlightTelemetry(dt);

      const p = flightTelemetry.progress;
      const camZ = flightTelemetry.cameraZ;
      const travel = -camZ; // 0 -> 105
      const px = flightTelemetry.pointerX;
      const py = flightTelemetry.pointerY;
      const bankX = flightTelemetry.bankX;
      const bankY = flightTelemetry.bankY;
      const reduced = flightTelemetry.reducedMotion;
      const isMobile = cachedWidth < 768;

      // ── 1. Station 1: Hero Floating Plane (z = 0) ─────────────────
      const heroEl = heroRef.current;
      if (heroEl) {
        if (reduced) {
          const heroOpacity = 1 - smoothstep(0.05, 0.22, p);
          heroEl.style.opacity = heroOpacity.toFixed(4);
          heroEl.style.transform = "translate3d(0px, 0px, 0px)";
          heroEl.style.visibility = heroOpacity > 0.01 ? "visible" : "hidden";
          heroEl.style.pointerEvents = heroOpacity > 0.35 ? "auto" : "none";
        } else {
          // Camera flies straight down the centerline through the Hero name into the black hole behind it
          const heroOpacity = 1 - smoothstep(5.5, 16.5, travel);
          const zPx = travel * (isMobile ? 38 : 54);
          const yPx = -py * 10 + bankY * 9;
          const xPx = -px * 14 + bankX * 16;
          const rotY = px * 2.2;
          const rotX = -py * 1.7;

          heroEl.style.opacity = heroOpacity.toFixed(4);
          heroEl.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, ${zPx.toFixed(1)}px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
          heroEl.style.visibility = heroOpacity > 0.01 ? "visible" : "hidden";
          heroEl.style.pointerEvents = heroOpacity > 0.35 ? "auto" : "none";
        }
      }

      // ── 2. Station 2: Staggered 3D Bio & Orbital Portrait Planes ──
      // Copy sits at z = -53; Portrait lens sits deeper at z = -58.5 for true 3D depth separation
      const bioSectionEl = bioSectionRef.current;
      const bioCopyEl = bioCopyRef.current;
      const bioPortraitEl = bioPortraitRef.current;

      if (bioSectionEl && bioCopyEl && bioPortraitEl) {
        if (reduced) {
          const bioOp = smoothstep(0.30, 0.42, p) * (1 - smoothstep(0.60, 0.72, p));
          bioSectionEl.style.opacity = bioOp.toFixed(4);
          bioSectionEl.style.visibility = bioOp > 0.01 ? "visible" : "hidden";
          bioSectionEl.style.pointerEvents = bioOp > 0.35 ? "auto" : "none";
          bioCopyEl.style.opacity = "1";
          bioCopyEl.style.transform = "translate3d(0px, 0px, 0px)";
          bioPortraitEl.style.opacity = "1";
          bioPortraitEl.style.transform = "translate3d(0px, 0px, 0px)";
        } else {
          const relCopy = travel - 53.0;
          const relPortrait = travel - 57.0;

          const copyOpacity =
            smoothstep(34.0, 47.5, travel) * (1 - smoothstep(58.5, 70.5, travel));
          const portraitOpacity =
            smoothstep(36.5, 50.0, travel) * (1 - smoothstep(61.5, 73.5, travel));

          const maxBioOp = Math.max(copyOpacity, portraitOpacity);
          bioSectionEl.style.opacity = "1";
          bioSectionEl.style.visibility = maxBioOp > 0.01 ? "visible" : "hidden";
          bioSectionEl.style.pointerEvents = maxBioOp > 0.35 ? "auto" : "none";

          // Viewport-aware 3D separation so narrow/split-screen layouts never collide or clip
          const vw = cachedWidth;
          const isStacked = vw < 768;
          const vwScale = clamp(vw / 1440, 0.42, 1.0);

          // Left Narrative Plane (z = -53)
          const copyZPx = computeDwellTranslateZ(relCopy, 3.0, isStacked ? 18 : 32 * vwScale);
          const copyExitProgress = Math.max(relCopy - 3.0, 0);
          const copyEntryShift = Math.min(relCopy + 3.0, 0) * (isStacked ? 0 : 2.6 * vwScale);
          const copyX = isStacked
            ? -px * 8 + bankX * 8
            : copyExitProgress * (-10.5 * vwScale) + copyEntryShift - px * 11 + bankX * 13;
          const copyY = isStacked
            ? copyExitProgress * 5.0 - py * 6 + bankY * 6
            : -py * 8 + bankY * 8;
          const copyRotY = isStacked ? 0 : px * 1.8 + clamp(relCopy * 0.2, -3.5, 5.5);
          const copyRotX = isStacked ? 0 : -py * 1.3;

          bioCopyEl.style.opacity = copyOpacity.toFixed(4);
          bioCopyEl.style.transform = `translate3d(${copyX.toFixed(1)}px, ${copyY.toFixed(1)}px, ${copyZPx.toFixed(1)}px) rotateX(${copyRotX.toFixed(2)}deg) rotateY(${copyRotY.toFixed(2)}deg)`;

          // Right Orbital Portrait Plane (z = -60, deeper parallax & later fly-past)
          const portZPx = computeDwellTranslateZ(relPortrait, 3.2, isStacked ? 20 : 34 * vwScale);
          const portExitProgress = Math.max(relPortrait - 3.2, 0);
          const portEntryShift = Math.min(relPortrait + 3.2, 0) * (isStacked ? 0 : -3.0 * vwScale);
          const portX = isStacked
            ? -px * 14 + bankX * 12
            : portExitProgress * (12.0 * vwScale) + portEntryShift - px * 22 + bankX * 20;
          const portY = isStacked
            ? portExitProgress * -6.5 - py * 10 + bankY * 9
            : -py * 14 + bankY * 11;
          const portRotY = isStacked ? 0 : px * 2.6 - clamp(relPortrait * 0.22, -4.5, 6.5);
          const portRotX = isStacked ? 0 : -py * 1.8;

          bioPortraitEl.style.opacity = portraitOpacity.toFixed(4);
          bioPortraitEl.style.transform = `translate3d(${portX.toFixed(1)}px, ${portY.toFixed(1)}px, ${portZPx.toFixed(1)}px) rotateX(${portRotX.toFixed(2)}deg) rotateY(${portRotY.toFixed(2)}deg)`;
        }
      }

      // ── 3. Station 3: Approaching 3D Planetary Solar System (z = -105) ──
      const solarEl = solarRef.current;
      if (solarEl) {
        const solarOp = tourActiveRef.current
          ? 1
          : smoothstep(0.64, 0.78, p);
        const solarScale = reduced ? 1 : 0.96 + 0.04 * smoothstep(0.64, 0.86, p);

        solarEl.style.opacity = solarOp.toFixed(4);
        solarEl.style.transform = solarScale >= 0.999 ? "none" : `scale(${solarScale.toFixed(4)})`;
        solarEl.style.visibility = solarOp > 0.01 ? "visible" : "hidden";
        solarEl.style.pointerEvents = solarOp > 0.55 ? "auto" : "none";
      }

      // ── 4. Minimalist Hairline Footer Docked at Arrival ───────────
      const footerEl = footerWrapperRef.current;
      if (footerEl) {
        const footerOp = smoothstep(0.90, 0.98, p);
        const footerY = reduced ? 0 : (1 - footerOp) * 28;
        footerEl.style.opacity = footerOp.toFixed(4);
        footerEl.style.transform = `translate3d(0px, ${footerY.toFixed(1)}px, 0px)`;
        footerEl.style.visibility = footerOp > 0.01 ? "visible" : "hidden";
        footerEl.style.pointerEvents = footerOp > 0.5 ? "auto" : "none";
      }
      if (!isFlightTelemetrySettled()) {
        rafId = requestAnimationFrame(tick);
      }
    }

    wakeLoop();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      wakeRef.current = null;
      flightTelemetry.isMounted = false;
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      window.removeEventListener("scroll", updateRawScroll);
      window.removeEventListener("resize", updateRawScroll);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("touchmove", handleTouchMove);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("summon-mascot-to-bio", handleSummonBio);
    };
  }, []);

  return (
    <main className="relative w-full">
      {/* Native Scroll Runway (480vh): drives the single 3D camera smoothly from z = 0 -> -105 */}
      <div
        ref={runwayRef}
        aria-hidden="true"
        className="w-full h-[480vh] pointer-events-none select-none"
      />

      {/* Pinned 100vh 3D Camera Viewport Lens (z-10 strictly above CosmicBackground & vignette) */}
      <div className="fixed inset-0 h-screen w-full overflow-hidden z-10">
        {/* Station 3: Live Three.js 3D Planetary Solar System (Behind foreground fly-past stations) */}
        <div className="absolute inset-0 z-[1]">
          <ProjectWebGraph ref={solarRef} />
        </div>

        {/* True CSS-3D Perspective Camera Stage for Floating Stations 1 & 2 */}
        <div
          className="absolute inset-0 z-[2] pointer-events-none"
          style={{
            perspective: "1100px",
            perspectiveOrigin: "50% 50%",
            transformStyle: "preserve-3d",
          }}
        >
          {/* Station 1: Hero Floating Plane (z = 0) */}
          <AboutMeHero ref={heroRef} />

          {/* Station 2: Staggered 3D Bio Narrative (z = -53) & Orbital Portrait Lens (z = -60) */}
          <BioDetails
            ref={bioSectionRef}
            copyPlaneRef={bioCopyRef}
            portraitPlaneRef={bioPortraitRef}
          />
        </div>

        {/* Quiet Minimalist Footer Docked Along Bottom Edge Upon Arrival */}
        <div
          ref={footerWrapperRef}
          className="absolute inset-x-0 bottom-0 z-[3] will-change-transform"
          style={{ opacity: 0, visibility: "hidden", pointerEvents: "none" }}
        >
          <Footer />
        </div>
      </div>
    </main>
  );
}

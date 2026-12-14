"use client";

/**
 * components/ui/ProjectWebGraph.tsx
 *
 * Station 3 (z = -105) of the Single-Camera 3D Fly-Through Journey.
 * - Full-viewport live Three.js 3D Planetary Solar System rushing smoothly out of deep space
 *   on the exact same Z-axis camera trajectory as the WebGL2 starfield and CSS-3D stations.
 * - Single refined top-right Pilot Mode toggle hands off cleanly to OrbitControls (Esc detaches).
 * - Automatically glides the flight runway to Station 3 whenever ARIA Cadet triggers
 *   360° Solar Tour, Speed Run, or project inspection from anywhere in the journey.
 */

import React, { useState, useMemo, useEffect, useCallback, useRef, forwardRef } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Compass, Orbit } from "lucide-react";
import { ALL_PROJECTS } from "@/lib/projects";
import { playHoverSound, playSelectSound, playTransitionSound } from "@/lib/audio";
import { usePortfolioStore } from "@/lib/store";
import {
  flightTelemetry,
  getSolarApproachProgress,
  scrollToFlightProgress,
  FLIGHT_STOPS,
} from "@/lib/flightTelemetry";
import { ProjectDossierModal } from "./ProjectDossierModal";

const PlanetarySolarSystem = dynamic(
  () => import("@/components/canvas/PlanetarySolarSystem").then((mod) => mod.PlanetarySolarSystem),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex flex-col items-center justify-center gap-4 bg-transparent font-mono text-nebula-violet">
        <div className="relative w-14 h-14 flex items-center justify-center">
          <div className="w-14 h-14 border border-nebula-violet/30 rounded-full animate-ping" />
          <div className="absolute w-10 h-10 border-2 border-nebula-violet border-t-transparent rounded-full animate-spin" />
          <div className="w-2.5 h-2.5 bg-starlight-gold rounded-full" />
        </div>
        <div className="text-center">
          <p className="text-xs uppercase tracking-[0.26em] font-bold text-nebula-lavender">
            Initializing 3D Observatory
          </p>
          <p className="text-[11px] text-slate-400 tracking-wider mt-1">
            5 Technical Domains · 12 Repositories
          </p>
        </div>
      </div>
    ),
  }
);

export const ProjectWebGraph = forwardRef<HTMLElement>(function ProjectWebGraph(_props, ref) {
  const selectedProjectId = usePortfolioStore((s) => s.selectedProjectId);
  const setSelectedProjectId = usePortfolioStore((s) => s.setSelectedProjectId);
  const isSolarTourActive = usePortfolioStore((s) => s.isSolarTourActive);
  const isSpeedRunActive = usePortfolioStore((s) => s.isSpeedRunActive);
  const speedRunStepIndex = usePortfolioStore((s) => s.speedRunStepIndex);
  const speedRunProjects = usePortfolioStore((s) => s.speedRunProjects);
  const nextSpeedRunStep = usePortfolioStore((s) => s.nextSpeedRunStep);
  const endSpeedRunTour = usePortfolioStore((s) => s.endSpeedRunTour);

  const [isControlsEngaged, setIsControlsEngaged] = useState<boolean>(false);
  const [isCanvasInView, setIsCanvasInView] = useState<boolean>(false);

  const approachProgressRef = useRef<number>(0);
  const isEngaged = isControlsEngaged || isSolarTourActive || isSpeedRunActive;

  // Keep Three.js GPU frameloop paused until approaching Station 3, and detach Pilot Mode if scrolling back up
  useEffect(() => {
    let rafId: number;
    let lastInView = false;

    const syncFlightPresence = () => {
      rafId = requestAnimationFrame(syncFlightPresence);
      const p = flightTelemetry.progress;
      const inApproachZone = p > 0.56 || flightTelemetry.rawProgress > 0.56;
      approachProgressRef.current = getSolarApproachProgress(p);

      if (inApproachZone !== lastInView) {
        lastInView = inApproachZone;
        setIsCanvasInView(inApproachZone);
      }

      if (p < 0.72 && isControlsEngaged && !selectedProjectId) {
        setIsControlsEngaged(false);
      }
    };

    rafId = requestAnimationFrame(syncFlightPresence);
    return () => cancelAnimationFrame(rafId);
  }, [isControlsEngaged, selectedProjectId]);

  // Auto-fly straight to the Solar System whenever ARIA Cadet launches a tour, speed run, or project focus
  useEffect(() => {
    if (isSolarTourActive || isSpeedRunActive) {
      if (flightTelemetry.rawProgress < 0.88) {
        scrollToFlightProgress(FLIGHT_STOPS.SOLAR_ARRIVAL, "smooth");
      }
    }
  }, [isSolarTourActive, isSpeedRunActive]);

  const selectedProject = useMemo(() => {
    if (!selectedProjectId) return null;
    return ALL_PROJECTS.find((p) => p.id === selectedProjectId) || null;
  }, [selectedProjectId]);

  const handleCloseModal = useCallback(() => {
    playSelectSound();
    setSelectedProjectId(null);
    if (isSpeedRunActive) {
      endSpeedRunTour();
    }
  }, [isSpeedRunActive, setSelectedProjectId, endSpeedRunTour]);

  const handleEngageControls = useCallback(() => {
    if (isControlsEngaged) return;
    playSelectSound();
    setIsControlsEngaged(true);
    window.dispatchEvent(
      new CustomEvent("mascot-inspect-component", {
        detail: {
          text: "Entering Galactic Supernova Project Core! Choose an orbit to inspect.",
          force: true,
        },
      })
    );
  }, [isControlsEngaged]);

  const handleDetachControls = useCallback(() => {
    if (!isControlsEngaged) return;
    playSelectSound();
    setIsControlsEngaged(false);
  }, [isControlsEngaged]);

  // Global Escape key listener: dismisses open modal first, else detaches pilot controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedProjectId) {
          handleCloseModal();
        } else if (isControlsEngaged) {
          handleDetachControls();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedProjectId, isControlsEngaged, handleCloseModal, handleDetachControls]);

  return (
    <section
      ref={ref}
      id="interactive-project-web"
      data-mascot-interest="projects"
      className="absolute inset-0 w-full h-full bg-transparent overflow-hidden select-none will-change-transform"
      style={{ opacity: 0, visibility: "hidden", pointerEvents: "none" }}
    >
      {/* ── Full-Bleed Unobstructed 3D Solar System Canvas ── */}
      <div
        className={`absolute inset-0 w-full h-full ${
          isEngaged ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        <PlanetarySolarSystem
          onSelectProject={(id) => {
            playSelectSound();
            playTransitionSound();
            setSelectedProjectId(id);
          }}
          isInteractive={isEngaged}
          isInView={isCanvasInView || isSolarTourActive || isSpeedRunActive}
          approachProgressRef={approachProgressRef}
        />
      </div>

      {/* ── Soft Top Atmospheric Scrim for Legible Header Chrome ── */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-36 z-[15] bg-gradient-to-b from-[#030712]/85 via-[#030712]/35 to-transparent"
      />

      {/* ── Editorial Top Observatory Bar: Title & Precision Guided/Pilot Mode Toggle ── */}
      <div className="relative z-20 pointer-events-none w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 pt-7 sm:pt-9 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] uppercase tracking-[0.24em] text-nebula-lavender drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            <span>03 · Orbital Observatory</span>
            <span aria-hidden="true" className="text-slate-600 hidden sm:inline">
              ·
            </span>
            <span className="text-slate-400 tracking-[0.18em] hidden sm:inline">
              5 Domains · 12 Repos
            </span>
          </div>
          <h2 className="font-mono text-[clamp(1.35rem,2.5vw,2.25rem)] font-bold tracking-tight text-white leading-[1.1] drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)]">
            Featured Systems
          </h2>
        </div>

        {/* Precision Fixed-Geometry Guided / Pilot Segmented Toggle */}
        {!isSolarTourActive && !isSpeedRunActive && (
          <div className="pointer-events-auto flex flex-col items-start sm:items-end gap-2 shrink-0">
            <div
              role="group"
              aria-label="Observatory flight mode"
              className="relative inline-grid grid-cols-2 items-center p-1 rounded-xl border border-white/[0.12] bg-[#050814]/82 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.55)]"
            >
              {/* Sliding Active Rail Thumb (Zero layout jump between modes) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-lg border transition-all duration-200 ease-out ${
                  isControlsEngaged
                    ? "translate-x-full bg-nebula-violet/25 border-nebula-violet/60 shadow-[0_0_18px_rgba(139,92,246,0.28)]"
                    : "translate-x-0 bg-white/[0.10] border-white/[0.16]"
                }`}
              />

              <button
                type="button"
                aria-pressed={!isControlsEngaged}
                onClick={handleDetachControls}
                onMouseEnter={() => {
                  if (isControlsEngaged) playHoverSound();
                }}
                className={`relative z-10 inline-flex items-center justify-center gap-2 min-w-[96px] sm:min-w-[104px] h-9 px-3 rounded-lg font-mono text-xs font-medium tracking-wide transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                  !isControlsEngaged
                    ? "text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Guided</span>
              </button>

              <button
                type="button"
                aria-pressed={isControlsEngaged}
                onClick={handleEngageControls}
                onMouseEnter={() => {
                  if (!isControlsEngaged) playHoverSound();
                }}
                className={`relative z-10 inline-flex items-center justify-center gap-2 min-w-[96px] sm:min-w-[104px] h-9 px-3 rounded-lg font-mono text-xs font-medium tracking-wide transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-starlight-gold/75 ${
                  isControlsEngaged
                    ? "text-white"
                    : "text-slate-400 hover:text-nebula-lavender"
                }`}
              >
                <Orbit
                  className={`w-3.5 h-3.5 shrink-0 transition-colors duration-200 ${
                    isControlsEngaged ? "text-starlight-gold" : ""
                  }`}
                  aria-hidden="true"
                />
                <span>Pilot</span>
              </button>
            </div>

            {/* Quiet Contextual Control Readout Directly Anchored to Mode Switch */}
            <div className="pointer-events-none flex items-center gap-1.5 font-mono text-[10.5px] tracking-wide text-slate-400 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
              {isControlsEngaged ? (
                <>
                  <span className="text-slate-300">Drag to orbit</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-300">Click moon to inspect</span>
                  <span aria-hidden="true" className="text-slate-600 hidden sm:inline">
                    ·
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 text-slate-400">
                    <kbd className="px-1.5 py-0.5 rounded bg-white/[0.08] border border-white/[0.14] text-[9.5px] leading-none text-slate-200">
                      Esc
                    </kbd>
                    <span>exit</span>
                  </span>
                </>
              ) : (
                <span>Switch to Pilot to orbit &amp; inspect</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Editorial Dark Dossier Split-Pane Project Modal (Portaled to body for z-50 stacking) */}
      {selectedProject &&
        typeof document !== "undefined" &&
        createPortal(
          <ProjectDossierModal
            project={selectedProject}
            onClose={handleCloseModal}
            onSelectProject={(id) => setSelectedProjectId(id)}
            isSpeedRunActive={isSpeedRunActive}
            speedRunStepIndex={speedRunStepIndex}
            speedRunTotal={speedRunProjects.length}
            onNextSpeedRunStep={() => {
              playSelectSound();
              playTransitionSound();
              nextSpeedRunStep();
            }}
            onFinishSpeedRun={() => {
              playSelectSound();
              playTransitionSound();
              setSelectedProjectId(null);
              endSpeedRunTour();
              window.dispatchEvent(new CustomEvent("tour-finished"));
            }}
          />,
          document.body
        )}
    </section>
  );
});

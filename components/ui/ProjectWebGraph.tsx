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
        className="pointer-events-none absolute inset-x-0 top-0 h-32 z-[15] bg-gradient-to-b from-[#030712]/80 via-[#030712]/30 to-transparent"
      />

      {/* ── Editorial Top Observatory Bar: Clean Title & Flat Architectural Mode Tabs ── */}
      <div className="relative z-20 pointer-events-none w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 pt-6 sm:pt-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-sans text-[clamp(1.35rem,2.4vw,2.1rem)] font-semibold tracking-tight text-white leading-tight drop-shadow-[0_2px_14px_rgba(0,0,0,0.95)]">
            Featured Systems
          </h2>
          <p className="font-mono text-[11px] tracking-wide text-slate-400 drop-shadow-[0_1px_8px_rgba(0,0,0,0.95)]">
            Five technical domains · Twelve repositories
          </p>
        </div>

        {/* Flat Architectural Underline Tab Rail (Zero outer pill, zero backdrop-blur) */}
        {!isSolarTourActive && !isSpeedRunActive && (
          <div className="pointer-events-auto flex flex-col items-start sm:items-end gap-1.5 shrink-0">
            <div
              role="group"
              aria-label="Observatory flight mode"
              className="relative inline-grid grid-cols-2 items-center border-b border-white/15"
            >
              {/* Crisp 2px Sliding Bottom Indicator */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute bottom-[-1px] left-0 w-1/2 h-[2px] transition-all duration-200 ease-out ${
                  isControlsEngaged
                    ? "translate-x-full bg-starlight-gold shadow-[0_0_10px_rgba(251,191,36,0.45)]"
                    : "translate-x-0 bg-white"
                }`}
              />

              <button
                type="button"
                aria-pressed={!isControlsEngaged}
                onClick={handleDetachControls}
                onMouseEnter={() => {
                  if (isControlsEngaged) playHoverSound();
                }}
                className={`relative z-10 inline-flex items-center justify-center min-w-[84px] min-h-[40px] px-4 font-mono text-xs font-medium tracking-wide transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                  !isControlsEngaged
                    ? "text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Guided
              </button>

              <button
                type="button"
                aria-pressed={isControlsEngaged}
                onClick={handleEngageControls}
                onMouseEnter={() => {
                  if (!isControlsEngaged) playHoverSound();
                }}
                className={`relative z-10 inline-flex items-center justify-center min-w-[84px] min-h-[40px] px-4 font-mono text-xs font-medium tracking-wide transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-starlight-gold/75 ${
                  isControlsEngaged
                    ? "text-starlight-gold"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Pilot
              </button>
            </div>

            {isControlsEngaged && (
              <div className="flex items-center gap-2 font-mono text-[10.5px] tracking-wide text-slate-300/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] whitespace-nowrap">
                <span>Drag to orbit · Click a moon</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleDetachControls}
                  className="text-slate-400 hover:text-white underline underline-offset-4 decoration-white/25 hover:decoration-white/70 transition-colors cursor-pointer"
                >
                  Esc
                </button>
              </div>
            )}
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

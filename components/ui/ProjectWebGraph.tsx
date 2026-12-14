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
  }, []);

  const handleDetachControls = useCallback(() => {
    playSelectSound();
    setIsControlsEngaged(false);
  }, []);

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

      {/* ── Quiet Top-Left Observatory Header & Top-Right Single Pilot Mode Control ── */}
      <div className="relative z-20 pointer-events-none w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 pt-8 sm:pt-10 flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="font-mono text-[11px] uppercase tracking-[0.24em] text-nebula-lavender drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
            03 · Orbital Observatory · 12 Repositories
          </span>
          <h2 className="font-mono text-2xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.95)]">
            FEATURED SYSTEMS
          </h2>
        </div>

        {/* Single Refined Pilot Mode Action */}
        {!isSolarTourActive && !isSpeedRunActive && (
          <div className="pointer-events-auto shrink-0 pt-1">
            {!isEngaged ? (
              <button
                type="button"
                onClick={handleEngageControls}
                onMouseEnter={() => playHoverSound()}
                className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg border border-nebula-violet/60 bg-[#050814]/85 font-mono text-xs font-semibold tracking-wider uppercase text-nebula-lavender hover:text-white hover:border-starlight-gold/75 hover:bg-[#0d1326]/95 shadow-[0_0_24px_rgba(139,92,246,0.28)] transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-starlight-gold/75 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Pilot Mode</span>
                <span aria-hidden="true" className="text-starlight-gold">
                  →
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDetachControls}
                onMouseEnter={() => playHoverSound()}
                title="Return to Guided Flight View (Escape)"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/25 bg-[#050814]/90 font-mono text-xs font-semibold tracking-wider text-slate-200 hover:text-white hover:border-rose-400/70 hover:bg-rose-950/60 shadow-[0_4px_20px_rgba(0,0,0,0.65)] transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>PILOT MODE</span>
                <span aria-hidden="true" className="text-slate-500">
                  |
                </span>
                <span className="text-rose-400">Detach (Esc)</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Subtle Non-Blocking Interaction Hint Positioned Cleanly Above Docked Footer */}
      {!isEngaged && (
        <div className="pointer-events-none absolute bottom-20 sm:bottom-[4.75rem] left-1/2 -translate-x-1/2 z-20">
          <span className="font-mono text-[10px] sm:text-[11px] tracking-[0.2em] uppercase text-slate-400/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] whitespace-nowrap">
            Enable Pilot Mode to orbit 3D planets &amp; inspect repositories
          </span>
        </div>
      )}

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

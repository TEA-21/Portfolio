"use client";

/**
 * components/ui/ProjectWebGraph.tsx
 *
 * 3D Hierarchical Solar System Orbit Engine & Editorial Project Dossier Host.
 * - Level 1 (Galactic Core): Convective Supernova Star at [0, 0, 0].
 * - Level 2 (Topic Stars): 5 Technical Domains orbiting on 3D tracks.
 * - Level 3 (Project Moons): 12 repositories revolving around their topic stars.
 * - Viewport-aware WebGL pausing via IntersectionObserver.
 * - Clicking any moon opens the split-pane editorial ProjectDossierModal.
 */

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { ALL_PROJECTS } from "@/lib/projects";
import { playHoverSound, playSelectSound, playTransitionSound } from "@/lib/audio";
import { usePortfolioStore } from "@/lib/store";
import { ProjectDossierModal } from "./ProjectDossierModal";

// Dynamically import Three.js 3D Solar System to guarantee zero SSR hydration mismatches
const PlanetarySolarSystem = dynamic(
  () => import("@/components/canvas/PlanetarySolarSystem").then((mod) => mod.PlanetarySolarSystem),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex flex-col items-center justify-center gap-4 bg-void-black font-mono text-nebula-violet">
        <div className="relative w-16 h-16 flex items-center justify-center">
          <div className="w-16 h-16 border-2 border-nebula-violet/20 rounded-full animate-ping" />
          <div className="absolute w-12 h-12 border-2 border-nebula-violet border-t-transparent rounded-full animate-spin" />
          <div className="w-3 h-3 bg-starlight-gold rounded-full" />
        </div>
        <div className="text-center">
          <p className="text-xs uppercase tracking-[0.3em] font-bold text-nebula-lavender">
            Initializing 3D Orbit Engine
          </p>
          <p className="text-[10px] text-slate-400 tracking-wider mt-1">
            Mapping 5 Technical Domains &amp; 12 Repositories
          </p>
        </div>
      </div>
    ),
  }
);

export function ProjectWebGraph() {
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
  const canvasContainerRef = useRef<HTMLDivElement>(null);

  const isEngaged = isControlsEngaged || isSolarTourActive || isSpeedRunActive;

  // Pause 3D WebGL frame loop automatically when the projects observatory is scrolled off-screen
  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsCanvasInView(entry.isIntersecting);
      },
      { rootMargin: "40px 0px", threshold: 0.01 }
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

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

  // Auto-detach controls when scrolling far outside canvas view
  useEffect(() => {
    if (!isControlsEngaged || selectedProjectId) return;
    const container = canvasContainerRef.current;
    if (!container) return;

    let wasIntersecting = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          wasIntersecting = true;
        } else if (wasIntersecting) {
          setIsControlsEngaged(false);
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, [isControlsEngaged, selectedProjectId]);

  return (
    <section
      id="interactive-project-web"
      data-mascot-interest="projects"
      className="relative w-full px-2 sm:px-6 lg:px-12 py-16 min-h-screen bg-transparent overflow-hidden select-none"
    >
      {/* Main Console Container */}
      <div className="relative z-10 max-w-[1360px] mx-auto flex flex-col gap-6">
        {/* ── Section Header (Featured Systems & Repositories) ── */}
        <div className="flex flex-col gap-2.5 pb-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.25em] text-nebula-lavender">
              ORBITAL OBSERVATORY · 12 REPOSITORIES &amp; 5 DOMAINS
            </span>
          </div>
          <h2 className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
            FEATURED SYSTEMS &amp; REPOSITORIES
          </h2>
          <p className="font-sans text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
            Interactive multi-tier orbital model mapping core architectures from deep learning pipelines to decentralized security protocols.
          </p>
        </div>

        {/* ── Main 3D Constellation Canvas ── */}
        <div
          ref={canvasContainerRef}
          className="relative w-full h-[680px] rounded-3xl border border-white/10 bg-transparent overflow-hidden group [contain:layout_paint]"
        >
          {/* 3D Three.js Solar System Engine */}
          <div className={`absolute inset-0 w-full h-full ${isEngaged ? "pointer-events-auto" : "pointer-events-none"}`}>
            <PlanetarySolarSystem
              onSelectProject={(id) => {
                playSelectSound();
                playTransitionSound();
                setSelectedProjectId(id);
              }}
              isInteractive={isEngaged}
              isInView={isCanvasInView || isSolarTourActive || isSpeedRunActive}
            />
          </div>

          {/* Observation Deck Ambient CTA Overlay (Inactive State, Zero WebGL backdrop-blur) */}
          {!isEngaged && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 bg-[#030712]/28 pointer-events-none transition-opacity duration-300">
              <button
                type="button"
                onClick={handleEngageControls}
                onMouseEnter={() => playHoverSound()}
                className="pointer-events-auto group/btn flex items-center gap-3 px-6 py-3.5 rounded-2xl border border-nebula-violet/60 bg-[#050916]/90 font-mono text-xs font-bold text-nebula-lavender shadow-[0_0_25px_rgba(139,92,246,0.35),inset_0_1px_0_rgba(255,255,255,0.14)] hover:shadow-[0_0_35px_rgba(139,92,246,0.6),inset_0_1px_0_rgba(255,255,255,0.2)] hover:border-nebula-violet hover:text-white hover:bg-[#0b1228]/95 hover:scale-105 active:scale-95 transition-all duration-300 cursor-pointer"
              >
                <span className="tracking-wider uppercase">ENTER ORBITAL SYSTEM</span>
                <span className="text-starlight-gold group-hover/btn:translate-x-1 transition-transform">➔</span>
              </button>
              <span className="font-mono text-[10px] text-slate-400 mt-2.5 tracking-wider uppercase drop-shadow">
                Observational Deck · Click to pilot 3D camera &amp; zoom into orbits
              </span>
            </div>
          )}

          {/* Floating Pilot Mode Detach Button (Active State, Zero WebGL backdrop-blur) */}
          {isEngaged && !isSolarTourActive && !isSpeedRunActive && (
            <div className="absolute top-4 right-4 z-20 flex items-center gap-2 pointer-events-auto animate-fade-in">
              <button
                type="button"
                onClick={handleDetachControls}
                onMouseEnter={() => playHoverSound()}
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-white/20 bg-[#050916]/90 font-mono text-[11px] font-bold text-slate-300 hover:text-white hover:border-rose-400/60 hover:bg-rose-950/60 shadow-[0_4px_20px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.12)] transition-all active:scale-95 cursor-pointer"
                title="Return to Observation Deck (Escape)"
              >
                <span>PILOT MODE</span>
                <span className="text-slate-500">|</span>
                <span className="text-rose-400 font-semibold">Detach (Esc)</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editorial Dark Dossier Split-Pane Project Modal */}
      {selectedProject && (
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
        />
      )}
    </section>
  );
}

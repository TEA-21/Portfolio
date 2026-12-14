"use client";

/**
 * components/ui/ProjectDossierModal.tsx
 *
 * Editorial Dark Dossier Split-Pane Project Modal.
 * - Asymmetric 7/5 desktop split separating narrative prose from structured
 *   repository specifications and primary links.
 * - Zero AI-slop clutter: no pill/chip arrays, no bracketed terminal jargon,
 *   no neon glow shadows, no pulsing dots, and no WebGL-stalling backdrop-blur.
 * - Full keyboard navigation (Escape to close, ArrowLeft / ArrowRight to browse
 *   all 12 projects when not in Speed Run Tour mode).
 */

import { useEffect, useMemo } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from "lucide-react";
import { ALL_PROJECTS, DYNAMIC_CATEGORIES, type Project } from "@/lib/projects";
import { playHoverSound, playSelectSound, playTransitionSound } from "@/lib/audio";

export interface ProjectDossierModalProps {
  project: Project;
  onClose: () => void;
  onSelectProject: (id: string) => void;
  isSpeedRunActive: boolean;
  speedRunStepIndex: number;
  speedRunTotal: number;
  onNextSpeedRunStep: () => void;
  onFinishSpeedRun: () => void;
}

const STATUS_LABELS: Record<Project["status"], string> = {
  live: "Live",
  wip: "In progress",
  archived: "Archived",
};

const STATUS_TEXT_CLASS: Record<Project["status"], string> = {
  live: "text-emerald-400/90",
  wip: "text-amber-300/90",
  archived: "text-slate-400",
};

function formatRepoSlug(project: Project): string {
  try {
    const url = new URL(project.repoUrl);
    const cleaned = url.pathname.replace(/^\/+|\/+$/g, "");
    if (cleaned) return cleaned;
  } catch {
    // Fallback to repoName if URL parsing fails
  }
  return project.repoName;
}

export function ProjectDossierModal({
  project,
  onClose,
  onSelectProject,
  isSpeedRunActive,
  speedRunStepIndex,
  speedRunTotal,
  onNextSpeedRunStep,
  onFinishSpeedRun,
}: ProjectDossierModalProps) {
  const { currentIndex, prevProject, nextProject } = useMemo(() => {
    const idx = ALL_PROJECTS.findIndex((p) => p.id === project.id);
    const safeIdx = idx === -1 ? 0 : idx;
    const total = ALL_PROJECTS.length;
    return {
      currentIndex: safeIdx,
      prevProject: ALL_PROJECTS[(safeIdx - 1 + total) % total],
      nextProject: ALL_PROJECTS[(safeIdx + 1) % total],
    };
  }, [project.id]);

  const domains = useMemo(() => {
    return project.categoryIds
      .map((catId) => DYNAMIC_CATEGORIES.find((c) => c.id === catId))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [project.categoryIds]);

  const repoSlug = useMemo(() => formatRepoSlug(project), [project]);

  const handleNavigate = (targetId: string) => {
    playSelectSound();
    playTransitionSound();
    onSelectProject(targetId);
  };

  // Keyboard navigation: Left / Right arrows browse projects when not in a guided tour
  useEffect(() => {
    if (isSpeedRunActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        playSelectSound();
        onSelectProject(prevProject.id);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        playSelectSound();
        onSelectProject(nextProject.id);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSpeedRunActive, prevProject.id, nextProject.id, onSelectProject]);

  const formattedIndex = String(currentIndex + 1).padStart(2, "0");
  const formattedTotal = String(ALL_PROJECTS.length).padStart(2, "0");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-dossier-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#030712]/80 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        id="project-detail-modal-panel"
        className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#080a10] border border-white/[0.09] shadow-[0_28px_80px_-20px_rgba(0,0,0,0.92)] overflow-hidden animate-in fade-in zoom-in-[0.98] duration-150 select-text"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Split-Pane Content Area ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
          {/* ── Left Column: Editorial Narrative Pane ── */}
          <div className="lg:col-span-7 p-7 sm:p-10 lg:p-12 flex flex-col gap-7">
            {/* Quiet Editorial Index & Status Line */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="font-mono tabular-nums text-slate-400">
                  {formattedIndex} / {formattedTotal}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className={`font-medium ${STATUS_TEXT_CLASS[project.status]}`}>
                  {STATUS_LABELS[project.status]}
                </span>
              </div>

              {/* Mobile Close Button */}
              <button
                type="button"
                onClick={onClose}
                onMouseEnter={() => playHoverSound()}
                aria-label="Close project details"
                className="lg:hidden inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Monumental Title & Lead Summary */}
            <div className="flex flex-col gap-4">
              <h3
                id="project-dossier-title"
                className="font-sans text-2xl sm:text-3xl lg:text-[2.125rem] font-semibold tracking-tight text-slate-50 leading-[1.16]"
                style={{ textWrap: "balance" }}
              >
                {project.name}
              </h3>

              <p className="font-sans text-[15px] sm:text-base text-slate-200 leading-relaxed">
                {project.shortDesc}
              </p>
            </div>

            {/* Hairline Divider */}
            <div className="h-px w-full bg-white/[0.08]" />

            {/* Full Architectural Overview */}
            <div className="flex flex-col gap-3">
              <span className="font-sans text-xs font-medium text-slate-500">
                Overview
              </span>
              <p className="font-sans text-[15px] text-slate-300/90 leading-[1.78] max-w-[60ch]">
                {project.longDesc}
              </p>
            </div>
          </div>

          {/* ── Right Column: Specification & Actions Rail ── */}
          <div className="lg:col-span-5 bg-[#0c1018] border-t lg:border-t-0 lg:border-l border-white/[0.08] p-7 sm:p-10 flex flex-col justify-between gap-8">
            <div className="flex flex-col gap-7">
              {/* Desktop Close Affordance */}
              <div className="hidden lg:flex items-center justify-end -mt-2 -mr-2">
                <button
                  type="button"
                  onClick={onClose}
                  onMouseEnter={() => playHoverSound()}
                  aria-label="Close project details"
                  className="inline-flex items-center gap-2 h-10 px-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  <span className="font-mono text-[11px] text-slate-500">Esc</span>
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Repository Slug */}
              <div className="flex flex-col gap-1.5">
                <span className="font-sans text-xs font-medium text-slate-500">
                  Repository
                </span>
                <span className="font-mono text-[13px] text-slate-200 tracking-tight break-all">
                  {repoSlug}
                </span>
              </div>

              {/* Technical Domains (Unboxed Clean Typography) */}
              <div className="flex flex-col gap-2">
                <span className="font-sans text-xs font-medium text-slate-500">
                  Domains
                </span>
                <ul className="flex flex-col gap-1.5">
                  {domains.map((domain) => (
                    <li
                      key={domain.id}
                      className="font-sans text-sm text-slate-200 leading-snug"
                    >
                      {domain.label}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Technology Stack (Unboxed Inline Metadata) */}
              <div className="flex flex-col gap-2">
                <span className="font-sans text-xs font-medium text-slate-500">
                  Stack
                </span>
                <p className="font-sans text-[13px] text-slate-300 leading-[1.7]">
                  {project.tags.map((tag, idx) => (
                    <span key={tag}>
                      {tag}
                      {idx < project.tags.length - 1 && (
                        <span aria-hidden="true" className="mx-1.5 text-slate-600">
                          ·
                        </span>
                      )}
                    </span>
                  ))}
                </p>
              </div>
            </div>

            {/* Primary & Secondary Action Links */}
            <div className="flex flex-col gap-2.5 pt-2">
              <a
                href={project.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                onMouseEnter={() => playHoverSound()}
                onClick={() => playSelectSound()}
                className="interactive inline-flex items-center justify-between gap-3 w-full px-5 py-2.5 min-h-[42px] rounded-lg bg-slate-100 text-[#080a10] hover:bg-white font-sans text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
              >
                <span>View on GitHub</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" />
              </a>

              {project.demoUrl && (
                <a
                  href={project.demoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onMouseEnter={() => playHoverSound()}
                  onClick={() => playSelectSound()}
                  className="interactive inline-flex items-center justify-between gap-3 w-full px-5 py-2.5 min-h-[42px] rounded-lg border border-white/[0.14] bg-transparent text-slate-100 hover:bg-white/[0.05] hover:border-white/25 font-sans text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  <span>Open live demo</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0 text-slate-400" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* ── Bottom Editorial Footer Bar (Prev/Next or Guided Tour) ── */}
        {isSpeedRunActive ? (
          <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] bg-[#07090e] px-7 sm:px-10 lg:px-12 py-3.5">
            <span className="font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
              Tour step {speedRunStepIndex + 1} of {speedRunTotal}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                onMouseEnter={() => playHoverSound()}
                className="font-sans text-xs font-medium text-slate-400 hover:text-slate-100 px-3 py-2 min-h-[38px] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                End tour
              </button>
              {speedRunStepIndex < speedRunTotal - 1 ? (
                <button
                  type="button"
                  onClick={onNextSpeedRunStep}
                  onMouseEnter={() => playHoverSound()}
                  className="inline-flex items-center gap-1.5 font-sans text-xs font-medium px-4 py-2 min-h-[38px] rounded-lg bg-slate-100 text-[#080a10] hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Next project</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onFinishSpeedRun}
                  onMouseEnter={() => playHoverSound()}
                  className="inline-flex items-center gap-1.5 font-sans text-xs font-medium px-4 py-2 min-h-[38px] rounded-lg bg-slate-100 text-[#080a10] hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Finish tour</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] bg-[#07090e] px-7 sm:px-10 lg:px-12 py-3">
            <button
              type="button"
              onClick={() => handleNavigate(prevProject.id)}
              onMouseEnter={() => playHoverSound()}
              className="group inline-flex items-center gap-2.5 min-h-[40px] pr-3 text-left text-slate-400 hover:text-slate-100 transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded-lg"
            >
              <ArrowLeft className="w-4 h-4 shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
              <span className="font-sans text-xs font-medium whitespace-nowrap">
                Previous
              </span>
              <span className="hidden sm:inline font-sans text-xs text-slate-500 group-hover:text-slate-300 truncate max-w-[180px] transition-colors">
                {prevProject.name}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigate(nextProject.id)}
              onMouseEnter={() => playHoverSound()}
              className="group inline-flex items-center gap-2.5 min-h-[40px] pl-3 text-right text-slate-400 hover:text-slate-100 transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded-lg"
            >
              <span className="hidden sm:inline font-sans text-xs text-slate-500 group-hover:text-slate-300 truncate max-w-[180px] transition-colors">
                {nextProject.name}
              </span>
              <span className="font-sans text-xs font-medium whitespace-nowrap">
                Next
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

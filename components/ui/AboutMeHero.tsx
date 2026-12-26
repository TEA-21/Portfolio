"use client";

/**
 * components/ui/AboutMeHero.tsx
 *
 * Station 1 (z = 0) of the Single-Camera 3D Fly-Through Journey.
 * - Centered directly in front of the monumental dead-center relativistic black hole (z = -24),
 *   framed like a cosmic eclipse by the blazing golden-violet photon ring & accretion disk.
 * - Soft optical contrast feathering behind the crisp two-line subheading guarantees 100%
 *   readability with zero boxes or cards.
 * - Scrolling flies the camera straight through the name in 3D, into the black hole, and
 *   out into the Bio station beyond.
 * - Preserves all ARIA Cadet mascot DOM hooks (`data-mascot-interest`, `.skill-badge`).
 */

import React, { forwardRef } from "react";
import { playHoverSound } from "@/lib/audio";

const CORE_CAPABILITIES = [
  { label: "Multi-Agent LLMs", skillName: "agentic ai architectures" },
  { label: "RAG & LangChain", skillName: "nlp" },
  { label: "PyTorch", skillName: "deep learning" },
  { label: "C++17 & ESP32", skillName: "esp32" },
];

export const AboutMeHero = forwardRef<HTMLElement>(function AboutMeHero(_props, ref) {
  return (
    <section
      ref={ref}
      id="hero-section"
      className="absolute inset-0 flex h-full w-full flex-col items-center justify-center px-4 sm:px-8 bg-transparent will-change-transform [transform-style:preserve-3d]"
    >
      {/* ── Centered Eclipse Lockup Floating Directly in Front of the Black Hole ── */}
      <div className="relative z-10 -translate-y-[2vh] flex flex-col items-center text-center gap-3 sm:gap-3.5 max-w-4xl">
        {/* Soft Invisible-Edged Optical Contrast Feather (Zero Box/Border, Keeps Subheading Crisp) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-16 -inset-y-16 sm:-inset-x-24 sm:-inset-y-20 -z-10 bg-[radial-gradient(ellipse_closest-side_at_center,rgba(3,7,18,0.72)_0%,rgba(3,7,18,0.38)_46%,rgba(3,7,18,0.12)_72%,rgba(3,7,18,0)_100%)]"
        />

        {/* Stacked Monumental Astronomical Headline */}
        <div className="relative w-full">
          <span
            aria-hidden="true"
            className="absolute -top-4 left-1/2 -translate-x-1/2 w-24 h-px bg-gradient-to-r from-transparent via-nebula-violet/65 to-transparent"
          />

          <h1 className="font-mono text-[clamp(2.5rem,6.8vw,5.2rem)] font-black tracking-tight text-white leading-[0.92] [text-wrap:balance]">
            <span className="inline-block bg-gradient-to-r from-white via-starlight-white to-nebula-lavender bg-clip-text text-transparent drop-shadow-[0_4px_28px_rgba(3,7,18,0.95)]">
              TAANUSH
            </span>
            <br />
            <span className="inline-block bg-gradient-to-r from-starlight-white via-white to-nebula-lavender bg-clip-text text-transparent drop-shadow-[0_4px_30px_rgba(3,7,18,0.95)]">
              EMMANUEL
            </span>
            <br />
            <span className="inline-block bg-gradient-to-r from-nebula-lavender via-white to-starlight-gold bg-clip-text text-transparent drop-shadow-[0_4px_32px_rgba(3,7,18,0.95)]">
              ABRAHAM
            </span>
          </h1>
        </div>

        {/* Crisp Single-Line Role & Affiliation */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-[11px] sm:text-xs tracking-[0.16em] uppercase [text-shadow:0_2px_14px_rgba(3,7,18,1),0_0_24px_rgba(3,7,18,0.95)]">
          <span className="text-white font-semibold whitespace-nowrap">
            AI / LLM Systems Engineer
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-nebula-lavender/80">
            ·
          </span>
          <span className="text-starlight-gold font-semibold whitespace-nowrap">
            Intern @ Sstudize
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-nebula-lavender/80">
            ·
          </span>
          <span className="text-nebula-lavender font-semibold whitespace-nowrap">
            VIT Vellore
          </span>
        </div>

        {/* Short Unboxed Capability Line (Preserves all ARIA Cadet hooks) */}
        <div
          data-mascot-interest="skills"
          className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 max-w-xl [text-shadow:0_2px_12px_rgba(3,7,18,1),0_0_20px_rgba(3,7,18,0.95)]"
        >
          {CORE_CAPABILITIES.map((cap, idx) => (
            <div key={cap.label} className="inline-flex items-center gap-2.5">
              <span
                data-mascot-interest="skill"
                data-skill-name={cap.skillName}
                onMouseEnter={() => playHoverSound()}
                className="skill-badge font-mono text-[11px] sm:text-xs font-medium tracking-wider text-slate-100/95 transition-colors duration-200 hover:text-starlight-gold cursor-default whitespace-nowrap"
              >
                {cap.label}
              </span>
              {idx < CORE_CAPABILITIES.length - 1 && (
                <span aria-hidden="true" className="hidden sm:inline text-nebula-lavender/70 text-xs select-none">
                  ·
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
});

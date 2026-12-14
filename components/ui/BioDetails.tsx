"use client";

/**
 * components/ui/BioDetails.tsx
 *
 * Station 2 of the Single-Camera 3D Fly-Through Journey.
 * Fully responsive across every screen size & aspect ratio (phones, split-screen windows,
 * short laptops, tablets, and fullscreen displays):
 * - Left Narrative Plane (z = -53): fluid clamp() typography with preserved ARIA Cadet skill hooks.
 * - Right Orbital Portrait Lens (z = -60): percentage-proportioned concentric violet/gold rings
 *   scaled dynamically with min(vw, vh) so it never clips or overflows at any window size.
 */

import React, { forwardRef } from "react";
import Image from "next/image";

export interface BioDetailsProps {
  copyPlaneRef?: React.RefObject<HTMLDivElement>;
  portraitPlaneRef?: React.RefObject<HTMLDivElement>;
}

export const BioDetails = forwardRef<HTMLElement, BioDetailsProps>(function BioDetails(
  { copyPlaneRef, portraitPlaneRef },
  ref
) {
  return (
    <section
      ref={ref}
      id="bio-details-section"
      className="absolute inset-0 h-full w-full flex items-center justify-center px-5 sm:px-8 md:px-10 lg:px-14 bg-transparent [transform-style:preserve-3d]"
      style={{ opacity: 0, visibility: "hidden", pointerEvents: "none" }}
    >
      {/* Safe Viewport-Bounded Scroll Container (Only activates on ultra-short viewports) */}
      <div className="w-full max-w-6xl max-h-[96dvh] overflow-y-auto overflow-x-visible py-6 sm:py-8 md:py-10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [transform-style:preserve-3d]">
        {/* ── Staggered 3D Asymmetric Split (Side-by-side from md/768px upward) ── */}
        <div
          data-mascot-interest="dossier"
          className="relative z-10 w-full mx-auto grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6 md:gap-8 lg:gap-12 xl:gap-16 items-center [transform-style:preserve-3d]"
        >
          {/* ── Left Floating Depth Plane (z = -53) ──────────────────── */}
          <div
            ref={copyPlaneRef}
            className="order-2 md:order-1 md:col-span-7 flex flex-col gap-3 sm:gap-4 lg:gap-5 will-change-transform"
          >
            <div className="flex flex-col gap-1.5 sm:gap-2">
              <span className="font-mono text-[11px] sm:text-xs tracking-[0.24em] uppercase text-nebula-lavender drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                02 · About Me
              </span>
              <h2 className="font-mono text-[clamp(1.4rem,3vw,3rem)] font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance] drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)]">
                Architecting Intelligent Systems
              </h2>
            </div>

            <div className="flex flex-col gap-3 sm:gap-4 font-sans text-[clamp(0.8125rem,0.85vw+0.42rem,0.98rem)] leading-[1.58] md:leading-[1.66] text-slate-100/95 max-w-[65ch] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              <p>
                I&apos;m a B.Tech CS student at VIT Vellore and an AI/LLM Intern at Sstudize, specializing in architecting intelligent systems that scale reliably in high-throughput production environments. My core technical investments center on Python, Deep Learning, and NLP, with a principal focus on designing autonomous agentic AI frameworks and bridging the hardware-software frontier.
              </p>
              <p>
                From engineering decentralized identity protocols using{" "}
                <span
                  data-mascot-interest="skill"
                  data-skill-name="zk"
                  className="skill-badge text-nebula-lavender font-medium underline decoration-nebula-violet/60 underline-offset-4 hover:text-white transition-colors cursor-pointer"
                >
                  Zero-Knowledge Proofs
                </span>{" "}
                to quantizing and deploying micro-SLMs on{" "}
                <span
                  data-mascot-interest="skill"
                  data-skill-name="esp32"
                  className="skill-badge text-starlight-gold font-medium underline decoration-starlight-gold/55 underline-offset-4 hover:text-white transition-colors cursor-pointer"
                >
                  ESP32 microcontrollers
                </span>
                , I treat complex bottlenecks in security and machine learning like high-stakes boss fights. When I&apos;m not orchestrating multi-agent pipelines, I&apos;m grinding out trophies in the Clash Royale arena, clutching rounds in Valorant, or managing my private Minecraft server infrastructure. I build tools for automation, resilience, and maximum performance.
              </p>
            </div>

            {/* Quiet Unboxed Engineering Highlights */}
            <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1.5 pt-2 border-t border-white/10 font-mono text-[11px] sm:text-xs tracking-wider drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              <span className="text-slate-200 whitespace-nowrap">AI &amp; LLM Intern · Sstudize</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-nebula-lavender whitespace-nowrap">Zero-Knowledge Protocols</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-starlight-gold whitespace-nowrap">Micro-SLMs on ESP32</span>
            </div>
          </div>

          {/* ── Right Floating Depth Plane (z = -60, Responsive Proportion) ── */}
          <div
            ref={portraitPlaneRef}
            className="order-1 md:order-2 md:col-span-5 flex items-center justify-center will-change-transform"
          >
            <div className="relative flex items-center justify-center w-[min(38vw,22vh,11rem)] h-[min(38vw,22vh,11rem)] md:w-[min(30vw,42vh,19rem)] md:h-[min(30vw,42vh,19rem)] xl:w-[min(28vw,48vh,22rem)] xl:h-[min(28vw,48vh,22rem)]">
              {/* Subtle Ambient Violet/Gold Optical Halo */}
              <div
                aria-hidden="true"
                className="absolute -inset-4 rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.18)_0%,rgba(251,191,36,0.08)_48%,transparent_72%)] pointer-events-none"
              />

              {/* Outer Rotating 1px Dashed Nebula-Violet Telemetry Ring */}
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full border border-dashed border-nebula-violet/55 animate-orbit-cw pointer-events-none"
              />

              {/* Inner Counter-Rotating 1px Starlight-Gold Horizon Ring */}
              <div
                aria-hidden="true"
                className="absolute inset-[4.5%] rounded-full border border-starlight-gold/45 animate-orbit-ccw pointer-events-none"
              />

              {/* Natural Warm Portrait Circular Lens (Percentage-Scaled for Perfect Geometry) */}
              <div className="relative w-[82%] h-[82%] rounded-full overflow-hidden border border-starlight-gold/55 shadow-[0_0_40px_rgba(139,92,246,0.32)] group">
                <Image
                  src="/profile.jpg"
                  alt="Taanush Abraham — AI Architect & Celestial Technologist"
                  fill
                  priority
                  sizes="(max-width: 768px) 160px, (max-width: 1280px) 260px, 320px"
                  className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
                />

                {/* Subtle Cosmic Rim Vignette preserving natural portrait warmth */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none rounded-full ring-1 ring-inset ring-white/20 shadow-[inset_0_0_26px_rgba(3,7,18,0.55)]"
                />

                {/* Delicate Nebula-Violet to Starlight-Gold Lens Sheen */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none bg-gradient-to-tr from-nebula-violet/20 via-transparent to-starlight-gold/15 mix-blend-screen opacity-55 group-hover:opacity-75 transition-opacity duration-300"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

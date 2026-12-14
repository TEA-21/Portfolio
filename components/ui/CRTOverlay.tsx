"use client";

/**
 * components/ui/CRTOverlay.tsx
 *
 * Fixed pointer-events-none viewport overlay providing:
 *  1. Subtle atmospheric radial vignetting strictly BEHIND foreground 3D stations (-z-[5])
 *     so Featured Systems planets, headers, and edges are never blacked out.
 *  2. Crisp ethereal observatory corner calipers framing the viewport edges.
 */

export function CRTOverlay() {
  return (
    <>
      {/* Subtle Cosmic Backdrop Vignette (Strictly Behind All Stations & 3D Solar System) */}
      <div className="pointer-events-none fixed inset-0 -z-[5] overflow-hidden">
        <div className="vignette-overlay absolute inset-0" />
      </div>

      {/* Screen Edge Observatory Calipers */}
      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        <div className="absolute top-3 left-3 border-t border-l border-nebula-violet/35 w-5 h-5 rounded-tl" />
        <div className="absolute top-3 right-3 border-t border-r border-nebula-violet/35 w-5 h-5 rounded-tr" />
        <div className="absolute bottom-3 left-3 border-b border-l border-starlight-gold/30 w-5 h-5 rounded-bl" />
        <div className="absolute bottom-3 right-3 border-b border-r border-starlight-gold/30 w-5 h-5 rounded-br" />
      </div>
    </>
  );
}

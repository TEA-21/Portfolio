"use client";

/**
 * components/ui/HUDLayer.tsx
 *
 * Fixed full-screen container for ambient UI overlays (CRT overlay & custom cursor).
 * The fixed bottom-corner mascot chat button has been removed in favor of the floating
 * NPC MascotCompanion embedded directly in the page flow.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePortfolioStore } from "@/lib/store";
import { CyberCursor } from "./CyberCursor";
import { CRTOverlay } from "./CRTOverlay";
import { FlyingMascotCompanion } from "./FlyingMascotCompanion";

const MascotChat = dynamic(
  () => import("./MascotChat").then((mod) => mod.MascotChat),
  { ssr: false }
);

const SpaceArcadeMinigame = dynamic(
  () => import("./SpaceArcadeMinigame").then((mod) => mod.SpaceArcadeMinigame),
  { ssr: false }
);

export function HUDLayer() {
  const isMinigameOpen = usePortfolioStore((s) => s.isMinigameOpen);
  const [hasOpenedChat, setHasOpenedChat] = useState(false);

  useEffect(() => {
    if (hasOpenedChat) return;
    const handleFirstOpen = () => setHasOpenedChat(true);
    window.addEventListener("open-mascot-chat", handleFirstOpen, { once: true });
    window.addEventListener("toggle-mascot-chat", handleFirstOpen, { once: true });
    return () => {
      window.removeEventListener("open-mascot-chat", handleFirstOpen);
      window.removeEventListener("toggle-mascot-chat", handleFirstOpen);
    };
  }, [hasOpenedChat]);

  return (
    <>
      {/* Animated CRT Scanlines & Vignetting */}
      <CRTOverlay />

      {/* Floating 16-Bit Pixel-Art Astronaut Companion (Self-contained pointer-events-auto hitboxes) */}
      <FlyingMascotCompanion />

      {/* ARIA AI Chat Terminal (Lazy-loaded on first open) */}
      {hasOpenedChat && <MascotChat initialOpen />}

      {/* Retro Cyberpunk Space Arcade Mini-Game Overlay (Lazy-loaded on open) */}
      {isMinigameOpen && <SpaceArcadeMinigame />}

      {/* Custom Starlight Magnetic Cursor & Trail (Topmost) */}
      <CyberCursor />
    </>
  );
}

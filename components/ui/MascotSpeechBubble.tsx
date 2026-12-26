"use client";

import React, { useState, useEffect } from "react";
import { X } from "lucide-react";
import { DialogueItem } from "@/lib/mascot-dialogues";

interface MascotSpeechBubbleProps {
  dialogue: DialogueItem | null;
  visible: boolean;
  mascotX: number;
  mascotY: number;
  onCycle: () => void;
  onDismiss: () => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}

export function MascotSpeechBubble({
  dialogue,
  visible,
  mascotX,
  mascotY,
  onCycle,
  onDismiss,
  onPointerEnter,
  onPointerLeave,
  actionLabel,
  onAction,
}: MascotSpeechBubbleProps) {
  const [viewportWidth, setViewportWidth] = useState(1200);

  useEffect(() => {
    const handleResize = () => {
      setViewportWidth(window.innerWidth);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  if (!dialogue) return null;

  // Render below mascot if near top of screen; otherwise anchor cleanly above
  const isNearTop = mascotY < 170;

  const bubbleWidth = Math.min(284, Math.max(220, viewportWidth - 32));
  const bubbleHalf = bubbleWidth / 2;

  // ARIA center is 29px inside the 58px mascot anchor
  const defaultLeft = 29 - bubbleHalf;
  const minLeft = 16 - mascotX;
  const maxLeft = viewportWidth - 16 - bubbleWidth - mascotX;
  const clampedLeft = Math.max(minLeft, Math.min(maxLeft, defaultLeft));

  // Position flush pointer diamond directly aligned with ARIA's center
  const tailCenter = Math.max(20, Math.min(bubbleWidth - 20, 29 - clampedLeft));

  return (
    <div
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={`absolute z-[100002] transition-[opacity,transform] duration-200 ease-out select-none will-change-transform ${
        visible
          ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
          : "opacity-0 translate-y-1 scale-[0.97] pointer-events-none"
      }`}
      style={{
        left: clampedLeft,
        top: isNearTop ? "calc(100% + 12px)" : undefined,
        bottom: !isNearTop ? "calc(100% + 12px)" : undefined,
        width: bubbleWidth,
      }}
    >
      {/* ── Sleek Obsidian Observatory Speech Card ─────────────────── */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          onCycle();
        }}
        className="relative group rounded-xl bg-[#070b17] border border-white/[0.13] shadow-[0_16px_40px_-10px_rgba(0,0,0,0.9),0_0_0_1px_rgba(139,92,246,0.16)] px-3.5 py-3 cursor-pointer transition-colors duration-200 hover:border-nebula-violet/45"
      >
        {/* Subtle top luminous hairline */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-nebula-violet/55 to-transparent"
        />

        {/* Header: Minimal Category Label & Crisp Dismiss */}
        <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/[0.07]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: dialogue.badgeColor }}
            />
            <span
              className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] truncate"
              style={{ color: dialogue.badgeColor }}
            >
              {dialogue.categoryLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            aria-label="Dismiss speech bubble"
            className="flex items-center justify-center w-11 h-11 -mr-2 -my-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0 minigame-cursor-native"
          >
            <X className="w-3 h-3" />
          </button>
        </div>

        {/* Clean High-Legibility Dialogue Copy */}
        <p className="font-sans text-[12.5px] leading-[1.55] text-slate-100/95 font-normal">
          {dialogue.text}
        </p>

        {/* Direct Action CTA (e.g. Play Arcade right from proactive invite) */}
        {actionLabel && onAction && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onAction();
            }}
            className="mt-3 w-full min-h-[44px] py-2.5 px-3 rounded-lg bg-starlight-gold text-void-black font-mono text-xs font-bold hover:bg-amber-300 active:scale-[0.98] transition-[background-color,transform] cursor-pointer minigame-cursor-native whitespace-nowrap"
          >
            {actionLabel}
          </button>
        )}

        {/* Quiet Footer Affordance */}
        <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-white/[0.06] font-mono text-[9.5px] tracking-[0.12em] uppercase">
          <span className="text-slate-400 group-hover:text-nebula-lavender transition-colors">
            Next note →
          </span>
          <span className="text-slate-500">ARIA</span>
        </div>

        {/* Seamless Flush Pointer Diamond (Zero SVG seam gap) */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute w-2.5 h-2.5 rotate-45 bg-[#070b17] ${
            isNearTop
              ? "-top-[6px] border-t border-l border-white/[0.13] group-hover:border-nebula-violet/45"
              : "-bottom-[6px] border-b border-r border-white/[0.13] group-hover:border-nebula-violet/45"
          } transition-colors duration-200`}
          style={{ left: tailCenter - 5 }}
        />
      </div>
    </div>
  );
}

"use client";

/**
 * components/ui/SpaceArcadeMinigame.tsx
 *
 * Starfall Overdrive — Full-Bleed Immersive Space Shooter & Dodge Stage.
 * Renders edge-to-edge over the viewport with an unobtrusive floating HUD,
 * clean Title / Pause / Game Over overlays, and touch-friendly action controls.
 */

import React, { useEffect, useRef, useState, useCallback } from "react";
import { Pause, Play, RotateCcw, Shield, Volume2, VolumeX, X, Zap } from "lucide-react";
import { usePortfolioStore } from "@/lib/store";
import { ensureAudioResumed, playRetroMenuSound } from "@/lib/audio";
import { StarfallOverdriveEngine } from "@/lib/minigame/engine";
import { ArcadeHudSnapshot, loadArcadeRecords } from "@/lib/minigame/types";

const INITIAL_HUD: ArcadeHudSnapshot = {
  state: "TITLE",
  score: 0,
  highScore: 0,
  isNewRecord: false,
  wave: 1,
  waveBanner: null,
  combo: 0,
  multiplier: 1,
  comboRatio: 0,
  hull: 4,
  maxHull: 4,
  shieldActive: true,
  weaponMode: "twin",
  weaponRatio: 0,
  dashReady: true,
  dashRatio: 1,
  empCharges: 1,
  maxEmpCharges: 3,
  boss: null,
  stats: {
    enemiesDefeated: 0,
    maxCombo: 0,
    grazes: 0,
    bossesDefeated: 0,
  },
};

const WEAPON_LABELS: Record<ArcadeHudSnapshot["weaponMode"], string> = {
  twin: "Twin Blasters",
  spread: "Tri-Spread",
  homing: "Homing Missiles",
  overdrive: "Overdrive",
};

export function SpaceArcadeMinigame() {
  const isMinigameOpen = usePortfolioStore((s) => s.isMinigameOpen);
  const setMinigameOpen = usePortfolioStore((s) => s.setMinigameOpen);
  const setLastMinigameResult = usePortfolioStore((s) => s.setLastMinigameResult);
  const isAudioMuted = usePortfolioStore((s) => s.isAudioMuted);
  const toggleAudioMuted = usePortfolioStore((s) => s.toggleAudioMuted);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<StarfallOverdriveEngine | null>(null);
  const [hud, setHud] = useState<ArcadeHudSnapshot>(INITIAL_HUD);
  const [records, setRecords] = useState(() => loadArcadeRecords());

  const handleClose = useCallback(() => {
    playRetroMenuSound();
    const summary = engineRef.current?.getRunSummary() ?? null;
    if (summary) {
      setLastMinigameResult(summary);
    }
    setMinigameOpen(false);
  }, [setLastMinigameResult, setMinigameOpen]);

  const handleStart = useCallback(() => {
    ensureAudioResumed();
    playRetroMenuSound();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.startNewRun();
  }, []);

  const handleTogglePause = useCallback(() => {
    playRetroMenuSound();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.togglePause();
  }, []);

  // Mirror active game state to document.body.dataset.state while arcade stage is open
  useEffect(() => {
    if (!isMinigameOpen) return;
    const stateMap: Record<ArcadeHudSnapshot["state"], string> = {
      TITLE: "title",
      PLAYING: "playing",
      PAUSED: "paused",
      GAME_OVER: "gameover",
    };
    document.body.dataset.state = stateMap[hud.state];
    return () => {
      delete document.body.dataset.state;
    };
  }, [isMinigameOpen, hud.state]);

  // Lock page scroll while full-bleed stage is open
  useEffect(() => {
    if (!isMinigameOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMinigameOpen]);

  // Mount / unmount the 60fps canvas engine
  useEffect(() => {
    if (!isMinigameOpen || !canvasRef.current) return;

    setRecords(loadArcadeRecords());

    const engine = new StarfallOverdriveEngine(
      canvasRef.current,
      (snapshot) => {
        setHud(snapshot);
      },
      (runResult) => {
        setLastMinigameResult(runResult);
        setRecords(loadArcadeRecords());
      }
    );
    engineRef.current = engine;
    engine.start();

    const handleResize = () => {
      engine.resize(window.innerWidth, window.innerHeight);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === "Space" ||
        e.code === "ArrowUp" ||
        e.code === "ArrowDown" ||
        e.code === "ArrowLeft" ||
        e.code === "ArrowRight"
      ) {
        e.preventDefault();
      }

      const currentState = engine.getState();

      if (e.code === "Escape") {
        e.preventDefault();
        if (currentState === "PLAYING") {
          engine.togglePause();
        } else {
          handleClose();
        }
        return;
      }

      if (e.code === "KeyP" && (currentState === "PLAYING" || currentState === "PAUSED")) {
        e.preventDefault();
        engine.togglePause();
        return;
      }

      if (
        (e.code === "Enter" || e.code === "Space") &&
        (currentState === "TITLE" || currentState === "GAME_OVER")
      ) {
        e.preventDefault();
        ensureAudioResumed();
        engine.startNewRun();
        return;
      }

      engine.handleKeyDown(e.code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      engine.handleKeyUp(e.code);
    };

    const handleBlur = () => {
      engine.clearInputs();
    };
    const handleVisibilityChange = () => {
      if (document.hidden) engine.clearInputs();
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      engine.destroy();
      engineRef.current = null;
    };
  }, [isMinigameOpen, handleClose, setLastMinigameResult]);

  if (!isMinigameOpen) return null;

  const bossPercent = hud.boss
    ? Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Starfall Overdrive Arcade"
      className="fixed inset-0 z-[100000] bg-void-black text-starlight-white select-none overflow-hidden touch-none minigame-cursor-native"
      onContextMenu={(e) => {
        e.preventDefault();
        if (hud.state === "PLAYING") {
          engineRef.current?.triggerDash();
        }
      }}
    >
      {/* Full-Bleed 60fps Game Canvas */}
      <canvas
        ref={canvasRef}
        onPointerMove={(e) => {
          engineRef.current?.setPointer(e.clientX, e.clientY, true);
        }}
        onPointerDown={(e) => {
          ensureAudioResumed();
          if (e.button === 2) {
            engineRef.current?.triggerDash();
            return;
          }
          engineRef.current?.setPointer(e.clientX, e.clientY, true);
        }}
        onPointerLeave={() => {
          engineRef.current?.setPointer(window.innerWidth * 0.5, window.innerHeight * 0.78, false);
        }}
        className={`block w-full h-full ${hud.state === "PLAYING" ? "cursor-crosshair" : "cursor-default"}`}
      />

      {/* ── Unobtrusive Floating Top HUD Bar ───────────────────────── */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-5 py-3.5 bg-gradient-to-b from-[#030712]/90 via-[#030712]/55 to-transparent">
        {/* Left: Clean Unboxed Score, Best & Wave Telemetry */}
        <div className="flex items-baseline gap-4 md:gap-6 min-w-0 font-mono tabular-nums">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-slate-400">Score</span>
            <span className="text-lg md:text-xl font-bold text-starlight-gold leading-tight">
              {hud.score.toLocaleString()}
            </span>
          </div>

          <div className="hidden sm:flex flex-col">
            <span className="text-[11px] font-medium text-slate-400">Best</span>
            <span className="text-sm font-semibold text-slate-200 leading-tight">
              {Math.max(hud.highScore, records.bestScore).toLocaleString()}
            </span>
          </div>

          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-slate-400">Wave</span>
            <span className="text-sm font-semibold text-nebula-lavender leading-tight">
              {hud.wave}
            </span>
          </div>

          {hud.combo > 1 && hud.state === "PLAYING" && (
            <div className="flex flex-col min-w-[76px]">
              <span className="text-[11px] font-semibold text-starlight-gold leading-tight">
                {hud.combo} Hit · ×{hud.multiplier}
              </span>
              <div className="mt-1 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-starlight-gold transition-transform duration-75 origin-left"
                  style={{ transform: `scaleX(${hud.comboRatio})` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Center: Active Weapon Buff Status (quiet text + slim bar) */}
        {hud.state === "PLAYING" && hud.weaponMode !== "twin" && !hud.boss && (
          <div className="hidden lg:flex flex-col items-center font-mono">
            <span className="text-xs font-semibold text-starlight-gold">
              {WEAPON_LABELS[hud.weaponMode]}
            </span>
            <div className="mt-1 h-1 w-28 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-starlight-gold origin-left"
                style={{ transform: `scaleX(${hud.weaponRatio})` }}
              />
            </div>
          </div>
        )}

        {/* Right: Hull Integrity, Abilities & Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-3 md:gap-4 shrink-0">
          {hud.state === "PLAYING" && (
            <div className="hidden md:flex items-center gap-4 pr-2 border-r border-white/10 font-mono text-xs tabular-nums">
              {/* Hull Integrity with explicit numeric count + visual pips */}
              <div className="flex items-center gap-2" aria-label={`Hull ${hud.hull} of ${hud.maxHull}`}>
                <span className="text-slate-400">Hull</span>
                <div className="flex items-center gap-1">
                  {Array.from({ length: hud.maxHull }).map((_, i) => (
                    <span
                      key={i}
                      className={`h-2.5 w-3.5 rounded-[2px] transition-colors ${
                        i < hud.hull
                          ? hud.hull <= 1
                            ? "bg-rose-500"
                            : "bg-emerald-400"
                          : "bg-white/15"
                      }`}
                    />
                  ))}
                </div>
                <span className={hud.hull <= 1 ? "text-rose-400 font-semibold" : "text-slate-200"}>
                  {hud.hull}/{hud.maxHull}
                </span>
                {hud.shieldActive && (
                  <span className="inline-flex items-center gap-1 text-sky-400 font-semibold" title="Aegis Shield Active">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Shield</span>
                  </span>
                )}
              </div>

              {/* EMP Nova Charges */}
              <button
                type="button"
                onClick={() => engineRef.current?.triggerEmp()}
                disabled={hud.empCharges <= 0}
                className={`inline-flex items-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-2 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  hud.empCharges > 0
                    ? "border-nebula-violet/45 bg-nebula-violet/15 text-nebula-lavender hover:bg-nebula-violet/25"
                    : "border-white/10 text-slate-500 cursor-not-allowed"
                }`}
                title="Trigger EMP Nova (Key E)"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>EMP {hud.empCharges}</span>
              </button>
            </div>
          )}

          {/* Audio Toggle */}
          <button
            type="button"
            onClick={() => toggleAudioMuted()}
            aria-label={isAudioMuted ? "Unmute sound" : "Mute sound"}
            className="flex items-center justify-center w-11 h-11 rounded-lg border border-white/10 bg-[#070b17]/80 text-slate-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer shrink-0"
          >
            {isAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Pause Toggle */}
          {(hud.state === "PLAYING" || hud.state === "PAUSED") && (
            <button
              type="button"
              onClick={handleTogglePause}
              aria-label={hud.state === "PAUSED" ? "Resume game" : "Pause game"}
              className="flex items-center justify-center w-11 h-11 rounded-lg border border-white/10 bg-[#070b17]/80 text-slate-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer shrink-0"
            >
              {hud.state === "PAUSED" ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          )}

          {/* Exit Button */}
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1.5 px-3.5 h-11 min-w-[44px] rounded-lg border border-white/15 bg-[#070b17]/85 text-xs font-medium text-slate-200 hover:text-white hover:border-white/35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </header>

      {/* ── Boss Integrity Bar (Top Center Below Header) ───────────── */}
      {hud.state === "PLAYING" && hud.boss && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-20 w-[min(460px,calc(100vw-2rem))] px-4 py-2 rounded-xl bg-[#070b17]/92 border border-white/12">
          <div className="flex items-center justify-between text-xs font-mono mb-1.5">
            <span className="font-semibold text-white">{hud.boss.name}</span>
            <span className="text-slate-300 tabular-nums">
              Phase {hud.boss.phase} · {hud.boss.hp}/{hud.boss.maxHp}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full transition-[width,background-color] duration-100 ${
                hud.boss.phase === 2 ? "bg-rose-500" : "bg-nebula-violet"
              }`}
              style={{ width: `${bossPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* ── Wave Announcement Banner (Non-Blocking) ────────────────── */}
      {hud.state === "PLAYING" && hud.waveBanner && (
        <div className="pointer-events-none fixed top-28 left-1/2 -translate-x-1/2 z-20 text-center">
          <p className="font-mono text-sm md:text-base font-semibold tracking-wide text-starlight-gold drop-shadow-[0_2px_16px_rgba(251,191,36,0.55)]">
            {hud.waveBanner}
          </p>
        </div>
      )}

      {/* ── Mobile / Quick-Tap Action Dock (Dash & EMP) ────────────── */}
      {hud.state === "PLAYING" && (
        <div className="fixed bottom-5 right-5 z-20 flex items-center gap-3 md:hidden">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerEmp();
            }}
            disabled={hud.empCharges <= 0}
            aria-label="Trigger EMP Nova"
            className={`w-12 h-12 rounded-xl border font-mono text-xs font-semibold flex flex-col items-center justify-center transition-transform active:scale-95 ${
              hud.empCharges > 0
                ? "border-nebula-violet/60 bg-[#0d1326]/90 text-nebula-lavender"
                : "border-white/10 bg-[#070b17]/70 text-slate-500"
            }`}
          >
            <Zap className="w-4 h-4" />
            <span className="text-[10px] leading-none mt-0.5">{hud.empCharges}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerDash();
            }}
            aria-label="Phase Dash"
            className={`w-14 h-14 rounded-xl border font-mono text-xs font-semibold flex flex-col items-center justify-center transition-transform active:scale-95 ${
              hud.dashReady
                ? "border-starlight-gold/70 bg-starlight-gold/20 text-starlight-gold"
                : "border-white/15 bg-[#070b17]/80 text-slate-400"
            }`}
          >
            <span>Dash</span>
          </button>
        </div>
      )}

      {/* ── Compact Mobile Hull Strip (Bottom Left on Small Screens) ─ */}
      {hud.state === "PLAYING" && (
        <div className="pointer-events-none fixed bottom-5 left-5 z-20 flex md:hidden items-center gap-2 font-mono text-xs tabular-nums">
          <span className="text-slate-400">Hull {hud.hull}/{hud.maxHull}</span>
          {hud.shieldActive && <span className="text-sky-400">· Shield</span>}
        </div>
      )}

      {/* ── TITLE OVERLAY (Framed cleanly below ARIA's live showcase hover zone) ── */}
      {hud.state === "TITLE" && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-6 pt-32 sm:pt-36 bg-[#030712]/35 pointer-events-none">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-white/12 bg-[#070b17]/94 p-6 md:p-7 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.9)] text-center">
            <h1 className="font-mono text-3xl md:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Starfall Overdrive
            </h1>

            <p className="mt-2.5 font-sans text-sm text-slate-300 leading-relaxed">
              Fly as ARIA through fast-escalating squadrons, graze enemy fire to multiply your
              combo, and break multi-phase cosmic bosses.
            </p>

            {/* Unboxed Local Records Metadata */}
            {records.bestScore > 0 && (
              <div className="mt-4 flex items-center justify-center gap-2.5 text-xs font-mono tabular-nums text-slate-400">
                <span>
                  Best <strong className="text-starlight-gold">{records.bestScore.toLocaleString()}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Top Wave <strong className="text-slate-200">{records.bestWave}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Best Combo <strong className="text-slate-200">{records.bestCombo}</strong>
                </span>
              </div>
            )}

            {/* Clean Control Legend */}
            <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-3 gap-3 text-left font-sans text-xs">
              <div>
                <div className="font-mono text-[11px] font-semibold text-slate-200">Move</div>
                <div className="text-slate-400 mt-0.5">Mouse, Touch, or WASD</div>
              </div>
              <div>
                <div className="font-mono text-[11px] font-semibold text-slate-200">Phase Dash</div>
                <div className="text-slate-400 mt-0.5">Space or Right-Click</div>
              </div>
              <div>
                <div className="font-mono text-[11px] font-semibold text-slate-200">EMP Nova</div>
                <div className="text-slate-400 mt-0.5">Key E (clears bullets)</div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className="min-h-[44px] px-6 py-2.5 rounded-lg bg-starlight-gold text-void-black font-mono text-sm font-bold hover:bg-amber-300 active:scale-[0.98] transition-[background-color,transform] cursor-pointer whitespace-nowrap shrink-0"
              >
                Start Mission
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-white/15 text-slate-300 hover:text-white hover:border-white/30 font-mono text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Return to Site
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PAUSED OVERLAY ─────────────────────────────────────────── */}
      {hud.state === "PAUSED" && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#030712]/78">
          <div className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#070b17]/96 p-7 text-center shadow-[0_24px_64px_-12px_rgba(0,0,0,0.9)]">
            <h2 className="font-mono text-2xl font-bold text-white">Mission Paused</h2>
            <p className="mt-2 font-mono text-xs text-slate-400 tabular-nums">
              Wave {hud.wave} · Score {hud.score.toLocaleString()}
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-starlight-gold text-void-black font-mono text-sm font-bold hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-lg border border-white/15 text-slate-200 hover:text-white hover:border-white/30 font-mono text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-lg text-slate-400 hover:text-white font-mono text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                Return to Site
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── GAME OVER OVERLAY ──────────────────────────────────────── */}
      {hud.state === "GAME_OVER" && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#030712]/80">
          <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#070b17]/96 p-7 md:p-8 text-center shadow-[0_24px_64px_-12px_rgba(0,0,0,0.92)]">
            <h2 className="font-mono text-2xl md:text-3xl font-bold text-white">
              Mission Complete
            </h2>

            {hud.isNewRecord && hud.score > 0 && (
              <p className="mt-1.5 font-mono text-xs font-semibold text-emerald-400">
                New Personal Best Achieved
              </p>
            )}

            <div className="mt-5 font-mono tabular-nums">
              <div className="text-xs text-slate-400">Final Score</div>
              <div className="text-4xl font-bold text-starlight-gold mt-1">
                {hud.score.toLocaleString()}
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-2 gap-y-4 gap-x-6 text-left font-mono tabular-nums">
              <div>
                <div className="text-[11px] text-slate-400">Personal Best</div>
                <div className="text-sm font-semibold text-white mt-0.5">
                  {Math.max(hud.score, hud.highScore).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Wave Reached</div>
                <div className="text-sm font-semibold text-nebula-lavender mt-0.5">
                  Wave {hud.wave}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Peak Combo</div>
                <div className="text-sm font-semibold text-slate-200 mt-0.5">
                  {hud.stats.maxCombo} Hits
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Defeated · Grazes</div>
                <div className="text-sm font-semibold text-slate-200 mt-0.5">
                  {hud.stats.enemiesDefeated} · {hud.stats.grazes}
                </div>
              </div>
            </div>

            <div className="mt-7 flex items-center justify-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 rounded-lg bg-starlight-gold text-void-black font-mono text-sm font-bold hover:bg-amber-300 active:scale-[0.98] transition-[background-color,transform] cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-white/15 text-slate-300 hover:text-white hover:border-white/30 font-mono text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Return to Site
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

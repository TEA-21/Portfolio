"use client";

/**
 * components/ui/FlyingMascotCompanion.tsx
 *
 * Interactive Flying 16-Bit Pixel-Art Astronaut Companion ("ARIA Cadet").
 *
 * KEY ARCHITECTURE & GUARDRAILS:
 * ──────────────────────────────
 * 1. Non-Blocking Pointer Events: Outer container is `fixed inset-0 pointer-events-none z-[99998]`.
 *    `pointer-events-auto` applied strictly to interactive hitboxes.
 * 2. SSR-Safe Window Access: `posRef` initialized safely and set inside `useEffect`.
 * 3. Zero-Re-Render Physics: `useRef` for kinematics + direct DOM `translate3d` transforms.
 * 4. Direct Mascot Click: Opens the 3-option ARIA Command HUD immediately (no flyby).
 * 5. Global Click-and-Hold Summon (450ms):
 *    - Collapsing circular targeting reticle contracts around cursor.
 *    - Canceled cleanly if pointer releases early or drags > 8px.
 *    - Suppressed on interactive UI elements (buttons, links, Three.js canvas, modals).
 *    - On lock-in (450ms): Mascot rushes to target, executes orbital flyby, performs 360 somersault,
 *      and comes to dead stop (HUD remains closed until mascot is clicked).
 * 6. Simplified 3-Option Command Window: Speed Run, Chat, Mini Game.
 * 7. Modal Avoidance: Keeps mascot strictly outside `#project-detail-modal-panel`.
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import { X, Compass, MessageSquare, Gamepad2, ChevronRight } from "lucide-react";
import { PixelAstronaut, AstronautPose } from "./PixelAstronaut";
import {
  usePortfolioStore,
  usePortfolioStoreApi,
  SPEED_RUN_PROJECTS,
  SPEED_RUN_ONELINERS,
} from "@/lib/store";
import {
  playRetroJumpSound,
  playRetroBounceSound,
  playRetroCoinSound,
  playRetroMenuSound,
  playRetroSpeechBlip,
  playWarpJumpSound,
  playRickMortyPortalSound,
  playComedicEjectSound,
  playComedicRetchSound,
  stopCutsceneAudio,
  ensureAudioResumed,
} from "@/lib/audio";
import { MascotSpeechBubble } from "./MascotSpeechBubble";
import {
  DialogueShuffleBag,
  DialogueItem,
  SKILL_REACTIONS,
  POKE_REACTIONS,
  PROJECT_CHEER_REACTIONS,
  SECTION_REACTIONS,
  MINIGAME_INVITES,
} from "@/lib/mascot-dialogues";
import { sampleFlightSwoop } from "./mascotFlightRoute";

interface AcrobaticRoutine {
  phase: "none" | "turn" | "approach" | "flyby";
  approachSide: "left" | "right";
  targetX: number;
  targetY: number;
  radius: number;
  elapsed: number;
  duration: number;
  startP: number;
  tilt: number;
  handoffPos: { x: number; y: number };
  handoffTilt: number;
  startTilt: number;
  targetTilt: number;
  turnElapsed: number;
  turnDuration: number;
  nextPhase?: "approach" | "flyby";
}

type StuntType = "none" | "path_loop" | "barrel_roll" | "turbo_boost" | "slingshot_surge";

interface ScheduledStunt {
  type: StuntType;
  triggerProgress: number;
  triggered: boolean;
}

interface PathLoopState {
  active: boolean;
  centerX: number;
  centerY: number;
  radius: number;
  startAngle: number;
  direction: 1 | -1;
  elapsed: number;
  duration: number;
  tiltOffset: number;
}

interface SurgeState {
  active: boolean;
  elapsed: number;
  duration: number;
  deflectionDir: 1 | -1;
}

interface TurboState {
  active: boolean;
  elapsed: number;
  duration: number;
}

interface RoamKinematics {
  active: boolean;
  phase: "resting" | "flying";
  restDuration: number;
  restElapsed: number;
  flightElapsed: number;
  flightMaxDuration: number;
  targetX: number;
  targetY: number;
  speed: number;
  baseSpeed: number;
  curvature: number;
  curveDirection: 1 | -1;
  isSCurve: boolean;
  inflectionTriggered: boolean;
  inflectionThreshold: number;
  stunts: ScheduledStunt[];
  pathLoop: PathLoopState;
  surge: SurgeState;
  turbo: TurboState;
  isSpinning: boolean;
  spinAngle: number;
  spinElapsed: number;
  spinDuration: number;
  spinDirection: 1 | -1;
}

export function FlyingMascotCompanion() {
  const [isReady, setIsReady] = useState(false);
  const [pose, setPose] = useState<AstronautPose>("idle");
  const poseRef = useRef<AstronautPose>("idle");

  // Zero-re-render pose updater (Refinement 4)
  const updatePose = (newPose: AstronautPose) => {
    if (poseRef.current !== newPose) {
      poseRef.current = newPose;
      setPose(newPose);
    }
  };

  const [isHUDOpen, setIsHUDOpen] = useState(false);
  const [isNearCursor, setIsNearCursor] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const isNearCursorRef = useRef(false);
  const isHUDOpenRef = useRef(isHUDOpen);
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const hasTriggeredMinigameInviteRef = useRef(false);

  useEffect(() => {
    isHUDOpenRef.current = isHUDOpen;
  }, [isHUDOpen]);

  // Store bindings
  const storeApi = usePortfolioStoreApi();
  const startSolarTour = usePortfolioStore((s) => s.startSolarTour);
  const isMinigameOpen = usePortfolioStore((s) => s.isMinigameOpen);
  const setMinigameOpen = usePortfolioStore((s) => s.setMinigameOpen);
  const setFlythroughActive = usePortfolioStore((s) => s.setFlythroughActive);

  // Phase 38 & 44: Cinematic Warp Cutscene Orchestration (Rick & Morty Portal Warp-In & Warp-Out)
  type CutscenePhase =
    | "none"
    | "warp_in_loop"
    | "warp_in_portal"
    | "warp_out_portal"
    | "warp_out_spew"
    | "warp_out_puke"
    | "warp_out_dizzy";

  const [cutscenePhase, setCutscenePhase] = useState<CutscenePhase>("none");
  const cutscenePhaseRef = useRef<CutscenePhase>("none");
  const loopRafRef = useRef<number | null>(null);
  const [cutsceneQuip, setCutsceneQuip] = useState<string | null>(null);
  const [rickMortyPortalPos, setRickMortyPortalPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const skipArmedRef = useRef(false);
  const cutsceneTimerRef = useRef<NodeJS.Timeout | null>(null);
  const wasMinigameOpenRef = useRef(false);
  const isSpeedRunActive = usePortfolioStore((s) => s.isSpeedRunActive);
  const speedRunStepIndex = usePortfolioStore((s) => s.speedRunStepIndex);
  const speedRunProjects = usePortfolioStore((s) => s.speedRunProjects);
  const startSpeedRunTour = usePortfolioStore((s) => s.startSpeedRunTour);
  const endSpeedRunTour = usePortfolioStore((s) => s.endSpeedRunTour);
  const setSelectedProjectId = usePortfolioStore((s) => s.setSelectedProjectId);
  const selectedProjectId = usePortfolioStore((s) => s.selectedProjectId);

  // Expressive True Chibi Gaze & Interactive Engine State
  const [cursorGaze, setCursorGaze] = useState<"center" | "left" | "right" | "up" | "down" | undefined>(undefined);
  const cursorGazeRef = useRef<"center" | "left" | "right" | "up" | "down" | undefined>(undefined);
  const lastActiveTimeRef = useRef(performance.now());
  const pokeCountRef = useRef(0);
  const lastPokeTimeRef = useRef(0);
  const lastInspectTimeRef = useRef(0);
  const lastSelectedProjRef = useRef<string | null>(null);

  // Project Node Inspection Cheer Reaction
  useEffect(() => {
    if (selectedProjectId && selectedProjectId !== lastSelectedProjRef.current) {
      lastSelectedProjRef.current = selectedProjectId;
      if (!storeApi.getState().isSpeedRunActive) {
        updatePose("cheer");
        const cheerQuip = PROJECT_CHEER_REACTIONS[Math.floor(Math.random() * PROJECT_CHEER_REACTIONS.length)];
        setTourSpeech(cheerQuip);
        clearTourTimeouts();
        const cheerTimer = setTimeout(() => {
          if (poseRef.current === "cheer") updatePose("idle");
        }, 1500);
        const speechTimer = setTimeout(() => {
          setTourSpeech(null);
        }, 4500);
        tourTimeoutRef.current.push(cheerTimer, speechTimer);
      }
    } else if (!selectedProjectId) {
      lastSelectedProjRef.current = null;
    }
  }, [selectedProjectId, storeApi]);

  // Speed Run Tour state
  const tourRef = useRef<{
    phase: "idle" | "descent" | "oneliner" | "homing" | "report-open" | "celebrating";
    currentProjectId: string | null;
    speechText: string | null;
    settleCheckCount: number;
    lastSectionTop: number;
  }>({
    phase: "idle",
    currentProjectId: null,
    speechText: null,
    settleCheckCount: 0,
    lastSectionTop: 0,
  });

  const [tourSpeech, setTourSpeech] = useState<string | null>(null);
  const tourTimeoutRef = useRef<NodeJS.Timeout[]>([]);

  const clearTourTimeouts = () => {
    tourTimeoutRef.current.forEach((t) => clearTimeout(t));
    tourTimeoutRef.current = [];
  };

  // Edge awareness positioning
  const [isNearRight, setIsNearRight] = useState(true);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [isNearTop, setIsNearTop] = useState(false);
  const [isNearLeft, setIsNearLeft] = useState(false);
  const isNearRightRef = useRef(true);
  const isNearBottomRef = useRef(true);
  const isNearTopRef = useRef(false);
  const isNearLeftRef = useRef(false);

  const updateEdgeAwareness = (x: number, y: number) => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const nearRight = x > vw / 2;
    const nearBottom = y > vh / 2;
    const nearTop = y < 160;
    const nearLeft = x < 110;

    if (isNearRightRef.current !== nearRight) {
      isNearRightRef.current = nearRight;
      setIsNearRight(nearRight);
    }
    if (isNearBottomRef.current !== nearBottom) {
      isNearBottomRef.current = nearBottom;
      setIsNearBottom(nearBottom);
    }
    if (isNearTopRef.current !== nearTop) {
      isNearTopRef.current = nearTop;
      setIsNearTop(nearTop);
    }
    if (isNearLeftRef.current !== nearLeft) {
      isNearLeftRef.current = nearLeft;
      setIsNearLeft(nearLeft);
    }
  };

  // ── Mascot Cartoon Speech Bubble Controller ─────────────────────────
  const shuffleBagRef = useRef<DialogueShuffleBag | null>(null);
  const [activeDialogue, setActiveDialogue] = useState<DialogueItem | null>(null);
  const [isSpeechBubbleVisible, setIsSpeechBubbleVisible] = useState(false);
  const [isMascotWiggling, setIsMascotWiggling] = useState(false);
  const bubbleHoveredRef = useRef(false);
  const speechDurationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSpeechTimeRef = useRef(0);

  useEffect(() => {
    shuffleBagRef.current = new DialogueShuffleBag();
  }, []);

  const triggerDialogueDuringBreak = () => {
    const state = storeApi.getState();
    const now = performance.now();
    // Cooldown check: at least 14 seconds between dialogues unless triggered manually
    if (now - lastSpeechTimeRef.current < 14000) return;

    if (
      isHUDOpen ||
      state.isSpeedRunActive ||
      state.isMinigameOpen ||
      state.isSolarTourActive ||
      isDraggingRef.current ||
      isHoveredRef.current ||
      acrobatRef.current.phase !== "none"
    ) {
      return;
    }

    if (!shuffleBagRef.current) return;
    const nextItem = shuffleBagRef.current.next();
    setActiveDialogue(nextItem);
    setIsSpeechBubbleVisible(true);
    lastSpeechTimeRef.current = now;
    playRetroSpeechBlip();

    setIsMascotWiggling(true);
    setTimeout(() => setIsMascotWiggling(false), 500);

    const durationMs = Math.min(11000, Math.max(6000, nextItem.text.length * 85));
    // Keep ARIA resting during speech
    roamRef.current.restDuration = Math.max(
      roamRef.current.restDuration,
      roamRef.current.restElapsed + durationMs / 1000 + 2.5
    );

    if (speechDurationTimerRef.current) clearTimeout(speechDurationTimerRef.current);
    speechDurationTimerRef.current = setTimeout(() => {
      if (!bubbleHoveredRef.current) {
        setIsSpeechBubbleVisible(false);
      }
    }, durationMs);
  };

  // Initial welcome speech on load (1.5s delay onboarding intro pointing to MENU)
  useEffect(() => {
    if (!isReady) return;
    const initialTimer = setTimeout(() => {
      const state = storeApi.getState();
      if (
        isHUDOpenRef.current ||
        state.isMinigameOpen ||
        state.isSpeedRunActive ||
        state.isSolarTourActive
      ) {
        return;
      }

      const introItem: DialogueItem = {
        id: "aria_onboarding_menu_intro",
        category: "cadet_quips",
        categoryLabel: "SYSTEM PROTOCOL",
        badgeColor: "#8b5cf6",
        text: "Greetings, Explorer! I'm ARIA. Click my MENU button above for a 30s Speed Run tour, AI chat, or the arcade minigame! 🚀",
      };

      setActiveDialogue(introItem);
      setIsSpeechBubbleVisible(true);
      lastSpeechTimeRef.current = performance.now();
      playRetroSpeechBlip();
      setIsMascotWiggling(true);
      setTimeout(() => setIsMascotWiggling(false), 500);

      // Keep speech bubble visible for 13s to ensure user notices and reads the guidance
      const durationMs = 13000;
      roamRef.current.restDuration = Math.max(
        roamRef.current.restDuration,
        roamRef.current.restElapsed + durationMs / 1000 + 2.5
      );

      if (speechDurationTimerRef.current) clearTimeout(speechDurationTimerRef.current);
      speechDurationTimerRef.current = setTimeout(() => {
        if (!bubbleHoveredRef.current) {
          setIsSpeechBubbleVisible(false);
        }
      }, durationMs);
    }, 1500);

    return () => {
      clearTimeout(initialTimer);
      if (speechDurationTimerRef.current) clearTimeout(speechDurationTimerRef.current);
    };
  }, [isReady]);

  // ── 25-Second Proactive User Engagement Minigame Invite (Once per session) ──
  useEffect(() => {
    if (!isReady) return;

    let retryTimer: NodeJS.Timeout | null = null;
    const engagementTimer = setTimeout(() => {
      const tryShowInvite = () => {
        if (hasTriggeredMinigameInviteRef.current) return;
        const state = storeApi.getState();
        if (
          isHUDOpenRef.current ||
          state.isMinigameOpen ||
          state.isSpeedRunActive ||
          state.isSolarTourActive
        ) {
          // If HUD or minigame is currently active, retry after 4 seconds
          retryTimer = setTimeout(tryShowInvite, 4000);
          return;
        }

        hasTriggeredMinigameInviteRef.current = true;
        const randomInvite =
          MINIGAME_INVITES[Math.floor(Math.random() * MINIGAME_INVITES.length)];
        const inviteItem: DialogueItem = {
          id: "minigame_proactive_invite",
          category: "cadet_quips",
          categoryLabel: "MINIGAME RADAR",
          badgeColor: "#fbbf24",
          text: randomInvite,
        };

        setActiveDialogue(inviteItem);
        setIsSpeechBubbleVisible(true);
        lastSpeechTimeRef.current = performance.now();
        playRetroSpeechBlip();
        setIsMascotWiggling(true);
        setTimeout(() => setIsMascotWiggling(false), 500);

        const durationMs = Math.min(12000, Math.max(7000, randomInvite.length * 85));
        roamRef.current.restDuration = Math.max(
          roamRef.current.restDuration,
          roamRef.current.restElapsed + durationMs / 1000 + 2.5
        );

        if (speechDurationTimerRef.current) clearTimeout(speechDurationTimerRef.current);
        speechDurationTimerRef.current = setTimeout(() => {
          if (!bubbleHoveredRef.current) {
            setIsSpeechBubbleVisible(false);
          }
        }, durationMs);
      };

      tryShowInvite();
    }, 25000);

    return () => {
      clearTimeout(engagementTimer);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [isReady]);

  const handleCycleDialogue = () => {
    if (!shuffleBagRef.current) return;
    const nextItem = shuffleBagRef.current.next();
    setActiveDialogue(nextItem);
    lastSpeechTimeRef.current = performance.now();
    playRetroSpeechBlip();

    const durationMs = Math.min(11000, Math.max(6000, nextItem.text.length * 85));
    roamRef.current.restDuration = Math.max(
      roamRef.current.restDuration,
      roamRef.current.restElapsed + durationMs / 1000 + 2.5
    );

    if (speechDurationTimerRef.current) clearTimeout(speechDurationTimerRef.current);
    speechDurationTimerRef.current = setTimeout(() => {
      if (!bubbleHoveredRef.current) {
        setIsSpeechBubbleVisible(false);
      }
    }, durationMs);
  };

  const handleDismissSpeech = () => {
    setIsSpeechBubbleVisible(false);
    if (speechDurationTimerRef.current) clearTimeout(speechDurationTimerRef.current);
  };

  // DOM refs for zero-re-render animation
  const astronautRef = useRef<HTMLDivElement>(null);
  const spriteWrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Reticle DOM refs (Zero-re-render collapsing circle)
  const reticleRef = useRef<HTMLDivElement>(null);
  const reticleCircleRef = useRef<SVGCircleElement>(null);
  const reticleLabelRef = useRef<HTMLDivElement>(null);

  // Kinematic state in refs
  const posRef = useRef({ x: 0, y: 0 });
  const velRef = useRef({ vx: 0, vy: 0 });
  const flipXRef = useRef(false);
  const isDraggingRef = useRef(false);
  const isHoveredRef = useRef(false);
  const idleTimeRef = useRef(0);
  const dragStartRef = useRef({ clientX: 0, clientY: 0, posX: 0, posY: 0 });
  const totalDragDistanceRef = useRef(0);
  const dragVelocityHistoryRef = useRef<Array<{ x: number; y: number; time: number }>>([]);
  const lastTimeRef = useRef(0);
  const isSpinningRef = useRef(false);
  const spinAngleRef = useRef(0);

  // Click-and-Hold Summon state machine
  const holdStateRef = useRef<{
    active: boolean;
    startTime: number;
    startX: number;
    startY: number;
    locked: boolean;
    lockTime: number;
  }>({
    active: false,
    startTime: 0,
    startX: 0,
    startY: 0,
    locked: false,
    lockTime: 0,
  });

  // Cinematic Acrobatic Flyby state machine
  const acrobatRef = useRef<AcrobaticRoutine>({
    phase: "none",
    approachSide: "left",
    targetX: 0,
    targetY: 0,
    radius: 72,
    elapsed: 0,
    duration: 1.6,
    startP: 0,
    tilt: 0,
    handoffPos: { x: 0, y: 0 },
    handoffTilt: 0,
    startTilt: 0,
    targetTilt: 0,
    turnElapsed: 0,
    turnDuration: 0.18,
    nextPhase: "approach",
  });

  // Timestamp for audio bounce cooldown (150ms debounce) (Refinement 3)
  const lastBounceTimeRef = useRef(0);
  const bounceTimeRef = useRef(0);

  // Autonomous Roaming Kinematics state machine
  const roamRef = useRef<RoamKinematics>({
    active: false,
    phase: "resting",
    restDuration: 12.0,
    restElapsed: 0,
    flightElapsed: 0,
    flightMaxDuration: 3.5,
    targetX: 0,
    targetY: 0,
    speed: 5.0,
    baseSpeed: 5.0,
    curvature: 0.5,
    curveDirection: 1,
    isSCurve: false,
    inflectionTriggered: false,
    inflectionThreshold: 0.5,
    stunts: [],
    pathLoop: {
      active: false,
      centerX: 0,
      centerY: 0,
      radius: 70,
      startAngle: 0,
      direction: 1,
      elapsed: 0,
      duration: 0.75,
      tiltOffset: 0,
    },
    surge: {
      active: false,
      elapsed: 0,
      duration: 0.50,
      deflectionDir: 1,
    },
    turbo: {
      active: false,
      elapsed: 0,
      duration: 0.65,
    },
    isSpinning: false,
    spinAngle: 0,
    spinElapsed: 0,
    spinDuration: 0.38,
    spinDirection: 1,
  });

  // Clean Guardrail Interruption Reset (Refinement 5)
  const resetRoamToIdle = (roam: RoamKinematics) => {
    roam.phase = "resting";
    roam.restElapsed = 0;
    roam.flightElapsed = 0;
    roam.isSpinning = false;
    roam.spinAngle = 0;
    roam.spinElapsed = 0;
    roam.pathLoop.active = false;
    roam.surge.active = false;
    roam.turbo.active = false;
    roam.stunts = [];
    isSpinningRef.current = false;
    spinAngleRef.current = 0;
    if (poseRef.current === "thrust" && !isDraggingRef.current && acrobatRef.current.phase === "none") {
      updatePose("idle");
    }
    setTimeout(triggerDialogueDuringBreak, 900);
  };

  // Particle pool for jetpack exhaust & TotM retro square shards
  const particlesRef = useRef<
    Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string; size?: number }>
  >([]);

  // -------------------------------------------------------------------------
  // 1. SSR-Safe Initialization
  // -------------------------------------------------------------------------
  useEffect(() => {
    const defaultX = Math.max(20, window.innerWidth - 100);
    const defaultY = Math.max(20, window.innerHeight - 150);
    posRef.current = { x: defaultX, y: defaultY };
    updateEdgeAwareness(defaultX, defaultY);
    setIsReady(true);
    lastTimeRef.current = performance.now();

    const handleResize = () => {
      const maxX = Math.max(20, window.innerWidth - 80);
      const maxY = Math.max(20, window.innerHeight - 90);
      posRef.current.x = Math.min(Math.max(20, posRef.current.x), maxX);
      posRef.current.y = Math.min(Math.max(20, posRef.current.y), maxY);
      updateEdgeAwareness(posRef.current.x, posRef.current.y);
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // -------------------------------------------------------------------------
  // 2. Global Click-and-Hold Summon Listener (450ms)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!isReady) return;

    const isInteractiveElement = (target: EventTarget | null): boolean => {
      if (!target || typeof (target as Element).closest !== "function") return false;
      return !!(target as Element).closest(
        'button, a, input, textarea, select, [role="button"], [title*="ARIA Cadet"], #interactive-project-web canvas, #project-detail-modal-panel'
      );
    };

    const handleGlobalPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const target = e.target as HTMLElement | null;
      if (isInteractiveElement(target)) return;

      const state = storeApi.getState();
      if (state.isMinigameOpen || state.isSolarTourActive) return;

      // Clean Guardrail Interruption Reset (Refinement 5)
      resetRoamToIdle(roamRef.current);
      setIsSpeechBubbleVisible(false);

      if (state.isSpeedRunActive) {
        state.endSpeedRunTour();
        clearTourTimeouts();
        setTourSpeech(null);
        tourRef.current.phase = "idle";
      }

      holdStateRef.current = {
        active: true,
        startTime: performance.now(),
        startX: e.clientX,
        startY: e.clientY,
        locked: false,
        lockTime: 0,
      };
    };

    const handleGlobalPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      lastActiveTimeRef.current = now;
      if (poseRef.current === "snooze") {
        updatePose("idle");
      }

      // Proximity cursor gaze tracking (40px to 220px)
      const mascotCenterX = posRef.current.x + 29;
      const mascotCenterY = posRef.current.y + 29;
      const dx = e.clientX - mascotCenterX;
      const dy = e.clientY - mascotCenterY;
      const dist = Math.hypot(dx, dy);

      lastMousePosRef.current = { x: e.clientX, y: e.clientY };

      // Proximity detection when cursor is within 120px of mascot position
      const isNear = dist <= 120;
      if (isNearCursorRef.current !== isNear) {
        isNearCursorRef.current = isNear;
        setIsNearCursor(isNear);
      }

      let nextGaze: "center" | "left" | "right" | "up" | "down" | undefined = undefined;
      if (dist >= 40 && dist <= 220) {
        if (Math.abs(dx) > Math.abs(dy)) {
          nextGaze = dx < 0 ? "left" : "right";
        } else {
          nextGaze = dy < 0 ? "up" : "down";
        }
      }

      if (cursorGazeRef.current !== nextGaze) {
        cursorGazeRef.current = nextGaze;
        setCursorGaze(nextGaze);
      }

      if (!holdStateRef.current.active) return;
      const hdx = e.clientX - holdStateRef.current.startX;
      const hdy = e.clientY - holdStateRef.current.startY;
      if (Math.hypot(hdx, hdy) > 8) {
        // Drag detected: cancel summon hold
        holdStateRef.current.active = false;
        if (reticleRef.current) reticleRef.current.style.display = "none";
      }
    };

    const handleGlobalPointerUp = () => {
      lastActiveTimeRef.current = performance.now();
      if (holdStateRef.current.active) {
        // Released before 450ms: cancel summon hold
        holdStateRef.current.active = false;
        if (reticleRef.current) reticleRef.current.style.display = "none";
      }
    };

    const handleUserActivity = () => {
      lastActiveTimeRef.current = performance.now();
      if (poseRef.current === "snooze") {
        updatePose("idle");
      }
    };

    // Component Observer Engine (Skills, Dossier, Projects Hover Reactivity)
    const handleComponentInspect = (e: MouseEvent) => {
      const now = performance.now();
      if (now - lastInspectTimeRef.current < 10000) return;
      if (
        isDraggingRef.current ||
        isHUDOpen ||
        storeApi.getState().isSpeedRunActive ||
        storeApi.getState().isMinigameOpen ||
        storeApi.getState().isSolarTourActive ||
        acrobatRef.current.phase !== "none"
      ) {
        return;
      }

      const target = (e.target as HTMLElement)?.closest?.("[data-mascot-interest], .skill-badge") as HTMLElement | null;
      if (!target) return;

      const interestType = target.getAttribute("data-mascot-interest");
      const skillName = target.getAttribute("data-skill-name") || target.innerText?.trim().toLowerCase();

      let quip: string | null = null;

      if (interestType === "dossier") {
        quip = SECTION_REACTIONS.dossier;
      } else if (interestType === "projects") {
        quip = SECTION_REACTIONS.projects;
      } else if (interestType === "skills") {
        quip = SECTION_REACTIONS.skills;
      } else if (skillName) {
        const matchedKey = Object.keys(SKILL_REACTIONS).find((k) =>
          skillName.includes(k) || k.includes(skillName)
        );
        if (matchedKey) {
          const list = SKILL_REACTIONS[matchedKey];
          quip = list[Math.floor(Math.random() * list.length)];
        }
      }

      if (!quip) return;

      lastInspectTimeRef.current = now;
      lastActiveTimeRef.current = now;

      // Mascot swoops nearby target element
      const rect = target.getBoundingClientRect();
      const targetMascotX = Math.max(20, Math.min(window.innerWidth - 80, rect.right + 15));
      const targetMascotY = Math.max(20, Math.min(window.innerHeight - 80, rect.top - 15));

      velRef.current = {
        vx: Math.max(-12, Math.min(12, (targetMascotX - posRef.current.x) * 0.18)),
        vy: Math.max(-12, Math.min(12, (targetMascotY - posRef.current.y) * 0.18)),
      };

      updatePose("scan");
      setTourSpeech(quip);
      clearTourTimeouts();

      const tScan = setTimeout(() => {
        if (poseRef.current === "scan") updatePose("idle");
      }, 1800);

      const tSpeech = setTimeout(() => {
        setTourSpeech(null);
      }, 5000);

      tourTimeoutRef.current.push(tScan, tSpeech);
    };

    const handleCustomInspect = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const now = performance.now();
      if (!detail?.force && now - lastInspectTimeRef.current < 10000) return;
      lastInspectTimeRef.current = now;
      lastActiveTimeRef.current = now;
      const quip = detail?.text || detail?.quip;
      if (!quip) return;

      updatePose("scan");
      setTourSpeech(quip);
      clearTourTimeouts();

      const tScan = setTimeout(() => {
        if (poseRef.current === "scan") updatePose("idle");
      }, 1800);

      const tSpeech = setTimeout(() => {
        setTourSpeech(null);
      }, 5000);

      tourTimeoutRef.current.push(tScan, tSpeech);
    };

    const handleWindowPointerLeave = () => {
      lastMousePosRef.current = null;
      if (isNearCursorRef.current) {
        isNearCursorRef.current = false;
        setIsNearCursor(false);
      }
    };

    window.addEventListener("pointerdown", handleGlobalPointerDown);
    window.addEventListener("pointermove", handleGlobalPointerMove);
    window.addEventListener("pointerup", handleGlobalPointerUp);
    window.addEventListener("pointercancel", handleGlobalPointerUp);
    window.addEventListener("pointerleave", handleWindowPointerLeave);
    window.addEventListener("keydown", handleUserActivity, { passive: true });
    window.addEventListener("scroll", handleUserActivity, { passive: true });
    document.addEventListener("mouseover", handleComponentInspect, { passive: true });
    window.addEventListener("mascot-inspect-component", handleCustomInspect);

    return () => {
      window.removeEventListener("pointerdown", handleGlobalPointerDown);
      window.removeEventListener("pointermove", handleGlobalPointerMove);
      window.removeEventListener("pointerup", handleGlobalPointerUp);
      window.removeEventListener("pointercancel", handleGlobalPointerUp);
      window.removeEventListener("pointerleave", handleWindowPointerLeave);
      window.removeEventListener("keydown", handleUserActivity);
      window.removeEventListener("scroll", handleUserActivity);
      document.removeEventListener("mouseover", handleComponentInspect);
      window.removeEventListener("mascot-inspect-component", handleCustomInspect);
    };
  }, [isReady, storeApi]);

  // ── Close Command HUD on Outside Click ──
  useEffect(() => {
    if (!isHUDOpen) return;
    const handleOutsideClick = (e: PointerEvent | MouseEvent) => {
      const target = e.target;
      if (target && target instanceof Node) {
        if (
          hudRef.current?.contains(target) ||
          menuBtnRef.current?.contains(target) ||
          astronautRef.current?.contains(target)
        ) {
          return;
        }
      }
      setIsHUDOpen(false);
    };
    window.addEventListener("pointerdown", handleOutsideClick, true);
    return () => {
      window.removeEventListener("pointerdown", handleOutsideClick, true);
    };
  }, [isHUDOpen]);

  // -------------------------------------------------------------------------
  // 3. Listen for AI Transmitting State from MascotChat
  // -------------------------------------------------------------------------
  useEffect(() => {
    const handleTransmitting = (e: Event) => {
      const isTransmitting = (e as CustomEvent).detail;
      if (isTransmitting) {
        updatePose("transmitting");
      } else if (!isDraggingRef.current && !isSpinningRef.current && acrobatRef.current.phase === "none") {
        updatePose("idle");
      }
    };

    window.addEventListener("mascot-transmitting", handleTransmitting);

    const handleSummonToBio = () => {
      const el = document.getElementById("bio-details-section");
      if (el) {
        const rect = el.getBoundingClientRect();
        const targetX = Math.max(30, Math.min(window.innerWidth - 100, rect.left + 80));
        const targetY = Math.max(40, Math.min(window.innerHeight - 120, rect.top + 160));
        const dx = targetX - posRef.current.x;
        const dy = targetY - posRef.current.y;
        velRef.current = { vx: dx * 0.08, vy: dy * 0.08 };
        playRetroJumpSound();
        updatePose("thrust");
        setTimeout(() => updatePose("idle"), 2000);
      }
    };

    window.addEventListener("summon-mascot-to-bio", handleSummonToBio);
    return () => {
      window.removeEventListener("mascot-transmitting", handleTransmitting);
      window.removeEventListener("summon-mascot-to-bio", handleSummonToBio);
    };
  }, []);

  // -------------------------------------------------------------------------
  // 3b. Speed Run Tour: Step Watcher & Completion Handler
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!isSpeedRunActive) {
      clearTourTimeouts();
      setTourSpeech(null);
      tourRef.current.phase = "idle";
      return;
    }

    const pList = speedRunProjects.length > 0 ? speedRunProjects : SPEED_RUN_PROJECTS;
    const projectId = pList[speedRunStepIndex] || pList[0];
    const oneliner = SPEED_RUN_ONELINERS[projectId] || `Inspecting project: ${projectId}`;

    // If we are already descended or progressing through subsequent steps:
    if (tourRef.current.phase !== "descent") {
      clearTourTimeouts();
      tourRef.current.phase = "oneliner";
      tourRef.current.currentProjectId = projectId;
      setTourSpeech(oneliner);
      updatePose("idle");

      const t = setTimeout(() => {
        setTourSpeech(null);
        tourRef.current.phase = "homing";
        updatePose("thrust");
      }, 1800);
      tourTimeoutRef.current.push(t);
    }
  }, [isSpeedRunActive, speedRunStepIndex, speedRunProjects]);

  useEffect(() => {
    const handleTourFinished = () => {
      clearTourTimeouts();
      tourRef.current.phase = "celebrating";
      setTourSpeech("Speed run complete! Explore any node or ask ARIA in chat.");
      updatePose("idle");
      const t = setTimeout(() => {
        setTourSpeech(null);
        tourRef.current.phase = "idle";
      }, 3500);
      tourTimeoutRef.current.push(t);
    };

    window.addEventListener("tour-finished", handleTourFinished);
    return () => {
      window.removeEventListener("tour-finished", handleTourFinished);
    };
  }, []);

  // -------------------------------------------------------------------------
  // 4. Zero-Re-Render Physics & Particle Animation Loop (rAF)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!isReady) return;

    let animId: number;

    const tick = (now: number) => {
      animId = requestAnimationFrame(tick);

      // Safeguard 1: Pause physics if minigame is open or cutscene is active
      const storeState = storeApi.getState();
      if (storeState.isMinigameOpen || cutscenePhaseRef.current !== "none") {
        lastTimeRef.current = now;
        return;
      }

      // Capped dt (prevents physics explosions after background tab switch)
      const rawDt = (now - lastTimeRef.current) / 1000;
      const dt = Math.min(rawDt, 0.032);
      lastTimeRef.current = now;

      const pos = posRef.current;
      const vel = velRef.current;
      const maxX = Math.max(20, window.innerWidth - 75);
      const maxY = Math.max(20, window.innerHeight - 85);
      const acrobat = acrobatRef.current;
      const hold = holdStateRef.current;

      // ── Animate Collapsing Reticle Ring on Click-and-Hold ────────
      if (hold.active) {
        const elapsed = now - hold.startTime;
        const progress = Math.min(elapsed / 450, 1.0);
        // Radius collapses from 44px down to 10px
        const currentRadius = 44 - progress * (44 - 10);

        if (reticleRef.current) {
          reticleRef.current.style.display = "block";
          reticleRef.current.style.transform = `translate3d(${hold.startX}px, ${hold.startY}px, 0px) translate(-50%, -50%)`;
        }
        if (reticleCircleRef.current) {
          reticleCircleRef.current.setAttribute("r", String(Math.max(8, currentRadius)));
          reticleCircleRef.current.setAttribute("stroke", "#8b5cf6");
        }
        if (reticleLabelRef.current) {
          reticleLabelRef.current.innerText = `SUMMONING (${Math.round(progress * 100)}%)`;
          reticleLabelRef.current.className = "absolute top-full left-1/2 -translate-x-1/2 mt-1.5 font-mono text-[9px] uppercase tracking-widest text-nebula-lavender font-bold whitespace-nowrap bg-void-card/90 px-1.5 py-0.5 rounded border border-nebula-violet/30";
        }

        // Full collapse completed at 450ms: Trigger lock-on and summon
        if (elapsed >= 450) {
          hold.active = false;
          hold.locked = true;
          hold.lockTime = now;

          ensureAudioResumed();
          playRetroCoinSound();

          if (reticleCircleRef.current) {
            reticleCircleRef.current.setAttribute("r", "16");
            reticleCircleRef.current.setAttribute("stroke", "#fbbf24");
          }
          if (reticleLabelRef.current) {
            reticleLabelRef.current.innerText = "TARGET LOCKED";
            reticleLabelRef.current.className = "absolute top-full left-1/2 -translate-x-1/2 mt-1.5 font-mono text-[9px] uppercase tracking-widest text-starlight-gold font-bold whitespace-nowrap bg-void-card/90 px-1.5 py-0.5 rounded border border-starlight-gold/40 animate-pulse";
          }

          // Lock flipXRef to false throughout summon (Refinement 6)
          flipXRef.current = false;

          // Launch mascot toward summoned coordinates
          const targetX = Math.max(20, Math.min(maxX, hold.startX - 29));
          const targetY = Math.max(20, Math.min(maxY, hold.startY - 29));

          const approachSide: "left" | "right" = pos.x < targetX ? "left" : "right";

          // Directional Edge-Safety Clamping (Refinement 4)
          const PAD = 30;
          const baseRadius = 72;
          let maxR = baseRadius;

          if (approachSide === "left") {
            const maxRadiusTop = (targetY - PAD) / 1.25;
            const maxRadiusRight = (window.innerWidth - PAD - targetX) / 1.20;
            const maxRadiusBottom = (window.innerHeight - PAD - targetY) / 1.20;
            maxR = Math.min(baseRadius, maxRadiusTop, maxRadiusRight, maxRadiusBottom);
          } else {
            const maxRadiusTop = (targetY - PAD) / 1.15;
            const maxRadiusLeft = (targetX - PAD) / 1.15;
            const maxRadiusBottom = (window.innerHeight - PAD - targetY) / 1.20;
            maxR = Math.min(baseRadius, maxRadiusTop, maxRadiusLeft, maxRadiusBottom);
          }
          let radius = Math.min(80, Math.max(36, maxR));

          // Short-Distance Summon Guard (Refinement 5)
          const distToTarget = Math.hypot(pos.x - targetX, pos.y - targetY);
          if (distToTarget < radius * 1.25) {
            const scaleRatio = Math.max(0.4, distToTarget / (radius * 1.25));
            radius = Math.max(28, radius * scaleRatio);
          }

          // Delta-Time Independence & Radius-Scaled Duration (Refinement 2)
          const baseDuration = 1.15;
          const fullDuration = baseDuration * (0.6 + 0.4 * (radius / baseRadius));

          const currentTilt = acrobat.tilt;

          let flightHeading = 0;
          let nextPhase: "approach" | "flyby" = "approach";
          let startP = 0;
          let duration = fullDuration;

          if (distToTarget < 45) {
            // Very close: bypass outer loop, start directly into upward deceleration pull
            startP = 0.72;
            duration = fullDuration * (1.0 - startP);
            nextPhase = "flyby";

            const sample = sampleFlightSwoop(approachSide, startP, radius);
            flightHeading = sample.tilt;
          } else {
            nextPhase = "approach";
            const entry = sampleFlightSwoop(approachSide, 0, radius);
            const entryX = Math.min(Math.max(30, targetX + entry.relX), window.innerWidth - 30);
            const entryY = Math.min(Math.max(30, targetY + entry.relY), window.innerHeight - 30);
            flightHeading = (Math.atan2(entryY - pos.y, entryX - pos.x) * 180) / Math.PI + 90;
          }

          while (flightHeading > 180) flightHeading -= 360;
          while (flightHeading <= -180) flightHeading += 360;

          // Pre-Flight "Turn-to-Face" phase (180ms in-place orientation)
          acrobatRef.current = {
            phase: "turn",
            approachSide,
            targetX,
            targetY,
            radius,
            elapsed: 0,
            duration,
            startP,
            tilt: currentTilt,
            handoffPos: { x: pos.x, y: pos.y },
            handoffTilt: currentTilt,
            startTilt: currentTilt,
            targetTilt: flightHeading,
            turnElapsed: 0,
            turnDuration: 0.18,
            nextPhase,
          };

          // Zero out residual velocities during turn
          vel.vx = 0;
          vel.vy = 0;
          updatePose("thrust");
        }
      } else if (hold.locked) {
        // Flash target locked reticle briefly for 220ms then hide
        if (now - hold.lockTime > 220) {
          hold.locked = false;
          if (reticleRef.current) reticleRef.current.style.display = "none";
        }
      }

      // ── Handle Acrobatic Click Sequence (dual single-swoop trajectories from Flight route.png)
      if (acrobat.phase !== "none") {
        idleTimeRef.current = 0;
        // Sprite Mirroring (Refinement 6): Locked to scaleX = 1, zero horizontal flips during summon
        flipXRef.current = false;

        if (acrobat.phase === "turn") {
          acrobat.turnElapsed += dt;
          const u = Math.min(acrobat.turnElapsed / acrobat.turnDuration, 1.0);
          const h = 3 * u * u - 2 * u * u * u;

          // Shortest-arc angular interpolation
          let dTilt = acrobat.targetTilt - acrobat.startTilt;
          while (dTilt > 180) dTilt -= 360;
          while (dTilt < -180) dTilt += 360;
          acrobat.tilt = acrobat.startTilt + dTilt * h;

          // Zero out velocities - mascot does NOT translate during turn
          vel.vx = 0;
          vel.vy = 0;

          // Emit energetic sparks from boots during turn
          if (particlesRef.current.length < 24) {
            particlesRef.current.push({
              x: pos.x + 28,
              y: pos.y + 44,
              vx: (Math.random() - 0.5) * 2.5,
              vy: Math.random() * 2.0 + 1.0,
              life: 0.7,
              color: Math.random() > 0.3 ? "#00F5FF" : "#FFE600",
              size: 4,
            });
          }

          if (u >= 1.0) {
            acrobat.phase = acrobat.nextPhase || "approach";
            acrobat.elapsed = 0;
            acrobat.handoffPos = { x: pos.x, y: pos.y };
            acrobat.handoffTilt = acrobat.tilt;
            playRetroJumpSound();
          }
        } else if (acrobat.phase === "approach") {
          // Directional edge-safety clamped entry point (Refinement 4)
          const entry = sampleFlightSwoop(acrobat.approachSide, 0, acrobat.radius);
          const entryX = Math.min(Math.max(30, acrobat.targetX + entry.relX), window.innerWidth - 30);
          const entryY = Math.min(Math.max(30, acrobat.targetY + entry.relY), window.innerHeight - 30);

          const dx = entryX - pos.x;
          const dy = entryY - pos.y;
          const dist = Math.hypot(dx, dy);

          // Delta-time independent approach movement (Refinement 2)
          const approachSpeed = 480; // px/sec
          const step = approachSpeed * dt;

          // True Tangent Head-First Flight: Tilt strictly matches velocity vector
          let targetTilt = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
          while (targetTilt > 180) targetTilt -= 360;
          while (targetTilt <= -180) targetTilt += 360;
          acrobat.tilt = targetTilt;

          // Seamless Phase Handoff (Refinement 1): Transition when reaching entry point within current frame
          if (dist <= step) {
            pos.x = entryX;
            pos.y = entryY;
            acrobat.phase = "flyby";
            acrobat.elapsed = 0;
            acrobat.startP = 0;
            // Record handoff state for C^1 Hermite blend over initial localTau in [0, 0.15]
            acrobat.handoffPos = { x: pos.x, y: pos.y };
            acrobat.handoffTilt = acrobat.tilt;
            updatePose("thrust");
          } else {
            vel.vx = (dx / dist) * approachSpeed;
            vel.vy = (dy / dist) * approachSpeed;
            pos.x += (dx / dist) * step;
            pos.y += (dy / dist) * step;

            if (particlesRef.current.length < 24) {
              particlesRef.current.push({
                x: pos.x + 28,
                y: pos.y + 44,
                vx: -vel.vx * 0.05 + (Math.random() - 0.5) * 2,
                vy: -vel.vy * 0.05 + (Math.random() - 0.5) * 2,
                life: 0.85,
                color: Math.random() > 0.4 ? "#FFE600" : "#00F5FF",
                size: 4,
              });
            }
          }
        } else if (acrobat.phase === "flyby") {
          acrobat.elapsed += dt;
          const localTau = Math.min(acrobat.elapsed / acrobat.duration, 1.0);

          let p: number;
          if (acrobat.startP > 0) {
            // Short-distance bypass: direct ease-out deceleration segment [startP, 1.0]
            const sigma = localTau;
            p = acrobat.startP + (1.0 - acrobat.startP) * (-Math.pow(sigma, 3) + Math.pow(sigma, 2) + sigma);
          } else {
            // Slingshot velocity curve: accelerates into turn around click area (up to 1.6x speed), then eases smoothly into vertical dead stop
            if (localTau <= 0.20) {
              const dt0 = localTau;
              p = 3.1765 * dt0 * dt0 * dt0 - 0.1353 * dt0 * dt0 + 1.0 * dt0;
            } else if (localTau <= 0.55) {
              const dt1 = localTau - 0.20;
              p = -3.5305 * dt1 * dt1 * dt1 + 1.7706 * dt1 * dt1 + 1.3271 * dt1 + 0.22;
            } else {
              const dt2 = localTau - 0.55;
              p = 0.7798 * dt2 * dt2 * dt2 - 1.9364 * dt2 * dt2 + 1.2690 * dt2 + 0.75;
            }
          }
          p = Math.min(Math.max(p, 0), 1.0);

          const sample = sampleFlightSwoop(acrobat.approachSide, p, acrobat.radius);
          const curveX = acrobat.targetX + sample.relX;
          const curveY = acrobat.targetY + sample.relY;

          // C^1 Hermite blend over initial window for seamless handoff without snapping (Refinement 1)
          let nextX = curveX;
          let nextY = curveY;
          let currentTilt = sample.tilt;

          const blendWindow = acrobat.startP > 0 ? 0.25 : 0.15;
          if (localTau < blendWindow) {
            const u = localTau / blendWindow;
            const h = 3 * u * u - 2 * u * u * u;
            nextX = acrobat.handoffPos.x * (1 - h) + curveX * h;
            nextY = acrobat.handoffPos.y * (1 - h) + curveY * h;
            let dTilt = sample.tilt - acrobat.handoffTilt;
            while (dTilt > 180) dTilt -= 360;
            while (dTilt < -180) dTilt += 360;
            currentTilt = acrobat.handoffTilt + dTilt * h;
          }

          while (currentTilt > 180) currentTilt -= 360;
          while (currentTilt <= -180) currentTilt += 360;

          const prevX = pos.x;
          const prevY = pos.y;
          pos.x = nextX;
          pos.y = nextY;
          vel.vx = (pos.x - prevX) / (dt || 0.016);
          vel.vy = (pos.y - prevY) / (dt || 0.016);
          acrobat.tilt = currentTilt;

          // Thruster Polish (Refinement 6): Downward boot thrusters (vy > 0) primarily during bottom turn and vertical upward pull (p in [0.6, 0.98])
          if (particlesRef.current.length < 36) {
            if (p >= 0.6 && p <= 0.98) {
              // Left boot nozzle
              particlesRef.current.push({
                x: pos.x + 21,
                y: pos.y + 48,
                vx: (Math.random() - 0.5) * 1.5,
                vy: Math.random() * 2.8 + 2.2,
                life: 0.65,
                color: Math.random() > 0.3 ? "#00F5FF" : "#FFE600",
                size: 4,
              });
              // Right boot nozzle
              particlesRef.current.push({
                x: pos.x + 37,
                y: pos.y + 48,
                vx: (Math.random() - 0.5) * 1.5,
                vy: Math.random() * 2.8 + 2.2,
                life: 0.65,
                color: Math.random() > 0.3 ? "#00F5FF" : "#FFE600",
                size: 4,
              });
            } else {
              particlesRef.current.push({
                x: pos.x + 28,
                y: pos.y + 36,
                vx: -vel.vx * 0.04 + (Math.random() - 0.5) * 1.5,
                vy: -vel.vy * 0.04 + (Math.random() - 0.5) * 1.5,
                life: 0.65,
                color: "#00F5FF",
                size: 4,
              });
            }
          }

          // Once mascot center reaches cursor: dead stop (0.0° upright)
          if (localTau >= 1.0 || p >= 1.0) {
            acrobat.phase = "none";
            pos.x = acrobat.targetX;
            pos.y = acrobat.targetY;
            vel.vx = 0;
            vel.vy = 0;
            acrobat.tilt = 0;
            flipXRef.current = false;
            idleTimeRef.current = -3.5;
            updatePose("idle");
            playRetroMenuSound();
            updateEdgeAwareness(pos.x, pos.y);
            setIsHUDOpen(false);
          }
        }
      } else if (!isDraggingRef.current) {
        // -------------------------------------------------------------------
        // Speed Run Tour Flight & Homing Controller
        // -------------------------------------------------------------------
        if (tourRef.current.phase === "descent") {
          const sectionEl = document.getElementById("interactive-project-web");
          if (sectionEl) {
            const rect = sectionEl.getBoundingClientRect();
            const deltaScroll = Math.abs(rect.top - tourRef.current.lastSectionTop);
            tourRef.current.lastSectionTop = rect.top;

            const targetX = window.innerWidth / 2;
            const targetY = Math.max(80, Math.min(window.innerHeight - 150, rect.top + 140));

            const dx = targetX - pos.x;
            const dy = targetY - pos.y;
            pos.x += dx * Math.min(1.0, 5.0 * dt);
            pos.y += dy * Math.min(1.0, 5.0 * dt);
            vel.vx = 0;
            vel.vy = 0;
            acrobat.tilt = 0;

            // Wait for scroll to settle (deltaScroll < 1.0px for 12 consecutive frames and rect.top <= 140)
            if (deltaScroll < 1.0 && rect.top <= 140) {
              tourRef.current.settleCheckCount += 1;
              if (tourRef.current.settleCheckCount > 12) {
                // Scroll is settled! Transition to Step 0 oneliner
                const pList = storeState.speedRunProjects && storeState.speedRunProjects.length > 0
                  ? storeState.speedRunProjects
                  : SPEED_RUN_PROJECTS;
                const pId = pList[0];
                tourRef.current.phase = "oneliner";
                tourRef.current.currentProjectId = pId;
                updatePose("idle");
                setTourSpeech(SPEED_RUN_ONELINERS[pId]);

                clearTourTimeouts();
                const t = setTimeout(() => {
                  setTourSpeech(null);
                  tourRef.current.phase = "homing";
                  updatePose("thrust");
                }, 1800);
                tourTimeoutRef.current.push(t);
              }
            } else {
              tourRef.current.settleCheckCount = 0;
            }
          }
        } else if (tourRef.current.phase === "homing") {
          // Dynamic homing on live screen coordinates of the orbiting moon
          const activeProj = tourRef.current.currentProjectId;
          let targetX = window.innerWidth / 2;
          let targetY = window.innerHeight / 2;

          const moonEl = activeProj ? document.querySelector(`[data-project-moon="${activeProj}"]`) : null;
          if (moonEl) {
            const mRect = moonEl.getBoundingClientRect();
            if (mRect.width > 0 && mRect.height > 0) {
              targetX = mRect.left + mRect.width / 2;
              targetY = mRect.top + mRect.height / 2;
            }
          } else {
            const sEl = document.getElementById("interactive-project-web");
            if (sEl) {
              const sRect = sEl.getBoundingClientRect();
              targetX = sRect.left + sRect.width / 2;
              targetY = sRect.top + sRect.height / 2;
            }
          }

          const dx = targetX - pos.x;
          const dy = targetY - pos.y;
          const dist = Math.hypot(dx, dy);

          // Face moving target
          const targetHeading = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
          acrobat.tilt += (targetHeading - acrobat.tilt) * Math.min(1.0, 8.0 * dt);

          if (dist > 35) {
            const speed = Math.min(dist * 5.0, 480);
            pos.x += (dx / dist) * speed * dt;
            pos.y += (dy / dist) * speed * dt;
            vel.vx = 0;
            vel.vy = 0;

            // Spawn gentle jetpack particles while flying
            if (Math.random() < 0.4) {
              particlesRef.current.push({
                x: pos.x,
                y: pos.y + 15,
                vx: (Math.random() - 0.5) * 2 - (dx / dist) * 2,
                vy: (Math.random() - 0.5) * 2 - (dy / dist) * 2,
                life: 1.0,
                color: "#00F5FF",
                size: 4,
              });
            }
          } else {
            // Arrived at planet moon!
            pos.x = targetX;
            pos.y = targetY;
            acrobat.tilt = 0;
            updatePose("idle");
            tourRef.current.phase = "report-open";
            playRetroMenuSound();
            if (activeProj) {
              setSelectedProjectId(activeProj);
            }
          }
        } else if (
          tourRef.current.phase === "oneliner" ||
          tourRef.current.phase === "report-open" ||
          tourRef.current.phase === "celebrating"
        ) {
          // Hover gently in place
          vel.vx *= 0.8;
          vel.vy *= 0.8;
          pos.x += vel.vx * dt * 60;
          pos.y += vel.vy * dt * 60;
        } else {
          // Autonomous Roaming, Decoupled Steering Kinematics & Physics
          const roam = roamRef.current;
          const isProjectModalOpen = !!storeState.selectedProjectId;
          const isInterruptActive =
            isHoveredRef.current ||
            isHUDOpen ||
            isDraggingRef.current ||
            hold.active ||
            acrobat.phase !== "none" ||
            storeState.isSpeedRunActive ||
            storeState.isMinigameOpen ||
            storeState.isSolarTourActive;

          if (isInterruptActive) {
            // Clean Guardrail Interruption Reset (Refinement 5)
            resetRoamToIdle(roam);
            const damping = Math.pow(0.92, dt * 60);
            vel.vx *= damping;
            vel.vy *= damping;
          } else {
            if (roam.phase === "resting") {
              roam.restElapsed += dt;
              const damping = Math.pow(0.92, dt * 60);
              vel.vx *= damping;
              vel.vy *= damping;

              // ── Inactivity Snooze Engine (35s idle) ───────────────
              if (
                now - lastActiveTimeRef.current > 35000 &&
                !isHUDOpen &&
                !isSpeechBubbleVisible &&
                !tourSpeech &&
                !storeState.isSpeedRunActive &&
                !storeState.isMinigameOpen &&
                !storeState.isSolarTourActive &&
                !isDraggingRef.current &&
                acrobat.phase === "none"
              ) {
                if (poseRef.current !== "snooze") {
                  updatePose("snooze");
                }
                roam.restDuration = Math.max(roam.restDuration, roam.restElapsed + 15);
              }

              if (roam.restElapsed >= roam.restDuration) {
                // Transition to active roam flight: auto-hide any speech bubble
                setIsSpeechBubbleVisible(false);
                roam.phase = "flying";
                roam.flightElapsed = 0;
                roam.isSpinning = false;
                roam.spinAngle = 0;
                roam.spinElapsed = 0;
                roam.pathLoop.active = false;
                roam.surge.active = false;
                roam.turbo.active = false;

                // 1. Power-Law Duration Decay (Shorter flights much more common)
                // Math.pow(Math.random(), 2.2) heavily biases progress toward 0.
                // Result: ~65% short darts (1.0s–2.5s), ~25% medium wanders (2.5s–5.0s), ~10% rare marathons (5.0s–8.0s)
                const durationSkew = Math.pow(Math.random(), 2.2);
                roam.flightMaxDuration = 1.0 + durationSkew * 7.0;

                // Slow Ambient Mascot: all breaks lengthened to 8s–20s
                if (roam.flightMaxDuration < 2.5) {
                  roam.restDuration = 8.0 + Math.random() * 5.0; // 8s - 13s break
                } else if (roam.flightMaxDuration < 5.0) {
                  roam.restDuration = 11.0 + Math.random() * 5.0; // 11s - 16s break
                } else {
                  roam.restDuration = 14.0 + Math.random() * 6.0; // 14s - 20s deep break
                }

                // Dynamic base speed based on burst length
                if (roam.flightMaxDuration < 2.5) {
                  roam.baseSpeed = 4.2 + Math.random() * 1.5;
                } else if (roam.flightMaxDuration < 5.0) {
                  roam.baseSpeed = 5.2 + Math.random() * 2.0;
                } else {
                  roam.baseSpeed = 6.5 + Math.random() * 2.5;
                }
                roam.speed = roam.baseSpeed;
                roam.curvature = 0.45 + Math.random() * 0.55;
                roam.curveDirection = Math.random() > 0.5 ? 1 : -1;

                // True S-Curve option for flights > 2.2s (60% probability)
                roam.isSCurve = roam.flightMaxDuration > 2.2 && Math.random() < 0.6;
                roam.inflectionTriggered = false;
                roam.inflectionThreshold = 0.40 + Math.random() * 0.20;

                // 2. Scaled Target Distance (Local curious roaming for short flights, cross-screen for marathons)
                const travelAngle = Math.random() * Math.PI * 2;
                let travelDist: number;
                if (roam.flightMaxDuration < 2.5) {
                  travelDist = 200 + Math.random() * 320; // 200px - 520px
                } else if (roam.flightMaxDuration < 5.0) {
                  travelDist = 500 + Math.random() * 500; // 500px - 1000px
                } else {
                  travelDist = 800 + Math.random() * 800; // 800px - 1600px
                }
                let candX = pos.x + Math.cos(travelAngle) * travelDist;
                let candY = pos.y + Math.sin(travelAngle) * travelDist;

                // If project modal is open, keep clear of the center
                if (isProjectModalOpen) {
                  const modalLeft = (window.innerWidth - 576) / 2;
                  const modalRight = (window.innerWidth + 576) / 2;
                  if (candX >= modalLeft - 60 && candX <= modalRight + 30) {
                    candX = Math.random() > 0.5 ? Math.max(25, modalLeft - 85) : Math.min(maxX - 20, modalRight + 25);
                  }
                }
                roam.targetX = candX;
                roam.targetY = candY;

                // 3. Dynamic Stunt Event Stacking tailored to duration
                const stuntList: ScheduledStunt[] = [];
                const fullStuntTypes: StuntType[] = ["path_loop", "barrel_roll", "turbo_boost", "slingshot_surge"];
                const microStuntTypes: StuntType[] = ["barrel_roll", "turbo_boost"];

                if (roam.flightMaxDuration < 2.5) {
                  // Short burst: 45% chance of 1 quick micro-stunt (roll or turbo boost)
                  if (Math.random() < 0.45) {
                    const pick = microStuntTypes[Math.floor(Math.random() * microStuntTypes.length)];
                    stuntList.push({ type: pick, triggerProgress: 0.30 + Math.random() * 0.30, triggered: false });
                  }
                } else if (roam.flightMaxDuration < 5.0) {
                  // Medium burst: 1 or 2 stunts from full suite
                  const count = Math.random() < 0.4 ? 1 : 2;
                  const shuffled = [...fullStuntTypes].sort(() => Math.random() - 0.5);
                  for (let i = 0; i < count; i++) {
                    stuntList.push({
                      type: shuffled[i],
                      triggerProgress: 0.25 + i * 0.35 + Math.random() * 0.15,
                      triggered: false,
                    });
                  }
                } else {
                  // Long marathon burst (>5s): 2 or 3 stacked stunts
                  const count = Math.random() < 0.4 ? 2 : 3;
                  const shuffled = [...fullStuntTypes].sort(() => Math.random() - 0.5);
                  for (let i = 0; i < count; i++) {
                    stuntList.push({
                      type: shuffled[i % shuffled.length],
                      triggerProgress: 0.20 + i * 0.26 + Math.random() * 0.10,
                      triggered: false,
                    });
                  }
                }
                roam.stunts = stuntList;
                updatePose("thrust");
              }
            } else {
              // -------------------------------------------------------------
              // Roam Phase === "flying"
              // -------------------------------------------------------------
              roam.flightElapsed += dt;
              const progress = Math.min(1.0, roam.flightElapsed / roam.flightMaxDuration);

              // 1. S-Curve Inflection Check
              if (roam.isSCurve && !roam.inflectionTriggered && progress >= roam.inflectionThreshold) {
                roam.curveDirection = (roam.curveDirection * -1) as 1 | -1;
                roam.inflectionTriggered = true;
              }

              // 2. Check and Trigger Scheduled Stunts
              if (!roam.pathLoop.active && !roam.surge.active) {
                for (const stunt of roam.stunts) {
                  if (!stunt.triggered && progress >= stunt.triggerProgress) {
                    stunt.triggered = true;

                    if (stunt.type === "path_loop") {
                      // Ensure sufficient border clearance before initiating a loop
                      const canDoLoop = pos.x > 85 && pos.x < maxX - 85 && pos.y > 85 && pos.y < maxY - 85;
                      if (!canDoLoop) {
                        stunt.type = Math.random() > 0.5 ? "slingshot_surge" : "turbo_boost";
                      }
                    }

                    if (stunt.type === "path_loop") {
                      // Trigger Full 360° Geometric Path Loop
                      const loopRadius = Math.min(80, Math.max(50, 55 + Math.random() * 25));
                      const curSpeed = Math.max(4.0, Math.hypot(vel.vx, vel.vy));
                      const theta0 = Math.atan2(vel.vy, vel.vx);
                      const loopDir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;

                      // Circle center perpendicular to current velocity vector
                      let cx: number;
                      let cy: number;
                      let startAlpha: number;
                      if (loopDir === 1) {
                        cx = pos.x - (vel.vy / curSpeed) * loopRadius;
                        cy = pos.y + (vel.vx / curSpeed) * loopRadius;
                        startAlpha = theta0 - Math.PI / 2;
                      } else {
                        cx = pos.x + (vel.vy / curSpeed) * loopRadius;
                        cy = pos.y - (vel.vx / curSpeed) * loopRadius;
                        startAlpha = theta0 + Math.PI / 2;
                      }

                      roam.pathLoop = {
                        active: true,
                        centerX: cx,
                        centerY: cy,
                        radius: loopRadius,
                        startAngle: startAlpha,
                        direction: loopDir,
                        elapsed: 0,
                        duration: 0.70,
                        tiltOffset: 0,
                      };
                    } else if (stunt.type === "barrel_roll") {
                      // Trigger In-Flight Barrel Roll (additive tilt, smoothstep)
                      roam.isSpinning = true;
                      roam.spinElapsed = 0;
                      roam.spinDuration = 0.38;
                      roam.spinDirection = Math.random() > 0.5 ? 1 : -1;
                      for (let i = 0; i < 8; i++) {
                        particlesRef.current.push({
                          x: pos.x + 28,
                          y: pos.y + 44,
                          vx: (Math.random() - 0.5) * 4,
                          vy: (Math.random() - 0.5) * 4,
                          life: 0.8,
                          color: Math.random() > 0.4 ? "#00F5FF" : "#FFE600",
                          size: 4,
                        });
                      }
                    } else if (stunt.type === "turbo_boost") {
                      // Trigger Turbo Jetpack Boost
                      roam.turbo.active = true;
                      roam.turbo.elapsed = 0;
                      roam.turbo.duration = 0.65;
                      playRetroJumpSound();
                    } else if (stunt.type === "slingshot_surge") {
                      // Trigger Centrifugal Slingshot Surge (maintains continuous momentum)
                      roam.surge.active = true;
                      roam.surge.elapsed = 0;
                      roam.surge.duration = 0.50;
                      roam.surge.deflectionDir = Math.random() > 0.5 ? 1 : -1;
                      playRetroJumpSound();
                      for (let i = 0; i < 8; i++) {
                        particlesRef.current.push({
                          x: pos.x + 28,
                          y: pos.y + 44,
                          vx: (Math.random() - 0.5) * 5,
                          vy: (Math.random() - 0.5) * 5,
                          life: 0.8,
                          color: "#00F5FF",
                          size: 4,
                        });
                      }
                    }
                    break;
                  }
                }
              }

              // 3. Process Active Stunts
              if (roam.pathLoop.active) {
                // Execute Geometric Path Loop (x, y circular trajectory)
                const loop = roam.pathLoop;
                loop.elapsed += dt;
                const loopTau = Math.min(1.0, loop.elapsed / loop.duration);
                const currentAngle = loop.startAngle + loop.direction * (loopTau * Math.PI * 2);

                pos.x = loop.centerX + Math.cos(currentAngle) * loop.radius;
                pos.y = loop.centerY + Math.sin(currentAngle) * loop.radius;

                // Tangent heading strictly matches tangent on circle
                const tangentAngle = currentAngle + loop.direction * (Math.PI / 2);
                let tangentDeg = (tangentAngle * 180) / Math.PI + 90;
                while (tangentDeg > 180) tangentDeg -= 360;
                while (tangentDeg <= -180) tangentDeg += 360;
                loop.tiltOffset = tangentDeg;

                // Emit sparks around loop perimeter
                if (Math.random() < 0.65 && particlesRef.current.length < 32) {
                  particlesRef.current.push({
                    x: pos.x + 28,
                    y: pos.y + 44,
                    vx: (Math.random() - 0.5) * 2.5,
                    vy: (Math.random() - 0.5) * 2.5,
                    life: 0.75,
                    color: Math.random() > 0.3 ? "#00F5FF" : "#FFE600",
                    size: 4,
                  });
                }

                if (loopTau >= 1.0) {
                  loop.active = false;
                  // Exit loop with high forward velocity matching exit tangent
                  vel.vx = Math.cos(tangentAngle) * Math.max(roam.speed, 5.0);
                  vel.vy = Math.sin(tangentAngle) * Math.max(roam.speed, 5.0);
                }
              } else if (roam.surge.active) {
                // Execute Slingshot Surge (forward acceleration + lateral centrifugal whip)
                roam.surge.elapsed += dt;
                const surgeProgress = Math.min(1.0, roam.surge.elapsed / roam.surge.duration);
                const curSpeed = Math.hypot(vel.vx, vel.vy) || roam.speed;
                const forwardNormX = vel.vx / curSpeed;
                const forwardNormY = vel.vy / curSpeed;
                const perpX = -forwardNormY * roam.surge.deflectionDir;
                const perpY = forwardNormX * roam.surge.deflectionDir;
                const whipForce = Math.sin(surgeProgress * Math.PI) * 3.5;

                vel.vx = forwardNormX * roam.baseSpeed * 1.5 + perpX * whipForce;
                vel.vy = forwardNormY * roam.baseSpeed * 1.5 + perpY * whipForce;

                if (Math.random() < 0.7 && particlesRef.current.length < 32) {
                  particlesRef.current.push({
                    x: pos.x + 28,
                    y: pos.y + 44,
                    vx: -vel.vx * 0.25 + (Math.random() - 0.5) * 2,
                    vy: -vel.vy * 0.25 + (Math.random() - 0.5) * 2,
                    life: 0.8,
                    color: "#00F5FF",
                    size: 4,
                  });
                }
                if (surgeProgress >= 1.0) {
                  roam.surge.active = false;
                }
              } else {
                // Normal Steered Flight (with Turbo Boost if active)
                if (roam.turbo.active) {
                  roam.turbo.elapsed += dt;
                  roam.speed = roam.baseSpeed * 1.85;
                  if (particlesRef.current.length < 32) {
                    particlesRef.current.push({
                      x: pos.x + 28,
                      y: pos.y + 44,
                      vx: -vel.vx * 0.25 + (Math.random() - 0.5) * 2,
                      vy: -vel.vy * 0.25 + (Math.random() - 0.5) * 2,
                      life: 0.9,
                      color: Math.random() > 0.4 ? "#00F5FF" : "#F97316",
                      size: 4,
                    });
                  }
                  if (roam.turbo.elapsed >= roam.turbo.duration) {
                    roam.turbo.active = false;
                    roam.speed = roam.baseSpeed;
                  }
                }

                // Process Barrel Roll spin (Hermite smoothstep for seamless 0 -> 360 transition)
                if (roam.isSpinning) {
                  roam.spinElapsed += dt;
                  const tau = Math.min(1.0, roam.spinElapsed / roam.spinDuration);
                  const h = 3 * tau * tau - 2 * tau * tau * tau;
                  roam.spinAngle = h * 360 * roam.spinDirection;
                  if (tau >= 1.0) {
                    roam.isSpinning = false;
                    roam.spinAngle = 0;
                  }
                }

                const dx = roam.targetX - pos.x;
                const dy = roam.targetY - pos.y;
                const distance = Math.hypot(dx, dy);

                // Waypoint extension: project new waypoint ahead if reached mid-flight
                if (distance < 90 && progress < 0.92) {
                  const currentHeading = Math.atan2(vel.vy, vel.vx);
                  const nextAngle = currentHeading + (Math.random() - 0.5) * (Math.PI / 2.5);
                  roam.targetX = pos.x + Math.cos(nextAngle) * (600 + Math.random() * 600);
                  roam.targetY = pos.y + Math.sin(nextAngle) * (600 + Math.random() * 600);
                }

                // Flight burst completed on timer
                if (progress >= 1.0) {
                  resetRoamToIdle(roam);
                } else {
                  // Normalized Steering Vectors
                  const safeDist = Math.max(distance, 0.001);
                  const uX = dx / safeDist;
                  const uY = dy / safeDist;

                  // Curvature attenuation within 180px
                  const distFactor = Math.min(1.0, distance / 180);
                  const activeCurvature = roam.curvature * (1 - progress * 0.85) * distFactor;

                  const latX = -uY * roam.curveDirection * activeCurvature;
                  const latY = uX * roam.curveDirection * activeCurvature;

                  const desiredX = (uX + latX) * roam.speed;
                  const desiredY = (uY + latY) * roam.speed;

                  const steerStrength = Math.min(1.0, 5.0 * dt);
                  vel.vx += (desiredX - vel.vx) * steerStrength;
                  vel.vy += (desiredY - vel.vy) * steerStrength;

                  // Maintain momentum floor: prevent steering from decaying velocity below 92% of target speed
                  const curFlightSpeed = Math.hypot(vel.vx, vel.vy);
                  const minSpeedFloor = roam.speed * 0.92;
                  if (curFlightSpeed < minSpeedFloor && curFlightSpeed > 0.01) {
                    vel.vx = (vel.vx / curFlightSpeed) * minSpeedFloor;
                    vel.vy = (vel.vy / curFlightSpeed) * minSpeedFloor;
                  }
                }
              }
            }
          }

          // Apply velocities (when not in pathLoop which drives pos directly)
          if (!roamRef.current.pathLoop.active) {
            pos.x += vel.vx * dt * 60;
            pos.y += vel.vy * dt * 60;
          }

          // Modal Exclusion: Keep mascot strictly outside the project description panel
          if (isProjectModalOpen) {
            const modalEl = document.getElementById("project-detail-modal-panel");
            let modalLeft = (window.innerWidth - 576) / 2;
            let modalRight = (window.innerWidth + 576) / 2;

            if (modalEl) {
              const rect = modalEl.getBoundingClientRect();
              modalLeft = rect.left;
              modalRight = rect.right;
            }

            const safetyBuffer = 75;
            const exLeft = modalLeft - safetyBuffer;
            const exRight = modalRight + 20;

            if (pos.x >= exLeft && pos.x <= exRight) {
              if (pos.x < window.innerWidth / 2) {
                pos.x = Math.max(20, exLeft - 10);
                vel.vx = -Math.abs(vel.vx || 3);
                if (roam.phase === "flying") roam.targetX = Math.max(25, exLeft - 80);
              } else {
                pos.x = Math.min(maxX, exRight + 10);
                vel.vx = Math.abs(vel.vx || 3);
                if (roam.phase === "flying") roam.targetX = Math.min(maxX - 20, exRight + 80);
              }
            }
          }

          // Viewport boundary collision & High-Energy Pinball Ricochet
          let bounced = false;
          if (pos.x <= 15) {
            pos.x = 16;
            vel.vx = Math.abs(vel.vx || 4.5) * 0.98;
            if (roam.phase === "flying") {
              roam.targetX = pos.x + 200 + Math.random() * 300;
              roam.curveDirection = (roam.curveDirection * -1) as 1 | -1;
            }
            bounced = true;
          } else if (pos.x >= maxX) {
            pos.x = maxX - 1;
            vel.vx = -Math.abs(vel.vx || 4.5) * 0.98;
            if (roam.phase === "flying") {
              roam.targetX = pos.x - 200 - Math.random() * 300;
              roam.curveDirection = (roam.curveDirection * -1) as 1 | -1;
            }
            bounced = true;
          }

          if (pos.y <= 15) {
            pos.y = 16;
            vel.vy = Math.abs(vel.vy || 4.5) * 0.98;
            if (roam.phase === "flying") {
              roam.targetY = pos.y + 180 + Math.random() * 250;
              roam.curveDirection = (roam.curveDirection * -1) as 1 | -1;
            }
            bounced = true;
          } else if (pos.y >= maxY) {
            pos.y = maxY - 1;
            vel.vy = -Math.abs(vel.vy || 4.5) * 0.98;
            if (roam.phase === "flying") {
              roam.targetY = pos.y - 180 - Math.random() * 250;
              roam.curveDirection = (roam.curveDirection * -1) as 1 | -1;
            }
            bounced = true;
          }

          if (bounced) {
            bounceTimeRef.current = now;
            // High-energy pinball impact: 8-10 explosive square pixel shards radiating out from collision point
            const shardColors = ["#FFE600", "#00F5FF", "#FFFFFF", "#FACC15"];
            for (let i = 0; i < 9; i++) {
              const shardAngle = Math.random() * Math.PI * 2;
              const shardSpeed = 2.5 + Math.random() * 4.5;
              particlesRef.current.push({
                x: pos.x + 28,
                y: pos.y + 28,
                vx: Math.cos(shardAngle) * shardSpeed + vel.vx * 0.15,
                vy: Math.sin(shardAngle) * shardSpeed + vel.vy * 0.15,
                life: 0.85,
                color: shardColors[Math.floor(Math.random() * shardColors.length)],
                size: Math.random() > 0.5 ? 4 : 5,
              });
            }
            if (now - lastBounceTimeRef.current > 150) {
              lastBounceTimeRef.current = now;
              playRetroBounceSound();
            }
          }

          // Emit jetpack particles when flying with speed (TotM Arcade Yellow & Neon Cyan)
          const flightSpeed = Math.hypot(vel.vx, vel.vy);
          if (flightSpeed > 1.8 && !roamRef.current.pathLoop.active) {
            if (particlesRef.current.length < 28) {
              const trailColors = ["#FFE600", "#00F5FF", "#FFFFFF", "#F97316"];
              particlesRef.current.push({
                x: pos.x + 28,
                y: pos.y + 44,
                vx: -vel.vx * 0.2 + (Math.random() - 0.5) * 1.5,
                vy: -vel.vy * 0.2 + (Math.random() - 0.5) * 1.5,
                life: 1.0,
                color: trailColors[Math.floor(Math.random() * trailColors.length)],
                size: Math.random() > 0.4 ? 4 : 3,
              });
            }
          }
        }
      }

      // Compute banking and true tangent head-first tilt kinematics
      const speed = Math.hypot(vel.vx, vel.vy);
      let tiltDeg = 0;

      let headingDeg = 0;
      if (speed > 0.8) {
        headingDeg = (Math.atan2(vel.vy, vel.vx) * 180) / Math.PI + 90;
        while (headingDeg > 180) headingDeg -= 360;
        while (headingDeg <= -180) headingDeg += 360;
      }

      if (isSpinningRef.current) {
        tiltDeg = spinAngleRef.current;
      } else if (roamRef.current.isSpinning) {
        tiltDeg = headingDeg + roamRef.current.spinAngle;
        flipXRef.current = false;
        acrobatRef.current.tilt = tiltDeg;
      } else if (roamRef.current.pathLoop.active) {
        tiltDeg = roamRef.current.pathLoop.tiltOffset;
        flipXRef.current = false;
      } else if (
        acrobatRef.current.phase === "turn" ||
        acrobatRef.current.phase === "flyby" ||
        acrobatRef.current.phase === "approach"
      ) {
        tiltDeg = acrobatRef.current.tilt;
        flipXRef.current = false;
      } else if (speed > 0.8) {
        tiltDeg = headingDeg;
        flipXRef.current = false;
        acrobatRef.current.tilt = tiltDeg;
      } else {
        tiltDeg = 0;
        acrobatRef.current.tilt = 0;
      }

      // ── Dynamic Squash & Stretch Kinematics ─────────────────────────
      let scaleX = 1;
      let scaleY = 1;

      // 1. Dynamic speed stretch along travel vector
      if (speed > 0.8) {
        scaleY = 1 + Math.min(0.32, speed * 0.022);
        scaleX = 1 / Math.sqrt(scaleY);
      }

      // 2. Wall bounce impact squash
      const bounceAge = (now - bounceTimeRef.current) / 1000;
      if (bounceAge < 0.28) {
        const bounceSquash = Math.sin((bounceAge / 0.28) * Math.PI) * (1 - bounceAge / 0.28) * 0.45;
        scaleX *= (1 + bounceSquash);
        scaleY *= (1 - bounceSquash * 0.7);
      }

      // 3. Idle heartbeat bob when resting
      if (
        speed < 0.8 &&
        !isDraggingRef.current &&
        acrobatRef.current.phase === "none" &&
        roamRef.current.phase === "resting"
      ) {
        const idleBounce = Math.sin(now * 0.007) * 0.05;
        scaleY = 1 + idleBounce;
        scaleX = 1 - idleBounce * 0.5;
      }

      // Subtle zero-G harmonic hover when idling / resting
      const hoverOffset = (speed < 0.8 && !isDraggingRef.current && acrobatRef.current.phase === "none" && roamRef.current.phase === "resting")
        ? Math.sin(now * 0.0025) * 4
        : 0;

      // Update DOM transform with decoupled hierarchy
      if (astronautRef.current) {
        astronautRef.current.style.transform = `translate3d(${pos.x}px, ${pos.y + hoverOffset}px, 0px)`;
      }
      if (spriteWrapperRef.current) {
        spriteWrapperRef.current.style.transform = `scale(${(flipXRef.current ? -1 : 1) * scaleX}, ${scaleY}) rotate(${tiltDeg}deg)`;
      }

      // Update proximity state if mascot moved near/away from stationary cursor
      if (lastMousePosRef.current) {
        const dx = lastMousePosRef.current.x - (pos.x + 29);
        const dy = lastMousePosRef.current.y - (pos.y + 29);
        const isNear = Math.hypot(dx, dy) <= 120;
        if (isNearCursorRef.current !== isNear) {
          isNearCursorRef.current = isNear;
          setIsNearCursor(isNear);
        }
      }

      // Synchronize edge awareness (near-top flip, left/right clamping) with zero-G movement
      updateEdgeAwareness(pos.x, pos.y);

      // Render Canvas Particles (Tomb of the Mask Retro Square Shards)
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const activeParticles: typeof particlesRef.current = [];
          for (const p of particlesRef.current) {
            p.x += p.vx;
            p.y += p.vy;
            p.life -= dt * 2.8;
            if (p.life > 0) {
              ctx.fillStyle = p.color;
              ctx.globalAlpha = p.life;
              const pSize = p.size || 4;
              ctx.fillRect(p.x, p.y, pSize, pSize);
              activeParticles.push(p);
            }
          }
          particlesRef.current = activeParticles;
          ctx.globalAlpha = 1.0;
        }
      }
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [isReady]);

  // Sync canvas size with window
  useEffect(() => {
    if (!isReady || !canvasRef.current) return;
    const canvas = canvasRef.current;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isReady]);

  // -------------------------------------------------------------------------
  // 5. Pointer Drag & Fling Handling (Direct Click on Mascot -> ARIA HUD)
  // -------------------------------------------------------------------------
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    resetRoamToIdle(roamRef.current);
    clearTourTimeouts();
    setTourSpeech(null);
    setIsSpeechBubbleVisible(false);
    if (storeApi.getState().isSpeedRunActive) {
      storeApi.getState().endSpeedRunTour();
    }
    tourRef.current.phase = "idle";
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }
    isDraggingRef.current = true;
    acrobatRef.current.phase = "none";
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      posX: posRef.current.x,
      posY: posRef.current.y,
    };
    totalDragDistanceRef.current = 0;
    dragVelocityHistoryRef.current = [{ x: e.clientX, y: e.clientY, time: performance.now() }];
    velRef.current = { vx: 0, vy: 0 };
    updatePose("drag");
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;

    const deltaX = e.clientX - dragStartRef.current.clientX;
    const deltaY = e.clientY - dragStartRef.current.clientY;
    totalDragDistanceRef.current = Math.hypot(deltaX, deltaY);

    const newX = dragStartRef.current.posX + deltaX;
    const newY = dragStartRef.current.posY + deltaY;
    posRef.current.x = newX;
    posRef.current.y = newY;

    // Track velocity history for fling
    const now = performance.now();
    dragVelocityHistoryRef.current.push({ x: e.clientX, y: e.clientY, time: now });
    if (dragVelocityHistoryRef.current.length > 5) {
      dragVelocityHistoryRef.current.shift();
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;

    // DIRECT CLICK ON MASCOT (< 6px movement):
    if (totalDragDistanceRef.current < 6) {
      const now = performance.now();
      lastActiveTimeRef.current = now;

      if (poseRef.current === "snooze") {
        updatePose("idle");
        return;
      }

      if (isHUDOpen) {
        setIsHUDOpen(false);
        updatePose("idle");
        pokeCountRef.current = 0;
        return;
      }

      // Direct click (< 6px drag) on ARIA MUST ALWAYS poke/pet her
      // (poke pose, sound, quip, somersault). Double-click HUD logic removed.
      pokeCountRef.current = 0;

      // Playful Poke / Pet Interaction!
      ensureAudioResumed();
      playRetroJumpSound();
      setIsSpeechBubbleVisible(false);
      updatePose("poke");
      updateEdgeAwareness(posRef.current.x, posRef.current.y);

      const randomQuip = POKE_REACTIONS[Math.floor(Math.random() * POKE_REACTIONS.length)];
      setTourSpeech(randomQuip);
      clearTourTimeouts();

      const tSpeech = setTimeout(() => {
        setTourSpeech(null);
      }, 3500);

      const tSomersault = setTimeout(() => {
        if (poseRef.current === "poke") {
          updatePose("spin");
          isSpinningRef.current = true;
          const tEndSpin = setTimeout(() => {
            isSpinningRef.current = false;
            if (poseRef.current === "spin") updatePose("idle");
          }, 400);
          tourTimeoutRef.current.push(tEndSpin);
        }
      }, 600);

      tourTimeoutRef.current.push(tSpeech, tSomersault);
      return;
    }

    // It was a DRAG/FLING: Compute release velocity
    const history = dragVelocityHistoryRef.current;
    if (history.length >= 2) {
      const oldest = history[0];
      const latest = history[history.length - 1];
      const elapsed = Math.max(16, latest.time - oldest.time);
      const vx = ((latest.x - oldest.x) / elapsed) * 22;
      const vy = ((latest.y - oldest.y) / elapsed) * 22;

      velRef.current = {
        vx: Math.max(-28, Math.min(28, vx)),
        vy: Math.max(-28, Math.min(28, vy)),
      };

      if (Math.hypot(vx, vy) > 2) {
        playRetroJumpSound();
        updatePose("thrust");
        setTimeout(() => {
          if (!isSpinningRef.current && acrobatRef.current.phase === "none") updatePose("idle");
        }, 1400);
      } else {
        updatePose("idle");
      }
    } else {
      updatePose("idle");
    }

    updateEdgeAwareness(posRef.current.x, posRef.current.y);
  };

  // -------------------------------------------------------------------------
  // 6. Action Handlers (Speed Run, Chat, Mini Game, Menu)
  // -------------------------------------------------------------------------
  const handleToggleMenu = (e?: React.SyntheticEvent) => {
    if (e) {
      e.stopPropagation();
    }
    ensureAudioResumed();
    playRetroMenuSound();
    if (isHUDOpen) {
      setIsHUDOpen(false);
    } else {
      setIsSpeechBubbleVisible(false);
      setTourSpeech(null);
      clearTourTimeouts();
      updateEdgeAwareness(posRef.current.x, posRef.current.y);
      velRef.current = { vx: 0, vy: 0 };
      updatePose("idle");
      setIsHUDOpen(true);
    }
  };

  const handleOpenAIChat = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    resetRoamToIdle(roamRef.current);
    playRetroMenuSound();
    setIsHUDOpen(false);
    window.dispatchEvent(new CustomEvent("open-mascot-chat"));
  };

  const handleStartTour = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    resetRoamToIdle(roamRef.current);
    ensureAudioResumed();
    playRetroMenuSound();
    playRetroJumpSound();
    setIsHUDOpen(false);
    clearTourTimeouts();

    // Start Speed Run Tour in Zustand store
    startSpeedRunTour();

    tourRef.current = {
      phase: "descent",
      currentProjectId: SPEED_RUN_PROJECTS[0],
      speechText: null,
      settleCheckCount: 0,
      lastSectionTop: 0,
    };
    updatePose("thrust");
    velRef.current = { vx: 0, vy: 16 };

    const el = document.getElementById("interactive-project-web");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  // ---------------------------------------------------------------------------
  // Phase 38: Cinematic Warp-In & Warp-Out Cutscenes with Skip Handling
  // ---------------------------------------------------------------------------

  const skipCutscene = useCallback(
    (e?: React.SyntheticEvent | Event) => {
      if (!skipArmedRef.current || cutscenePhaseRef.current === "none") return;
      if (e) {
        e.stopPropagation();
        if ("preventDefault" in e) e.preventDefault();
      }

      if (loopRafRef.current) {
        cancelAnimationFrame(loopRafRef.current);
        loopRafRef.current = null;
      }

      if (cutsceneTimerRef.current) {
        clearTimeout(cutsceneTimerRef.current);
        cutsceneTimerRef.current = null;
      }

      const wasEntering =
        cutscenePhaseRef.current === "warp_in_loop" ||
        cutscenePhaseRef.current === "warp_in_portal";

      stopCutsceneAudio();
      document.body.style.overflow = "";

      cutscenePhaseRef.current = "none";
      setCutscenePhase("none");
      setCutsceneQuip(null);
      skipArmedRef.current = false;

      if (astronautRef.current && spriteWrapperRef.current) {
        astronautRef.current.style.transition = "";
        spriteWrapperRef.current.style.transition = "";
        astronautRef.current.style.filter = "";
        astronautRef.current.style.opacity = "1";
      }

      updatePose("idle");
      resetRoamToIdle(roamRef.current);

      if (wasEntering) {
        setMinigameOpen(true);
      }
    },
    [updatePose, setMinigameOpen]
  );

  // Arm skip listener with 150ms buffer and capture window events
  useEffect(() => {
    if (cutscenePhase === "none") return;

    skipArmedRef.current = false;
    const armTimer = setTimeout(() => {
      skipArmedRef.current = true;
    }, 150);

    const handleGlobalSkip = (e: Event) => {
      if (!skipArmedRef.current) return;
      skipCutscene(e);
    };

    window.addEventListener("pointerdown", handleGlobalSkip, true);
    window.addEventListener("keydown", handleGlobalSkip, true);

    return () => {
      clearTimeout(armTimer);
      window.removeEventListener("pointerdown", handleGlobalSkip, true);
      window.removeEventListener("keydown", handleGlobalSkip, true);
    };
  }, [cutscenePhase, skipCutscene]);

  // Clean unmount safety
  useEffect(() => {
    return () => {
      if (loopRafRef.current) {
        cancelAnimationFrame(loopRafRef.current);
        loopRafRef.current = null;
      }
      if (cutsceneTimerRef.current) {
        clearTimeout(cutsceneTimerRef.current);
        cutsceneTimerRef.current = null;
      }
      stopCutsceneAudio();
      document.body.style.overflow = "";
    };
  }, []);

  // Phase 45: In-Place Loop-de-Loop & Rear Rick & Morty Portal Entry Cutscene
  const startWarpInLoop = () => {
    ensureAudioResumed();
    skipArmedRef.current = false;
    cutscenePhaseRef.current = "warp_in_loop";
    setCutscenePhase("warp_in_loop");
    updatePose("spin");

    const x0 = posRef.current.x;
    const y0 = posRef.current.y;
    const dir =
      flipXRef.current || velRef.current.vx < -0.2 || x0 > window.innerWidth * 0.7
        ? -1
        : 1;

    const isLoopDownward = y0 < 100;
    const R = isLoopDownward
      ? Math.min(55, Math.max(35, (window.innerHeight - y0 - 40) / 2))
      : Math.min(55, Math.max(35, (y0 - 40) / 2));
    const cy = isLoopDownward ? y0 + R : y0 - R;

    const pX = Math.max(80, Math.min(window.innerWidth - 80, x0 - dir * 95));
    const pY = Math.max(80, Math.min(window.innerHeight - 80, y0));
    setRickMortyPortalPos({ x: pX, y: pY });

    playWarpJumpSound();

    if (astronautRef.current && spriteWrapperRef.current) {
      astronautRef.current.style.transition = "none";
      spriteWrapperRef.current.style.transition = "none";
    }

    const duration = 1000;
    const startTime = performance.now();
    let portalTriggered = false;

    const loopStep = (now: number) => {
      const elapsed = now - startTime;
      const u = Math.min(1, Math.max(0, elapsed / duration));
      const theta = 2 * Math.PI * u;
      const x = x0 + dir * R * Math.sin(theta);
      const y = isLoopDownward
        ? cy - R * Math.cos(theta)
        : cy + R * Math.cos(theta);

      posRef.current = { x, y };

      if (astronautRef.current && spriteWrapperRef.current) {
        astronautRef.current.style.transform = `translate3d(${x}px, ${y}px, 0px)`;
        spriteWrapperRef.current.style.transform = `scaleX(${dir}) rotate(${-dir * u * 360}deg)`;
      }

      if (u >= 0.65 && !portalTriggered) {
        portalTriggered = true;
        cutscenePhaseRef.current = "warp_in_portal";
        setCutscenePhase("warp_in_portal");
        playRickMortyPortalSound();
      }

      if (u < 1) {
        loopRafRef.current = requestAnimationFrame(loopStep);
      } else {
        loopRafRef.current = null;
        if (astronautRef.current && spriteWrapperRef.current) {
          astronautRef.current.style.transition =
            "transform 350ms cubic-bezier(0.12, 0.8, 0.32, 1.15)";
          astronautRef.current.style.transform = `translate3d(${pX}px, ${pY}px, 0px) scale(0)`;
          spriteWrapperRef.current.style.transition =
            "transform 350ms cubic-bezier(0.12, 0.8, 0.32, 1.15)";
          spriteWrapperRef.current.style.transform = `scaleX(${dir}) scale(0) rotate(${-dir * 720}deg)`;
        }

        cutsceneTimerRef.current = setTimeout(() => {
          stopCutsceneAudio();
          setMinigameOpen(true);
          cutscenePhaseRef.current = "none";
          setCutscenePhase("none");
          updatePose("idle");
          if (astronautRef.current && spriteWrapperRef.current) {
            astronautRef.current.style.transition = "";
            spriteWrapperRef.current.style.transition = "";
          }
        }, 350);
      }
    };

    loopRafRef.current = requestAnimationFrame(loopStep);
  };

  const handleOpenMinigame = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    ensureAudioResumed();
    setIsHUDOpen(false);
    setIsSpeechBubbleVisible(false);
    setTourSpeech(null);
    resetRoamToIdle(roamRef.current);
    acrobatRef.current.phase = "none";
    stopCutsceneAudio();
    document.body.style.overflow = "";
    setFlythroughActive(false);

    startWarpInLoop();
  };

  // 2. Warp-Out Cutscene: Rick & Morty Sideways Portal -> Horizontal High-Speed Spew -> Comedic Puke
  const handleMinigameExitCutscene = () => {
    ensureAudioResumed();
    skipArmedRef.current = false;
    cutscenePhaseRef.current = "warp_out_portal";
    setCutscenePhase("warp_out_portal");
    stopCutsceneAudio();
    playRickMortyPortalSound();

    const pX = Math.min(180, window.innerWidth * 0.22);
    const pY = Math.max(140, Math.min(window.innerHeight * 0.38, 360));
    setRickMortyPortalPos({ x: pX, y: pY });

    posRef.current = { x: pX, y: pY };
    if (astronautRef.current && spriteWrapperRef.current) {
      astronautRef.current.style.transition = "none";
      astronautRef.current.style.transform = `translate3d(${pX}px, ${pY}px, 0px) scale(0)`;
      spriteWrapperRef.current.style.transition = "none";
      spriteWrapperRef.current.style.transform = `scale(0) rotate(-720deg)`;
    }

    cutsceneTimerRef.current = setTimeout(() => {
      startWarpOutSpew(pX, pY);
    }, 380);
  };

  const startWarpOutSpew = (pX: number, pY: number) => {
    cutscenePhaseRef.current = "warp_out_spew";
    setCutscenePhase("warp_out_spew");
    playComedicEjectSound();
    updatePose("spin");

    const targetX = Math.min(window.innerWidth - 180, pX + 440);
    const targetY = pY + 30;
    posRef.current = { x: targetX, y: targetY };

    if (astronautRef.current && spriteWrapperRef.current) {
      astronautRef.current.style.transition =
        "transform 650ms cubic-bezier(0.12, 0.8, 0.32, 1.15)";
      spriteWrapperRef.current.style.transition =
        "transform 650ms cubic-bezier(0.12, 0.8, 0.32, 1.15)";
      astronautRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0px) scale(1)`;
      spriteWrapperRef.current.style.transform = `scale(1) rotate(720deg)`;
    }

    cutsceneTimerRef.current = setTimeout(() => {
      startWarpOutPuke(targetX, targetY);
    }, 680);
  };

  const startWarpOutPuke = (targetX: number, targetY: number) => {
    cutscenePhaseRef.current = "warp_out_puke";
    setCutscenePhase("warp_out_puke");
    stopCutsceneAudio();
    playComedicRetchSound();
    updatePose("drag");
    setCutsceneQuip(
      "BLEAAARGH! 🤮 Ugh... dimensional turbulence is the worst. Never eating zero-G burritos before warping again..."
    );

    if (astronautRef.current && spriteWrapperRef.current) {
      astronautRef.current.style.transition = "transform 250ms ease-out";
      spriteWrapperRef.current.style.transition = "transform 250ms ease-out";
      astronautRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0px) scale(1)`;
      spriteWrapperRef.current.style.transform = `scale(1) rotate(14deg)`;
      posRef.current = { x: targetX, y: targetY };
    }

    cutsceneTimerRef.current = setTimeout(() => {
      completeWarpOut();
    }, 1800);
  };

  const completeWarpOut = () => {
    stopCutsceneAudio();
    cutscenePhaseRef.current = "none";
    setCutscenePhase("none");
    setCutsceneQuip(null);
    updatePose("idle");
    resetRoamToIdle(roamRef.current);

    if (astronautRef.current && spriteWrapperRef.current) {
      astronautRef.current.style.transition = "";
      spriteWrapperRef.current.style.transition = "";
    }
  };

  // Strictly gate Warp-Out Cutscene to true -> false transition of isMinigameOpen
  useEffect(() => {
    if (wasMinigameOpenRef.current && !isMinigameOpen) {
      handleMinigameExitCutscene();
    }
    wasMinigameOpenRef.current = isMinigameOpen;
  }, [isMinigameOpen]);

  if (!isReady) return null;

  return (
    <>
      {/* ── Background Particle Canvas (Zero-Re-Render Exhaust) ─── */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 pointer-events-none z-[99997]"
      />

      {/* ── Zero-Re-Render Collapsing Reticle Ring on Click-and-Hold ─ */}
      <div
        ref={reticleRef}
        className="fixed top-0 left-0 pointer-events-none z-[99996] will-change-transform hidden"
      >
        <svg
          width="100"
          height="100"
          viewBox="0 0 100 100"
          className="overflow-visible"
        >
          <circle
            ref={reticleCircleRef}
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#8b5cf6"
            strokeWidth="3"
            strokeDasharray="6 4"
            style={{
              filter: "drop-shadow(0 0 8px rgba(139, 92, 246, 0.75))",
            }}
          />
          <circle cx="50" cy="50" r="3.5" fill="#8b5cf6" />
        </svg>
        <div
          ref={reticleLabelRef}
          className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 font-mono text-[9px] uppercase tracking-widest text-nebula-lavender font-bold whitespace-nowrap bg-void-card/90 px-1.5 py-0.5 rounded border border-nebula-violet/30"
        >
          SUMMONING (0%)
        </div>
      </div>

      {/* ── Phase 38 & 44: Rick & Morty Sideways Fluid Portal (Warp Cutscenes) ─── */}
      {(cutscenePhase.startsWith("warp_out") || cutscenePhase === "warp_in_portal") && (
        <div
          className="fixed pointer-events-none z-[99998] will-change-transform"
          style={{
            left: rickMortyPortalPos.x,
            top: rickMortyPortalPos.y,
            transform: "translate(-50%, -50%)",
          }}
        >
          <div
            className={`relative w-48 h-64 flex items-center justify-center ${
              cutscenePhase === "warp_out_dizzy"
                ? "animate-out zoom-out-0 duration-700 opacity-60"
                : "animate-in zoom-in-0 duration-300"
            }`}
          >
            {/* Outer Lime Green Fluid Nebula Aura */}
            <div
              className="absolute inset-0 rounded-full blur-2xl opacity-90 animate-pulse"
              style={{
                background:
                  "radial-gradient(ellipse at center, rgba(74,222,128,0.7) 0%, rgba(163,230,53,0.5) 45%, rgba(34,197,94,0.3) 70%, transparent 100%)",
              }}
            />

            {/* Fluid Dimensional Portal Vortex (Squishy Sideways Oval) */}
            <svg
              className="absolute inset-0 w-full h-full animate-spin"
              style={{ animationDuration: "1.6s" }}
              viewBox="0 0 160 220"
            >
              {/* Outer swirling fluid ring */}
              <ellipse
                cx="80"
                cy="110"
                rx="65"
                ry="95"
                fill="none"
                stroke="url(#rmPortalGrad1)"
                strokeWidth="9"
                strokeDasharray="45 20 60 25"
                strokeLinecap="round"
                style={{ filter: "drop-shadow(0 0 18px rgba(74,222,128,0.95))" }}
              />
              {/* Inner fluid bubbling spiral */}
              <ellipse
                cx="80"
                cy="110"
                rx="48"
                ry="72"
                fill="none"
                stroke="url(#rmPortalGrad2)"
                strokeWidth="7"
                strokeDasharray="30 20 40 15"
                strokeLinecap="round"
                style={{ filter: "drop-shadow(0 0 14px rgba(163,230,53,0.9))" }}
              />
              <defs>
                <linearGradient id="rmPortalGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#4ade80" />
                  <stop offset="50%" stopColor="#a3e635" />
                  <stop offset="100%" stopColor="#22c55e" />
                </linearGradient>
                <linearGradient id="rmPortalGrad2" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#86efac" />
                  <stop offset="50%" stopColor="#4ade80" />
                  <stop offset="100%" stopColor="#65a30d" />
                </linearGradient>
              </defs>
            </svg>

            {/* Dripping Green Spark Particles & Blobs */}
            <div className="absolute inset-2 flex items-center justify-center">
              <div className="w-20 h-32 rounded-full bg-emerald-950/90 border-2 border-lime-300 shadow-[0_0_25px_#4ade80,inset_0_0_15px_#a3e635] flex items-center justify-center overflow-hidden">
                <div className="w-8 h-12 rounded-full bg-lime-300/80 blur-md animate-ping" />
              </div>
            </div>

            {/* Portal Eject Fluid Flares */}
            <div className="absolute -right-6 top-1/2 -translate-y-1/2 flex flex-col gap-3 pointer-events-none">
              <span className="w-8 h-1.5 rounded-full bg-lime-400 blur-[1px] animate-pulse" />
              <span className="w-12 h-2 rounded-full bg-emerald-300 blur-[1px] animate-pulse" />
              <span className="w-6 h-1 rounded-full bg-lime-200 blur-[1px] animate-pulse" />
            </div>
          </div>
        </div>
      )}

      {/* ── Cutscene Dialogue Quip Bubble ─── */}
      {cutsceneQuip && (
        <div
          id="cutscene-dialogue-quip"
          data-testid="cutscene-dialogue-quip"
          className="fixed pointer-events-none z-[100004] will-change-transform animate-in zoom-in-75 duration-200"
          style={{
            left: Math.max(16, Math.min(window.innerWidth - 320, posRef.current.x - 70)),
            top: Math.max(20, posRef.current.y - 75),
          }}
        >
          <div
            className="relative bg-slate-950/95 border-2 border-lime-400 text-lime-300 shadow-[0_0_20px_rgba(74,222,128,0.7)] font-mono text-[11px] font-bold px-3 py-1.5 rounded-xl flex items-center gap-2 max-w-[340px]"
          >
            <span className="text-base animate-bounce">
              {cutscenePhase === "warp_out_puke" ? "🤮" : "💫"}
            </span>
            <span className="leading-tight">{cutsceneQuip}</span>
          </div>
        </div>
      )}

      {/* ── Phase 39: Comedic Portal Puke Droplets Spray & Splat Puddle ── */}
      {cutscenePhase === "warp_out_puke" && (
        <div
          id="mascot-puke-spray"
          data-testid="mascot-puke-spray"
          className="fixed pointer-events-none z-[100002] will-change-transform"
          style={{
            left: posRef.current.x,
            top: posRef.current.y,
          }}
        >
          <style>{`
            @keyframes pukeArc1 {
              0% { transform: translate(32px, 22px) scale(0.3); opacity: 0; }
              15% { opacity: 1; }
              60% { transform: translate(58px, 38px) scale(1.1); opacity: 0.95; }
              100% { transform: translate(84px, 66px) scale(0.8); opacity: 0.85; }
            }
            @keyframes pukeArc2 {
              0% { transform: translate(30px, 24px) scale(0.3); opacity: 0; }
              20% { opacity: 1; }
              65% { transform: translate(50px, 32px) scale(1.2); opacity: 0.95; }
              100% { transform: translate(72px, 68px) scale(0.9); opacity: 0.9; }
            }
            @keyframes pukeArc3 {
              0% { transform: translate(34px, 20px) scale(0.2); opacity: 0; }
              25% { opacity: 1; }
              70% { transform: translate(66px, 42px) scale(1.0); opacity: 0.9; }
              100% { transform: translate(96px, 64px) scale(0.7); opacity: 0.75; }
            }
            @keyframes pukePuddleExpand {
              0% { transform: scale(0.2); opacity: 0; }
              35% { transform: scale(1); opacity: 0.95; }
              80% { transform: scale(1.1); opacity: 0.85; }
              100% { transform: scale(1.15); opacity: 0; }
            }
            @keyframes pukeRipplePulse {
              0% { transform: scale(0.5); opacity: 0.8; }
              100% { transform: scale(1.6); opacity: 0; }
            }
            @keyframes queasyJitter {
              0%, 100% { transform: rotate(14deg) translateY(0); }
              25% { transform: rotate(8deg) translateY(-2px); }
              50% { transform: rotate(18deg) translateY(3px); }
              75% { transform: rotate(11deg) translateY(-1px); }
            }
          `}</style>

          {/* Spray Droplets Stream */}
          <div className="absolute inset-0 pointer-events-none">
            {/* Droplet 1 (Large Neon Green) */}
            <div
              className="absolute w-3.5 h-3.5 rounded-full bg-[#4ade80] shadow-[0_0_8px_#4ade80]"
              style={{ animation: "pukeArc1 0.45s ease-out infinite" }}
            />
            {/* Droplet 2 (Starlight Yellow Chunk) */}
            <div
              className="absolute w-2.5 h-2.5 rounded-sm bg-[#facc15] shadow-[0_0_6px_#facc15]"
              style={{ animation: "pukeArc2 0.5s ease-out infinite 0.08s" }}
            />
            {/* Droplet 3 (Lime Green Particle) */}
            <div
              className="absolute w-3 h-3 rounded-full bg-[#a3e635] shadow-[0_0_8px_#a3e635]"
              style={{ animation: "pukeArc3 0.48s ease-out infinite 0.15s" }}
            />
            {/* Droplet 4 (Small Neon Green) */}
            <div
              className="absolute w-2 h-2 rounded-full bg-[#4ade80]"
              style={{ animation: "pukeArc1 0.42s ease-out infinite 0.22s" }}
            />
            {/* Droplet 5 (Small Yellow) */}
            <div
              className="absolute w-2 h-2 rounded-sm bg-[#facc15]"
              style={{ animation: "pukeArc2 0.46s ease-out infinite 0.28s" }}
            />
            {/* Droplet 6 (Lime Blob) */}
            <div
              className="absolute w-4 h-2.5 rounded-full bg-[#86efac] shadow-[0_0_10px_#86efac]"
              style={{ animation: "pukeArc3 0.52s ease-out infinite 0.1s" }}
            />
          </div>

          {/* Ground Splat Puddle with Expanding Ripple */}
          <div
            className="absolute left-16 top-14 pointer-events-none"
            style={{ animation: "pukePuddleExpand 1.7s ease-out forwards" }}
          >
            {/* Puddle Ripple Rings */}
            <div
              className="absolute -inset-2 rounded-full border border-lime-400/60"
              style={{ animation: "pukeRipplePulse 0.8s ease-out infinite" }}
            />
            <div
              className="absolute -inset-4 rounded-full border border-emerald-400/40"
              style={{ animation: "pukeRipplePulse 0.8s ease-out infinite 0.35s" }}
            />

            {/* Main Splat Shape SVG */}
            <svg width="56" height="32" viewBox="0 0 56 32" className="overflow-visible">
              <path
                d="M 8 18 C 12 10, 22 12, 28 8 C 36 6, 44 12, 48 18 C 52 24, 42 30, 32 28 C 22 30, 14 26, 8 18 Z"
                fill="#4ade80"
                style={{ filter: "drop-shadow(0 0 8px rgba(74,222,128,0.9))" }}
              />
              <path
                d="M 16 18 C 20 13, 26 14, 30 11 C 36 10, 40 14, 42 18 C 44 22, 38 25, 32 24 C 24 25, 20 22, 16 18 Z"
                fill="#a3e635"
              />
              <circle cx="24" cy="18" r="3.5" fill="#facc15" />
              <circle cx="34" cy="16" r="2.5" fill="#facc15" />
              <circle cx="14" cy="22" r="2" fill="#86efac" />
              <circle cx="44" cy="22" r="2.5" fill="#4ade80" />
            </svg>
          </div>
        </div>
      )}

      {/* ── Cutscene Fullscreen Capture & Skip Handler ─── */}
      {cutscenePhase !== "none" && (
        <div
          className="fixed inset-0 z-[100001] cursor-pointer bg-transparent pointer-events-auto"
          onClick={skipCutscene}
          onTouchStart={skipCutscene}
        >
          <div className="absolute bottom-6 right-6 font-mono text-[11px] font-bold text-slate-300/90 bg-slate-900/90 border border-nebula-violet/50 shadow-[0_0_15px_rgba(139,92,246,0.4)] px-3 py-1.5 rounded-full backdrop-blur pointer-events-none select-none animate-pulse">
            Click anywhere or press any key to skip ✕
          </div>
        </div>
      )}

      {/* ── Floating Astronaut Hitbox & HUD Controller ─────────── */}
      <div
        id="aria-pixel-mascot"
        data-testid="aria-pixel-mascot"
        ref={astronautRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onClick={(e) => {
          e.stopPropagation();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onPointerEnter={() => {
          isHoveredRef.current = true;
          setIsHovered(true);
          resetRoamToIdle(roamRef.current);
        }}
        onPointerLeave={() => {
          isHoveredRef.current = false;
          setIsHovered(false);
        }}
        className={`fixed top-0 left-0 z-[99999] pointer-events-auto touch-action-none select-none cursor-grab active:cursor-grabbing will-change-transform ${
          isMinigameOpen ? "opacity-0 pointer-events-none" : ""
        }`}
        style={{
          width: 58,
          height: 58,
        }}
        title="ARIA Cadet — Click to poke/pet, use MENU button for protocols, hold anywhere to summon!"
      >
        {/* Decoupled Inner Sprite Wrapper for Flip & Ironman Tilt */}
        <div
          ref={spriteWrapperRef}
          className={`w-full h-full flex items-center justify-center will-change-transform origin-center ${
            isMascotWiggling ? "animate-bounce" : ""
          }`}
          style={{
            filter:
              cutscenePhase === "warp_out_puke"
                ? "hue-rotate(75deg) drop-shadow(0 0 10px rgba(74,222,128,0.9))"
                : undefined,
            animation:
              cutscenePhase === "warp_out_puke"
                ? "queasyJitter 0.35s ease-in-out infinite"
                : undefined,
          }}
        >
          <PixelAstronaut pose={pose} cursorGaze={cursorGaze} size={58} />


          {/* Dizzy Spiral / Stars Overlay */}
          {cutscenePhase === "warp_out_dizzy" && (
            <div
              className="absolute -top-4 left-1/2 -translate-x-1/2 pointer-events-none z-20 flex items-center justify-center animate-spin"
              style={{ animationDuration: "2s" }}
            >
              <span className="text-base select-none">💫</span>
            </div>
          )}
        </div>

        {/* ── Permanently Visible Tethered Calibrated MENU Chip ── */}
        <button
          id="aria-menu-btn"
          data-testid="aria-menu-btn"
          ref={menuBtnRef}
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            handleToggleMenu(e);
          }}
          onPointerEnter={() => setIsHovered(true)}
          onPointerLeave={() => setIsHovered(false)}
          className={`absolute -top-2.5 -right-3 z-[100003] px-1.5 py-0.5 rounded-md border font-mono text-[9px] font-semibold tracking-[0.16em] shadow-[0_6px_16px_rgba(0,0,0,0.75)] transition-all duration-200 cursor-pointer minigame-cursor-native select-none opacity-100 scale-100 pointer-events-auto active:scale-95 ${
            isHUDOpen
              ? "bg-nebula-violet/30 text-white border-nebula-violet/70"
              : "bg-[#070b17]/[0.96] text-nebula-lavender border-white/20 hover:border-nebula-violet/65 hover:text-white"
          }`}
          aria-label="ARIA Menu"
        >
          MENU
        </button>

        {/* ── Interactive Mascot Speech Bubble (Direct Parent Attached - Sticks to ARIA) ── */}
        <MascotSpeechBubble
          dialogue={activeDialogue}
          visible={isSpeechBubbleVisible && !isHUDOpen && !tourSpeech && cutscenePhase === "none"}
          mascotX={posRef.current.x}
          mascotY={posRef.current.y}
          onCycle={handleCycleDialogue}
          onDismiss={handleDismissSpeech}
          onPointerEnter={() => { bubbleHoveredRef.current = true; }}
          onPointerLeave={() => {
            bubbleHoveredRef.current = false;
            if (activeDialogue) {
              const dur = Math.min(11000, Math.max(6000, activeDialogue.text.length * 85));
              if (speechDurationTimerRef.current) clearTimeout(speechDurationTimerRef.current);
              speechDurationTimerRef.current = setTimeout(() => {
                if (!bubbleHoveredRef.current) {
                  setIsSpeechBubbleVisible(false);
                }
              }, dur);
            }
          }}
        />

        {/* ── Refined Protocol Speech Bubble for Tour Oneliners & Celebrations ── */}
        {tourSpeech && (
          <div
            data-tour-speech="true"
            className={`absolute z-[100001] w-64 px-3.5 py-3 rounded-xl bg-[#070b17]/[0.96] border border-white/[0.13] shadow-[0_16px_40px_-10px_rgba(0,0,0,0.9),0_0_0_1px_rgba(251,191,36,0.18)] pointer-events-none duration-200 ${
              isNearTop
                ? "top-full mt-3 animate-in fade-in slide-in-from-top-2"
                : "bottom-full mb-3 animate-in fade-in slide-in-from-bottom-2"
            } ${
              isNearLeft
                ? "left-0"
                : isNearRight
                ? "right-0"
                : "left-1/2 -translate-x-1/2"
            }`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-starlight-gold/55 to-transparent"
            />
            <div className="flex items-center gap-2 pb-1.5 mb-1.5 border-b border-white/[0.07] font-mono text-[9.5px] uppercase tracking-[0.16em] text-starlight-gold font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-starlight-gold shrink-0" />
              <span>ARIA · Tour</span>
            </div>
            <p className="font-sans text-[12.5px] text-slate-100/95 leading-[1.5]">
              {tourSpeech}
            </p>
            {/* Flush geometric pointer diamond */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute w-2.5 h-2.5 rotate-45 bg-[#070b17] ${
                isNearTop
                  ? "-top-[6px] border-t border-l border-white/[0.13]"
                  : "-bottom-[6px] border-b border-r border-white/[0.13]"
              } ${
                isNearLeft
                  ? "left-5"
                  : isNearRight
                  ? "right-5"
                  : "left-1/2 -translate-x-1/2"
              }`}
            />
          </div>
        )}

        {/* ── Sleek Observatory Command Popover (Speed Run, Chat, Mini Game) ───── */}
        {isHUDOpen && (
          <div
            ref={hudRef}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={`absolute w-56 rounded-xl border border-white/[0.13] bg-[#070b17]/[0.97] p-2 shadow-[0_20px_48px_-10px_rgba(0,0,0,0.92),0_0_0_1px_rgba(139,92,246,0.16)] flex flex-col gap-1 z-50 pointer-events-auto transition-all ${
              isNearRight ? "right-full mr-3.5" : "left-full ml-3.5"
            } ${isNearBottom ? "bottom-0" : "top-0"}`}
          >
            {/* Top subtle luminous accent hairline */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-nebula-violet/55 to-transparent"
            />

            {/* Flush geometric side pointer diamond */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-4 w-2.5 h-2.5 rotate-45 bg-[#070b17] ${
                isNearRight
                  ? "-right-[6px] border-t border-r border-white/[0.13]"
                  : "-left-[6px] border-b border-l border-white/[0.13]"
              }`}
            />

            {/* Header */}
            <div className="flex items-center justify-between px-2 pt-1 pb-2 mb-0.5 border-b border-white/[0.07]">
              <span className="font-mono text-[10px] font-semibold tracking-[0.16em] uppercase text-slate-300 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-starlight-gold" />
                ARIA Command
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsHUDOpen(false);
                }}
                className="flex items-center justify-center w-5 h-5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer minigame-cursor-native transition-colors"
                aria-label="Close menu"
              >
                <X className="w-3 h-3" />
              </button>
            </div>

            {/* 3 Refined Command Rows: Speed Run, Chat, Mini Game */}
            <button
              type="button"
              onClick={(e) => handleStartTour(e)}
              onPointerDown={(e) => e.stopPropagation()}
              className="group flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-slate-200 hover:text-white hover:bg-nebula-violet/15 border border-transparent hover:border-nebula-violet/35 transition-all active:scale-[0.98] cursor-pointer minigame-cursor-native"
            >
              <span className="flex items-center gap-2.5">
                <Compass className="w-3.5 h-3.5 text-nebula-lavender group-hover:text-white transition-colors" />
                <span className="flex flex-col">
                  <span className="font-mono text-[11px] font-semibold tracking-wide">Speed Run</span>
                  <span className="font-sans text-[10px] text-slate-400 leading-tight">Guided 3D orbit tour</span>
                </span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-nebula-lavender group-hover:translate-x-0.5 transition-all" />
            </button>

            <button
              type="button"
              onClick={(e) => handleOpenAIChat(e)}
              onPointerDown={(e) => e.stopPropagation()}
              className="group flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-slate-200 hover:text-white hover:bg-white/[0.06] border border-transparent hover:border-white/[0.12] transition-all active:scale-[0.98] cursor-pointer minigame-cursor-native"
            >
              <span className="flex items-center gap-2.5">
                <MessageSquare className="w-3.5 h-3.5 text-nebula-lavender group-hover:text-white transition-colors" />
                <span className="flex flex-col">
                  <span className="font-mono text-[11px] font-semibold tracking-wide">Ask ARIA</span>
                  <span className="font-sans text-[10px] text-slate-400 leading-tight">Chat about projects</span>
                </span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
            </button>

            <button
              id="aria-minigame-btn"
              data-testid="aria-minigame-btn"
              type="button"
              onClick={(e) => handleOpenMinigame(e)}
              onPointerDown={(e) => e.stopPropagation()}
              className="group flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-slate-200 hover:text-starlight-gold hover:bg-starlight-gold/10 border border-transparent hover:border-starlight-gold/30 transition-all active:scale-[0.98] cursor-pointer minigame-cursor-native"
            >
              <span className="flex items-center gap-2.5">
                <Gamepad2 className="w-3.5 h-3.5 text-starlight-gold transition-colors" />
                <span className="flex flex-col">
                  <span className="font-mono text-[11px] font-semibold tracking-wide">Mini Game</span>
                  <span className="font-sans text-[10px] text-slate-400 leading-tight">Space arcade challenge</span>
                </span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-starlight-gold group-hover:translate-x-0.5 transition-all" />
            </button>
          </div>
        )}
      </div>
    </>
  );
}

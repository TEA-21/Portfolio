"use client";

/**
 * components/ui/MascotChat.tsx
 *
 * Refined Celestial Observatory ARIA Chat Dialog.
 * Bridges the /api/chat LLM agent with the 3D Planetary Solar System & unified 3D flight runway.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import ReactMarkdown from "react-markdown";
import { X, Send, Crosshair } from "lucide-react";
import { usePortfolioStore } from "@/lib/store";
import { scrollToFlightProgress, FLIGHT_STOPS } from "@/lib/flightTelemetry";

const NODE_POSITIONS: Record<string, { x: number; y: number; z: number }> = {
  shadowos:            { x: -3.5, y:  2.0, z: 0 },
  "local-llm":         { x:  0.0, y:  3.5, z: 0 },
  "aela-security":     { x:  0.0, y: -3.5, z: 0 },
  projectparrot:       { x:  3.5, y:  2.0, z: 0 },
  dryaf:               { x: -3.5, y: -2.0, z: 0 },
  "zerotrust-finance": { x:  3.5, y: -2.0, z: 0 },
  teachercopilot:      { x:  2.5, y:  3.0, z: 0 },
  parleylab:           { x: -3.0, y:  3.0, z: 0 },
  "mrz-read":          { x: -2.5, y: -3.0, z: 0 },
  "mpmc-project":      { x:  3.0, y: -3.0, z: 0 },
  privguardweb:        { x:  2.0, y: -3.5, z: 0 },
  civicguard:          { x: -3.0, y: -3.0, z: 0 },
};

const markdownComponents = {
  h1: ({ children }: any) => (
    <h1 className="font-mono text-xs font-bold text-nebula-lavender uppercase tracking-wider mt-2 mb-1 border-b border-white/10 pb-0.5">
      {children}
    </h1>
  ),
  h2: ({ children }: any) => (
    <h2 className="font-mono text-xs font-bold text-starlight-gold uppercase tracking-wider mt-2 mb-1">
      {children}
    </h2>
  ),
  h3: ({ children }: any) => (
    <h3 className="font-mono text-[11px] font-semibold text-nebula-lavender uppercase mt-1.5 mb-0.5">
      {children}
    </h3>
  ),
  p: ({ children }: any) => <p className="mb-1.5 last:mb-0 leading-relaxed">{children}</p>,
  strong: ({ children }: any) => <strong className="font-semibold text-white">{children}</strong>,
  em: ({ children }: any) => <em className="italic text-nebula-lavender">{children}</em>,
  ul: ({ children }: any) => <ul className="space-y-1 my-1.5 pl-3.5 list-disc marker:text-nebula-violet">{children}</ul>,
  ol: ({ children }: any) => <ol className="space-y-1 my-1.5 pl-3.5 list-decimal marker:text-starlight-gold">{children}</ol>,
  li: ({ children }: any) => <li className="pl-0.5 leading-relaxed">{children}</li>,
  code: ({ children }: any) => (
    <code className="font-mono text-[11px] bg-white/[0.06] text-nebula-lavender px-1.5 py-0.5 rounded border border-white/10">
      {children}
    </code>
  ),
  a: ({ href, children }: any) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-nebula-lavender hover:text-white underline decoration-nebula-violet/50 hover:decoration-white transition-colors"
    >
      {children}
    </a>
  ),
};

export function MascotChat({ initialOpen = false }: { initialOpen?: boolean } = {}) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const processedToolCalls = useRef<Set<string>>(new Set());

  const setCamera = usePortfolioStore((s) => s.setCamera);
  const setZoom = usePortfolioStore((s) => s.setZoom);
  const setFocusedNodeId = usePortfolioStore((s) => s.setFocusedNodeId);
  const setSelectedProjectId = usePortfolioStore((s) => s.setSelectedProjectId);
  const setInspection = usePortfolioStore((s) => s.setInspection);
  const focusedNodeId = usePortfolioStore((s) => s.focusedNodeId);
  const isSpeedRunActive = usePortfolioStore((s) => s.isSpeedRunActive);
  const speedRunStepIndex = usePortfolioStore((s) => s.speedRunStepIndex);
  const speedRunProjects = usePortfolioStore((s) => s.speedRunProjects);

  const executeFocusProjectNode = useCallback(
    (rawNodeId: string) => {
      let nodeId = rawNodeId;
      const lower = rawNodeId.toLowerCase();
      if (lower.includes("shadow")) nodeId = "shadowos";
      else if (lower.includes("colibri") || lower.includes("llm") || lower.includes("moe")) nodeId = "local-llm";
      else if (lower.includes("parrot") || lower.includes("esp32")) nodeId = "projectparrot";
      else if (lower.includes("zerotrust") || lower.includes("finance")) nodeId = "zerotrust-finance";
      else if (lower.includes("aela") || lower.includes("cloud")) nodeId = "aela-security";
      else if (lower.includes("dryaf") || lower.includes("water") || lower.includes("oasis")) nodeId = "dryaf";
      else if (lower.includes("parking") || lower.includes("mpmc") || lower.includes("yolo")) nodeId = "mpmc-project";
      else if (lower.includes("privguard") || lower.includes("privacy")) nodeId = "privguardweb";
      else if (lower.includes("civic")) nodeId = "civicguard";
      else if (lower.includes("parley")) nodeId = "parleylab";
      else if (lower.includes("copilot") || lower.includes("teacher")) nodeId = "teachercopilot";
      else if (lower.includes("mrz") || lower.includes("passport")) nodeId = "mrz-read";

      setSelectedProjectId(nodeId);
      setFocusedNodeId(nodeId);
      const targetPos = NODE_POSITIONS[nodeId];
      if (targetPos) {
        setCamera(targetPos);
        setZoom(2.5);
        setInspection();
      }
      scrollToFlightProgress(FLIGHT_STOPS.SOLAR_ARRIVAL, "smooth");
    },
    [setSelectedProjectId, setFocusedNodeId, setCamera, setZoom, setInspection]
  );

  const { messages, setMessages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onToolCall({ toolCall }) {
      const name = (toolCall as any).toolName ?? (toolCall as any).name;
      if (name === "focusProjectNode") {
        const inputArgs = (toolCall as any).input ?? (toolCall as any).args;
        if (inputArgs?.nodeId) {
          executeFocusProjectNode(inputArgs.nodeId);
        }
      }
    },
    onError(error) {
      const rawMessage = error?.message ?? "";
      let isRateLimited = false;
      try {
        const parsed = JSON.parse(rawMessage);
        if (parsed?.code === "RATE_LIMIT_EXCEEDED") {
          isRateLimited = true;
        }
      } catch {
        // Not JSON; fall back to substring pattern check
      }
      if (!isRateLimited && /RATE_LIMIT_EXCEEDED|rate\s*limit|429/i.test(rawMessage)) {
        isRateLimited = true;
      }

      const fallbackText = isRateLimited
        ? "Telemetry relays cooling down. Rate limit (15 requests/minute) reached for this station — pause a moment before sending your next prompt."
        : "Telemetry relay offline. You can ask about ShadowOS, Colibri MoE, ParleyLab, or ZeroTrust Finance, or launch Speed Run from ARIA's menu to tour the 3D Solar System.";
      setMessages((prev) => [
        ...prev,
        {
          id: `fallback-err-${Date.now()}`,
          role: "assistant",
          content: fallbackText,
          parts: [{ type: "text", text: fallbackText }],
        } as any,
      ]);
    },
  });

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    const handleToggle = () => setIsOpen((prev) => !prev);
    window.addEventListener("open-mascot-chat", handleOpen);
    window.addEventListener("toggle-mascot-chat", handleToggle);
    return () => {
      window.removeEventListener("open-mascot-chat", handleOpen);
      window.removeEventListener("toggle-mascot-chat", handleToggle);
    };
  }, []);

  useEffect(() => {
    const isTransmitting = status === "submitted" || status === "streaming";
    window.dispatchEvent(
      new CustomEvent("mascot-transmitting", { detail: isTransmitting })
    );
  }, [status]);

  const onSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    const text = input.trim();
    setInput("");
    sendMessage({ text });
  };

  useEffect(() => {
    if (!messages.length) return;

    const lastMsg = messages[messages.length - 1];
    if (lastMsg.role !== "assistant") return;

    const rawContent =
      (lastMsg as any).content ??
      (lastMsg.parts
        ? lastMsg.parts
            .filter((p: any) => p.type === "text")
            .map((p: any) => p.text)
            .join("")
        : "");
    if (typeof rawContent === "string") {
      const match = rawContent.match(/\[FOCUS:([a-zA-Z0-9_-]+)\]/);
      if (match && match[1] && !processedToolCalls.current.has(`inline-${lastMsg.id}-${match[1]}`)) {
        processedToolCalls.current.add(`inline-${lastMsg.id}-${match[1]}`);
        executeFocusProjectNode(match[1]);
      }
    }

    if (!lastMsg.parts) return;

    for (const part of lastMsg.parts) {
      const partType = (part as any).type;
      const isToolCall =
        partType === "tool-call" ||
        partType === "dynamic-tool" ||
        (typeof partType === "string" && partType.startsWith("tool-"));

      if (isToolCall) {
        const toolName =
          (part as any).toolName ?? (part as any).name ?? partType.replace("tool-", "");
        const toolCallId =
          (part as any).toolCallId ?? (part as any).id ?? `${lastMsg.id}-${toolName}`;

        if (toolName === "focusProjectNode" && !processedToolCalls.current.has(toolCallId)) {
          const inputArgs = (part as any).input ?? (part as any).args;
          if (inputArgs?.nodeId) {
            processedToolCalls.current.add(toolCallId);
            executeFocusProjectNode(inputArgs.nodeId);
          }
        }
      }
    }
  }, [messages, executeFocusProjectNode]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const isLoading = status === "submitted" || status === "streaming";

  if (!isOpen) return null;

  return (
    <div className="fixed bottom-5 left-4 sm:left-6 z-40 pointer-events-auto flex flex-col items-start max-w-[calc(100vw-2rem)]">
      {/* ── Sleek Obsidian Observatory Chat Dialog ── */}
      <div className="relative w-[340px] sm:w-[380px] max-w-full rounded-xl border border-white/[0.13] bg-[#070b17]/[0.97] shadow-[0_20px_56px_-12px_rgba(0,0,0,0.92),0_0_0_1px_rgba(139,92,246,0.18)] flex flex-col max-h-[430px] overflow-hidden">
        {/* Top luminous nebula hairline */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-nebula-violet/60 to-transparent"
        />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-starlight-gold shadow-[0_0_8px_rgba(251,191,36,0.7)] shrink-0" />
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-mono text-[11px] font-bold text-white tracking-[0.16em] uppercase">
                ARIA
              </span>
              <span className="font-mono text-[10px] text-slate-400 tracking-wider truncate">
                Portfolio Guide
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSpeedRunActive && speedRunProjects.length > 0 && (
              <span className="font-mono text-[10px] text-starlight-gold border border-starlight-gold/30 bg-starlight-gold/10 px-2 py-0.5 rounded-md">
                {speedRunStepIndex + 1}/{speedRunProjects.length}
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close ARIA chat"
              className="flex items-center justify-center w-11 h-11 -mr-2 -my-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer minigame-cursor-native"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Messages Stream Container */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-[12.5px] text-slate-200 [scrollbar-width:thin]">
          {messages.length === 0 ? (
            <div className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2.5 font-sans text-[12.5px] leading-relaxed text-slate-300">
              Ask me anything about Taanush&apos;s work at Sstudize, ShadowOS, ParleyLab, Colibri MoE, or ZeroTrust Finance. I can jump directly to any project in the 3D Solar System.
            </div>
          ) : (
            messages.map((m) => {
              const rawTextContent = m.parts
                ? m.parts
                    .filter((p) => p.type === "text")
                    .map((p: any) => p.text)
                    .join("")
                : (m as any).content;

              const textContent =
                typeof rawTextContent === "string"
                  ? rawTextContent.replace(/\[FOCUS:[a-zA-Z0-9_-]+\]/g, "").trim()
                  : rawTextContent;

              if (
                !textContent &&
                !m.parts?.some(
                  (p: any) =>
                    p.type === "tool-call" ||
                    p.type === "dynamic-tool" ||
                    (typeof p.type === "string" && p.type.startsWith("tool-"))
                )
              ) {
                return null;
              }

              return (
                <div
                  key={m.id}
                  className={`flex flex-col gap-1 ${
                    m.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <span className="font-mono text-[9.5px] tracking-[0.14em] uppercase text-slate-500 px-0.5">
                    {m.role === "user" ? "You" : "ARIA"}
                  </span>
                  <div
                    className={`px-3 py-2 rounded-lg max-w-[88%] font-sans text-[12.5px] leading-relaxed ${
                      m.role === "user"
                        ? "bg-nebula-violet/20 text-white border border-nebula-violet/35 whitespace-pre-line"
                        : "bg-white/[0.04] text-slate-100 border border-white/[0.08]"
                    }`}
                  >
                    {m.role === "user" ? (
                      textContent
                    ) : (
                      <div className="max-w-none text-[12.5px]">
                        <ReactMarkdown components={markdownComponents}>
                          {textContent}
                        </ReactMarkdown>
                      </div>
                    )}

                    {/* Tool invocation telemetry chip */}
                    {m.parts?.map((part, pIdx) => {
                      const pType = (part as any).type;
                      if (
                        pType === "tool-call" ||
                        pType === "dynamic-tool" ||
                        (typeof pType === "string" && pType.startsWith("tool-"))
                      ) {
                        const tName =
                          (part as any).toolName ??
                          (part as any).name ??
                          pType.replace("tool-", "");
                        const tInput = (part as any).input ?? (part as any).args;
                        return (
                          <div
                            key={pIdx}
                            className="mt-2 font-mono text-[10.5px] text-starlight-gold bg-starlight-gold/10 px-2 py-1 rounded-md border border-starlight-gold/25 flex items-center gap-1.5"
                          >
                            <Crosshair className="w-3 h-3 shrink-0" />
                            <span>
                              Focused{" "}
                              <strong className="font-semibold text-white">
                                {tInput?.nodeId ?? tName}
                              </strong>
                            </span>
                          </div>
                        );
                      }
                      return null;
                    })}
                  </div>
                </div>
              );
            })
          )}

          {isLoading && (
            <div className="flex items-center gap-2 font-mono text-[11px] text-nebula-lavender py-1">
              <span className="w-1.5 h-1.5 rounded-full bg-nebula-violet animate-pulse" />
              <span>Thinking...</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={onSubmitForm}
          className="flex items-center gap-2 px-3 py-2.5 border-t border-white/[0.08] bg-[#050814]/80"
        >
          <input
            aria-label="Ask ARIA a question"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              focusedNodeId
                ? "Ask ARIA about this system..."
                : "Ask about Taanush or any project..."
            }
            className="flex-1 min-w-0 bg-white/[0.04] border border-white/[0.1] focus:border-nebula-violet/60 rounded-lg px-3 py-1.5 font-sans text-base sm:text-xs min-h-[44px] text-white outline-none transition-colors placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            aria-label="Send message"
            className="flex items-center justify-center w-11 h-11 rounded-lg bg-nebula-violet/25 hover:bg-nebula-violet/45 border border-nebula-violet/50 text-nebula-lavender hover:text-white transition-colors disabled:opacity-35 cursor-pointer minigame-cursor-native shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}

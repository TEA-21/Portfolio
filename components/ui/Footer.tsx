"use client";

/**
 * components/ui/Footer.tsx
 *
 * Refined minimalist footer bar with cohesive monochrome social actions,
 * accessible focus-visible tooltips, and one-click email copy feedback.
 */

import { useState } from "react";
import { Mail, Check } from "lucide-react";
import { playHoverSound, playSelectSound } from "@/lib/audio";

function GithubIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" className={className}>
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
  );
}

function LinkedinIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" className={className}>
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
    </svg>
  );
}

function InstagramIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function XLogo({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

const SOCIAL_LINKS = [
  {
    label: "GitHub",
    href: "https://github.com/TEA-21",
    ariaLabel: "GitHub Profile",
    Icon: GithubIcon,
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/taanush-abraham/",
    ariaLabel: "LinkedIn Profile",
    Icon: LinkedinIcon,
  },
  {
    label: "X",
    href: "https://x.com/TaanushEmmpnk",
    ariaLabel: "X Profile",
    Icon: XLogo,
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/_.tea_21_/",
    ariaLabel: "Instagram Profile",
    Icon: InstagramIcon,
  },
];

const EMAIL = "taanushabrahm@gmail.com";

export function Footer() {
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async (e: React.MouseEvent) => {
    e.preventDefault();
    playSelectSound();
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      return;
    }
  };

  return (
    <footer className="relative z-20 w-full bg-[#030712]/90 px-4 py-4 sm:px-8 lg:px-14">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
      />

      <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-3 sm:flex-row sm:gap-6">
        {/* Left: Quiet Copyright & Identity */}
        <div className="flex flex-col items-center justify-center gap-0.5 font-mono text-[11px] tracking-[0.06em] text-slate-400 sm:flex-row sm:gap-x-2.5 sm:justify-start">
          <span className="font-medium text-slate-200">
            © {new Date().getFullYear()} Taanush Emmanuel Abraham
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-600">
            ·
          </span>
          <span>AI &amp; Celestial Systems</span>
        </div>

        {/* Right: Cohesive Monochrome Social Links + Email Copy */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {SOCIAL_LINKS.map(({ label, href, ariaLabel, Icon }) => (
            <div key={label} className="group relative">
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={ariaLabel}
                onMouseEnter={() => playHoverSound()}
                onClick={() => playSelectSound()}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.02] text-slate-400 transition-colors duration-200 hover:border-white/25 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-starlight-gold/70 active:scale-95"
              >
                <Icon className="h-3.5 w-3.5" />
              </a>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/15 bg-[#070b17] px-2 py-1 font-mono text-[10px] tracking-wide text-slate-200 opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
              >
                {label}
              </span>
            </div>
          ))}

          <span aria-hidden="true" className="mx-1 h-4 w-px bg-white/10" />

          <div className="group relative">
            <button
              type="button"
              onClick={handleCopyEmail}
              onMouseEnter={() => playHoverSound()}
              aria-label="Copy Email Address"
              className={`flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-3 font-mono text-[11px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-starlight-gold/70 active:scale-95 cursor-pointer ${
                copied
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                  : "border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-starlight-gold/45 hover:bg-starlight-gold/10 hover:text-white"
              }`}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Mail className="h-3.5 w-3.5 text-starlight-gold/85" />
              )}
              <span className="hidden sm:inline">{copied ? "Copied" : "Email"}</span>
            </button>
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-full right-0 z-30 mb-2 whitespace-nowrap rounded-md border px-2.5 py-1 font-mono text-[10px] tracking-wide shadow-lg transition-opacity duration-150 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 ${
                copied
                  ? "border-emerald-500/40 bg-[#070b17] text-emerald-300 opacity-100"
                  : "border-white/15 bg-[#070b17] text-slate-200 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
              }`}
            >
              {copied ? "Copied to clipboard" : EMAIL}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

# Taanush Emmanuel Abraham — Interactive 3D Engineering Portfolio

Interactive celestial observatory portfolio built with **Next.js 14 (App Router)**, **React Three Fiber / Three.js**, **Zustand**, **Vercel AI SDK**, and **Tailwind CSS**.

## Architecture Overview

- **WebGL2 Celestial Backdrop (`components/canvas/CosmicBackground.tsx`)**: Procedural deep-space starfield, gravitational lensing shader, and scroll-synchronized flight choreography (`lib/flightTelemetry.ts`).
- **3D Planetary Solar System (`components/canvas/PlanetarySolarSystem.tsx`)**: Interactive 5-domain planetary system with 12 orbiting project moons (`lib/projects.ts`), de-cluttered screen-space label projection (`components/canvas/solar/labelLayout.ts`), Guided & Pilot camera modes, and a 360° Celestial Tour.
- **ARIA AI Companion (`app/api/chat/route.ts`, `components/ui/MascotChat.tsx`, `components/ui/FlyingMascotCompanion.tsx`)**: Streaming OpenRouter chat endpoint with strict origin verification, sliding-window rate limiting (`HTTP 429`), input sanitization, and tool/tag-driven 3D node focus across all 12 canonical projects.
- **Starfall Overdrive Minigame (`components/ui/SpaceArcadeMinigame.tsx`, `lib/minigame/`)**: Canvas arcade shooter with deterministic wave difficulty director (`lib/minigame/difficulty.ts`) and synthesized Web Audio API sound effects (`lib/audio.ts`).
- **State Management (`lib/store/portfolio-store.ts`)**: Request-isolated vanilla Zustand store provided via React Context for App Router SSR safety.

## Scripts

```bash
npm run dev    # Start local Next.js dev server (http://localhost:3000)
npm run build  # Build production bundle
npm run start  # Start production server
npm run lint   # Run ESLint (next lint)
npm test       # Run native Node.js unit tests (--experimental-strip-types)
```

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

| Variable | Description |
| :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | Canonical production URL (used for SEO metadata, sitemap, and `/api/chat` origin allowlist). |
| `OPENROUTER_API_KEY` | OpenRouter API key for live ARIA streaming responses (runs in offline telemetry mode when unset). |
| `OPENROUTER_MODEL` | Optional OpenRouter model override (defaults to `nvidia/nemotron-3.5-lightning:free`). |

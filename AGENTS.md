# Repository Agent Instructions

- **Framework:** Next.js `14.2.35` (App Router) with React `18.3.1`, TypeScript `5`, and Tailwind CSS `3.4.17`.
- **3D Rendering:** `three@0.185.1`, `@react-three/fiber@8.18.0`, and `@react-three/drei@9.122.0` (`transpilePackages` configured in `next.config.mjs`). Avoid `new THREE.*` allocations or React `setState` inside `useFrame`.
- **Canonical Project IDs:** Keep all references in `app/api/chat/route.ts`, `components/ui/MascotChat.tsx`, `lib/store/portfolio-store.ts`, and `components/canvas/PlanetarySolarSystem.tsx` aligned with the 12 project IDs in `lib/projects.ts`.
- **Verification:** Run `npm test`, `npm run lint`, `npm run build`, and `npx tsc --noEmit` after edits.

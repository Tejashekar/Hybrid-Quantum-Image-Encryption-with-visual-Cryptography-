# Components

The site is one page (`src/app/page.tsx`) that tells the project's story and ends in the working studio.

## Stack

| Need | Tool | Notes |
|---|---|---|
| UI transitions, micro-interactions, scroll-driven scenes | `framer-motion` (Motion for React) | `useScroll` / `useTransform` drive every scroll scene; no GSAP needed |
| Particle sphere, cipher visuals, encrypt/decrypt animation | Canvas 2D | ~150 particles; no Three.js needed |
| Lightweight effects (hover, press, focus, keyframes) | CSS in `app/globals.css` | `.btn-primary`, `.btn-secondary`, `.press`, `.card-interactive`, `.card-glow` |
| Icons | `lucide-react` | |
| Reduced motion | `motion-provider.tsx` + CSS media query | framer-motion and CSS both honour the OS setting |

## Story (`experience/`)

| Brief name | File | Export |
|---|---|---|
| LoadingScreen | `loading-screen.tsx` (+ `particle-sphere.tsx`) | `LoadingScreen`, `useIntroDone` |
| LogoReveal / ProjectHero | `logo-reveal.tsx` (+ `logo.tsx`, `drift-field.tsx`) | `LogoReveal` |
| ProjectIntroduction | `introduction.tsx` (+ `cipher-visual.tsx`) | `Introduction` |
| CryptographicVisualization | `overview.tsx`, `pipeline-scene.tsx`, `journey/arch-diagram.tsx` | `Overview`, `PipelineScene`, `ArchDiagram` |
| DevelopmentJourney | `journey.tsx` (content in `src/content/journey.ts`) | `Journey` |
| JourneyTimeline | `journey/timeline.tsx` | `JourneyTimeline`, `JourneyTimelineMobile`, `useJourneyProgress` |
| ApplicationTransition | `app-transition.tsx`, `app-stage.tsx` | `AppTransition`, `AppStage` |
| Navigation | `site-nav.tsx` | `SiteNav` |

## Studio (`workspace/`)

Three layers, kept apart:

1. **Cryptographic services**: `src/lib/api.ts` (unchanged HTTP client for the Flask API) and `src/lib/png-meta.ts` (read-only PNG inspection).
2. **Data hooks** call those services and hold results. They never animate:
   `hooks/use-encryption-session.ts` (upload, encrypt, session decrypt, clear) and `hooks/use-file-decryption.ts` (decrypt uploaded PNGs).
3. **Animation hooks and views.** `hooks/use-visual-run.ts` orchestrates a visual: `begin` before a request, `finish` with its real outcome, `settle` when the last frame is drawn. `crypto-canvas.tsx` draws on its own copy of the pixels and never alters data.

| Brief name | File | Export |
|---|---|---|
| EncryptionWorkspace | `encryption-workspace.tsx` (+ `workspace-toolbar.tsx`) | `EncryptionWorkspace` |
| EncryptionTab | `encryption-tab.tsx` | `EncryptionTab` |
| DecryptionTab | `decryption-tab.tsx` | `DecryptionTab` |
| ImageUploader | `image-uploader.tsx` | `ImageUploader`, `UploadedImage` |
| ImagePreview | `image-preview.tsx` | `ImagePreview`, `Filmstrip`, `Lightbox` |
| EncryptionProgress / DecryptionProgress | `operation-progress.tsx` | `EncryptionProgress`, `DecryptionProgress` |
| SuccessState | `success-state.tsx` | `SuccessCheck`, `EncryptionSuccess`, `DecryptionSuccess` |
| ErrorState | `error-state.tsx` | `ErrorState`, `classifyError` |
| (shared) | `controls.tsx`, `metrics.tsx`, `benchmarks-tab.tsx`, `config.ts` | |

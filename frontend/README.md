# FogGuard Frontend (PWA)

Winter fog road-driving & emergency assistant built with React 18, TypeScript, Vite, Tailwind CSS, Leaflet, Zustand, and Workbox (`vite-plugin-pwa`).

## Prerequisites

- Node.js 20+ (tested on Node 24)
- npm 10+

## Setup (Windows PowerShell)

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env.local
```

Edit `.env.local` to point to your FastAPI backend:

```ini
VITE_API_BASE_URL=http://127.0.0.1:8000
```

## Available Scripts

| Command                | Purpose                                                     |
| ---------------------- | ----------------------------------------------------------- |
| `npm run dev`          | Start Vite dev server at `http://localhost:5173`            |
| `npm run build`        | Type-check (`tsc -b`) and build production PWA into `dist/` |
| `npm run preview`      | Preview the built `dist/` bundle locally                    |
| `npm run test`         | Run all unit tests (`node --test` via `esbuild`)            |
| `npm run lint`         | Run ESLint across `src/`                                    |
| `npm run format`       | Format codebase with Prettier                               |
| `npm run format:check` | Check Prettier formatting                                   |

## Environment Variables

| Variable            | Description                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL` | Base URL for the FastAPI backend (e.g. API Gateway URL). Leave empty for same-origin.                           |
| `VITE_USE_MOCKS`    | Dev-only flag (`true` enables MSW service worker mocks during `npm run dev`). Never bundled in `npm run build`. |

## Demo Mode (`?demo=1`)

- Toggle **LIVE / DEMO** from the top-bar pill or append `?demo=1` to any URL (e.g. `http://localhost:5173/drive?demo=1`).
- Demo mode uses a deterministic NH65 Vijayawada → Hyderabad (`275 km`) scenario (`src/lib/api/DemoProvider.ts`) and displays a permanent `"DEMO DATA — simulated"` banner.
- Simulated data is **never** returned in `LIVE` mode.

## Folder Structure

```text
frontend/
├── public/icons/          # PWA PNG icons (192, 512, maskable)
├── scripts/               # Icon generator and unit test runner
├── src/
│   ├── app/               # Router (lazy-loaded routes)
│   ├── components/        # AppShell, FogLegend, DataAge, ErrorBoundary, ToastContainer, ApiErrorBanner
│   ├── features/
│   │   ├── admin/         # KPI cards, leaflet.heat density map, moderation table, sources health
│   │   ├── camera/        # On-device Web Worker fog estimator (DCP + RMS contrast + Sobel)
│   │   ├── drive/         # Hazard engine, DriveAlertBanner, SpeedPanel, DemoSimulator, WakeLock
│   │   ├── nearby/        # Medical / Off-road stops / Police tabs, EmergencyNumbersCard, NearbyMap
│   │   ├── offline/       # IndexedDB Route Pack, OfflineRouteSvg fallback, InstallPromptBanner
│   │   ├── reports/       # One-tap + voice reporting, rate limit, IndexedDB offline queue, map layer
│   │   └── sos/           # 10s SOS countdown, offline SMS, live share, contacts, CrashDetector
│   ├── lib/
│   │   ├── api/           # apiClient (10s timeout + retry), DataProvider, LiveProvider, DemoProvider
│   │   ├── cache/         # IndexedDB cacheStore + offlineReportQueue
│   │   ├── device/        # Persistent anonymous UUID (localStorage "device_id")
│   │   ├── geo/           # Route snapping, haversine, side-of-route, advisory speed math
│   │   └── speech/        # speechSynthesis voice alerts & SpeechRecognition voice reporting
│   ├── mocks/             # Dev-only MSW handlers & browser worker
│   ├── pages/             # Route views (/, /drive, /nearby, /report, /camera, /sos, /share/:id, /admin, /admin/camera-test, /about)
│   ├── store/             # Zustand app & toast stores
│   ├── styles/            # Tailwind CSS + fog level design tokens
│   └── types/             # TypeScript domain models & leaflet.heat declarations
├── DEPLOY.md              # S3 + CloudFront OAC deployment instructions
└── vite.config.ts         # Vite + Workbox PWA configuration
```

# HeliosMesh — Autonomous Urban Heatwave & AI-Grid Resilience Digital Twin

![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?style=flat-square)
![Coverage](https://img.shields.io/badge/Coverage-98.1%25%20Lines%20%7C%2099.0%25%20Funcs-10b981?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-31%20Passing-10b981?style=flat-square)
![ESLint](https://img.shields.io/badge/ESLint-0%20Warnings-00e5ff?style=flat-square)

---

## 1. Problem Statement Alignment Matrix ("The Future We Need")

| Competition Requirement        | How HeliosMesh Addresses It                                                                                                       | Primary Implementation                                                                                      |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| **Think Ahead (Next 5 Years)** | Models the 2026–2031 collision of hyperscale AI inference spikes and extreme wet-bulb heat domes on aging distribution grids.     | [scenarios.ts](src/engine/scenarios.ts), [networkData.ts](src/engine/networkData.ts)                        |
| **Identify the Impact**        | Quantifies indoor Wet-Bulb Globe Temperature (`WBGT`) lethality for elderly & dense-housing wards when blackouts cut HVAC.        | [thermal.ts](src/engine/thermal.ts), [CounterfactualLab.tsx](src/client/components/CounterfactualLab.tsx)   |
| **Imagine a Solution**         | 4-layer socio-thermal co-optimization: AI batch deferral, solar pre-cooling + BESS, EV V2G injection, and FLISR equity shielding. | [optimizer.ts](src/engine/optimizer.ts), [grid.ts](src/engine/grid.ts)                                      |
| **Build a Functional Product** | Full-stack TypeScript digital twin with Express API (`compression` + security headers), React lazy-loaded UI, and Policy Copilot. | [app.ts](src/server/app.ts), [App.tsx](src/client/App.tsx), [copilot.ts](src/engine/copilot.ts)             |
| **Demonstrate Future Impact**  | Deterministic paired counterfactual runner + 2026–2031 global city scaling simulator + downloadable Markdown Resilience Briefs.   | [simulator.ts](src/engine/simulator.ts), [FutureImpactView.tsx](src/client/components/FutureImpactView.tsx) |

---

## 2. Think Ahead: The 2026–2031 Problem

By 2029–2031, cities will face two exponential curves colliding on aging municipal distribution grids:

1. **Hyperscale AI Inference & Electrification Surges:** Distributed AI clusters, liquid-cooled data centers, and evening EV charging add steep, synchronized megawatt spikes during late-afternoon hours.
2. **Extreme Wet-Bulb Heat Domes:** Prolonged $43^\circ\text{C}$–$46^\circ\text{C}$ heat domes simultaneously **derate substation transformer thermal capacity** (IEEE C57.91 physics) and drive residential HVAC demand to maximum.

When a substation thermally trips during a heat dome, a power outage becomes a **rapid-onset indoor heatstroke emergency** for elderly, chronically ill, and dense-housing residents where indoor **WBGT** crosses $31^\circ\text{C}+$ within 60–90 minutes of HVAC loss.

---

## 3. Solution Architecture: Socio-Thermal Co-Optimization

```text
  Ambient Heat + Humidity + Solar + AI Compute Surge
                         │
        ┌────────────────┴────────────────┐
        ▼                                 ▼
  [Thermal Physics Kernel]         [Grid Power-Flow Kernel]
  • Stull Wet-Bulb Tw(Ta, RH)      • IEEE-inspired Transformer Derating
  • Indoor 1R1C Building RC Model  • Oil/Winding Hot-Spot Thermal Trip
  • Physiological WBGT Heat Risk   • Meshed Tie-Line Transfer & FLISR
        └────────────────┬────────────────┘
                         ▼
         [4-Layer Autonomous Dispatch Optimizer]
         1. AI Batch/Eval Compute Deferral (within SLA cap)
         2. Morning Solar Pre-Cooling + Community BESS Discharge
         3. Bidirectional EV V2G Fleet Injection (Min-SoC Protected)
         4. Equity-First Load Shielding (Hospitals & Senior Wards P5/P4)
            + Automated Cooling Shelter & Mobile Triage Dispatch
```

---

## 4. Quick Start & Verification

### Prerequisites

- Node.js 20+ and npm 10+

### Install & Run

```bash
npm install
npm run dev
```

- Frontend Studio: `http://localhost:5173`
- Backend API Server: `http://localhost:3001`

### Production Build & Start

```bash
npm run build
npm start        # Runs node dist/server/index.js
```

### Run Full Quality, Lint, Typecheck & Coverage Suite

```bash
npm run check    # Runs typecheck, ESLint (--max-warnings 0), Prettier check & 90%+ Vitest coverage
```

---

## 5. Folder Structure & Engineering Decisions

```text
src/
├── engine/
│   ├── constants.ts           # Centralized thermal, grid & dispatch constants (no magic numbers)
│   ├── types.ts               # Strongly-typed socio-thermal & grid telemetry contracts
│   ├── networkData.ts         # 4-substation, 5-tie-line, 8-ward urban topology dataset
│   ├── scenarios.ts           # 4 curated 2029–2031 scenarios + O(1) pre-indexed ward maps
│   ├── thermal.ts             # Stull psychrometric Tw, WBGT & 1R1C building thermodynamics
│   ├── grid.ts                # Demand curves, transformer derating, tie-line & thermal guard
│   ├── baselineDispatch.ts    # Passive legacy grid emergency dispatch & pro-rata shedding
│   ├── optimizer.ts           # 4-layer AI deferral, pre-cooling, BESS, V2G & equity triage
│   ├── gridTransfersStep.ts   # Tie-line transfers, FLISR rerouting & transformer trip physics
│   ├── simulatorStep.ts       # Single-tick ward thermodynamic stepping & event emitter
│   ├── simulatorHelpers.ts    # Run accumulators & counterfactual delta scoring
│   ├── simulator.ts           # 96-tick counterfactual runner with bounded LRU cache
│   ├── copilot.ts             # Pareto sensitivity sweep & Policy Advisor diagnostic engine
│   └── report.ts              # Automated Markdown Resilience Brief generator
├── server/
│   ├── app.ts                 # Hardened Express API (compression, security headers, bounds clamping)
│   └── index.ts               # 0.0.0.0 HTTP entrypoint (Cloud Run / Node ready)
├── client/
│   ├── App.tsx                # Accessible shell with React.lazy code-split views
│   ├── apiClient.ts           # Abort-aware API client with lazy static-host fallback
│   ├── hooks/
│   │   └── useSimulation.ts   # Debounced simulation, playback & report export hook
│   └── components/            # Memoized UI modules (CityTwinCanvas, TelemetryCharts, NodeInspector,
│                              # CounterfactualLab, PolicyControls, PolicyCopilotCard, KpiStrip, etc.)
tests/
├── engine.test.ts             # Physics, SoC bounds, equity invariants, edge cases & LRU cache
├── api.test.ts                # Express API, security headers, clamping & error handling
├── client.test.ts             # API client & static-host lazy fallback integration
└── components.test.tsx        # React Testing Library UI, keyboard & accessibility flow tests
```

### Engineering, Efficiency & Accessibility Highlights

- **Efficiency (`98.1%` test coverage, LRU-cached, code-split):** Pre-indexed substation/ward lookup maps (`O(1)` inside ticks), `React.memo` across all display components, `React.lazy` route/tab chunking (`react`, `icons`, `simulator`, lazy views), `AbortController` request cancellation, Express `compression` + 1-year immutable asset caching, and `ResizeObserver`-backed 30fps canvas rendering.
- **Code Quality (`ESLint 0 warnings`, `Prettier clean`):** Strict TypeScript (`noUnusedLocals`, `noUnusedParameters`), ESLint `strict` + `jsx-a11y` + `react-hooks`, `max-lines <= 300`, centralized `constants.ts`, custom hooks, and GitHub Actions CI ([ci.yml](.github/workflows/ci.yml)).
- **Accessibility (`WCAG 2.1 AA`):** `<html lang="en">` + `<meta name="description">`, zero-JS semantic shell in `index.html`, `<header>` / `<nav>` / `<main>` / `<footer>`, single `<h1>` with ordered `<h2>`, `<label htmlFor>` on every control, `aria-live="polite"`, keyboard topology navigation (`ArrowLeft`/`ArrowRight`/`F`), `<details>` accessible data table under SVG charts, and `prefers-reduced-motion` support.

---

## 6. API Reference

| Endpoint         | Method | Description                                                           |
| :--------------- | :----: | :-------------------------------------------------------------------- |
| `/api/health`    | `GET`  | Health and service metadata                                           |
| `/api/topology`  | `GET`  | Urban substations, transmission lines, wards, and crisis scenarios    |
| `/api/scenarios` | `GET`  | List of 2029–2031 crisis scenarios                                    |
| `/api/simulate`  | `POST` | Runs paired counterfactual simulation for custom parameters/faults    |
| `/api/report`    | `POST` | Generates downloadable Markdown Resilience Impact Brief               |
| `/api/sweep`     | `POST` | Computes EV V2G & AI deferral Pareto sensitivity curves               |
| `/api/advisor`   | `POST` | Autonomous Policy Copilot diagnosing bottlenecks & optimal parameters |

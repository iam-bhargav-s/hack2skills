# HeliosMesh — Autonomous Urban Heatwave & AI-Grid Resilience Digital Twin

---

## 1. Think Ahead: The 2026–2031 Problem

By 2029–2031, cities will face two exponential curves colliding on aging municipal distribution grids:

1. **Hyperscale AI Inference & Electrification Surges:** Distributed AI clusters, liquid-cooled data centers, and evening EV charging add steep, synchronized megawatt spikes during late-afternoon hours.
2. **Extreme Wet-Bulb Heat Domes:** Prolonged $43^\circ\text{C}$–$46^\circ\text{C}$ heat domes simultaneously **derate substation transformer thermal capacity** (IEEE C57.91 physics) and drive residential HVAC demand to maximum.

When a substation thermally trips during a heat dome, a power outage is no longer a mere inconvenience—it becomes a **rapid-onset indoor heatstroke emergency** for elderly, chronically ill, and dense-housing residents.

---

## 2. Identify the Impact & Why Existing Solutions Fail

- **Who Is Most Vulnerable:** Elderly residents, medically fragile patients, and high-density urban wards with older building thermal envelopes (`Eastgate Senior Estates`, `Riverbend Ward`) where indoor Wet-Bulb Globe Temperature (**WBGT**) climbs past lethal limits ($> 31^\circ\text{C}$) within 60–90 minutes of HVAC loss.
- **Why Existing Systems Fail:**
  - **Utility SCADA** optimizes megawatts and transformer relays in isolation—completely blind to indoor human heat lethality or demographic vulnerability.
  - **Municipal Heat Dashboards** broadcast passive weather alerts—completely unable to defer AI compute loads, mobilize bidirectional EV Vehicle-to-Grid (**V2G**) batteries, or switch feeder tie-lines before transformers trip.
  - **Rolling Blackouts Are Equity-Blind:** Conventional load-shedding cuts residential feeders alongside non-urgent commercial or batch AI compute loads.

---

## 3. Imagine a Solution: Socio-Thermal Co-Optimization

**HeliosMesh** is an autonomous socio-thermal microgrid digital twin that couples **electrical power-flow & transformer thermal physics** with **psychrometric indoor building thermodynamics** and **equity-weighted autonomous dispatch**:

```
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
         2. Morning Solar Pre-Charge -> Community BESS Discharge
         3. Bidirectional EV V2G Fleet Injection (Min-SoC Protected)
         4. Equity-First Load Shielding (Hospitals & Senior Wards P5/P4)
            + Automated Cooling Shelter & Mobile Triage Dispatch
```

---

## 4. Product Capabilities

- **Live 60fps Canvas Digital Twin:** Interactive 8-ward, 4-substation, 5-tie-line urban grid with animated power-flow packets, indoor WBGT thermal danger halos, mobile cooling dispatch rings, timeline playback (`00:00`–`23:45`), and clickable fault injection (`Shift+Click` any substation).
- **Paired Counterfactual Impact Lab:** Deterministically simulates **Passive Legacy Grid** vs. **HeliosMesh Autonomous** on the exact same crisis timeline, quantifying:
  - Critical blackout minutes prevented
  - Vulnerable person-hours at lethal heat risk saved
  - Peak indoor temperature & WBGT reduction
  - Substation cascade trips prevented & transformer stress relief
  - Diesel peaker CO₂ avoided & Equity-Weighted Service Score gain
- **Policy & Chaos Engineering Studio:** Live tuning for climate temperature/humidity anomalies, AI compute deferral SLA caps, EV V2G fleet participation & driver min-SoC guarantees, equity weights, and manual substation outage injection.
- **Downloadable Resilience Briefs:** One-click export of structured Markdown impact reports via `POST /api/report`.
- **Zero External Dependencies / Zero API Keys Needed:** Runs 100% locally out of the box with deterministic, testable physics.

---

## 5. Quick Start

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
npm start
```

### Run Automated Tests & Typecheck
```bash
npm test         # 25 unit, invariant, API security, and client fallback tests
npm run typecheck
```

### Engineering, Efficiency & Accessibility Highlights
- **Simulation Efficiency:** Pre-indexed substation/ward lookup tables (`WARDS_BY_SUBSTATION`), single-pass ward/substation peak aggregation, bounded LRU simulation & sweep caching, and `AbortController` cancellation for in-flight requests.
- **Frontend Performance:** Code-split lazy tab bundles (`React.lazy` + `Suspense`), lazy fallback engine import, `ResizeObserver`-cached canvas sizing, and 30fps throttled rendering that respects `prefers-reduced-motion`.
- **Security Hardening:** Strict table-driven bounds clamping (`sanitizeParameters`), `100kb` JSON body limit, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and safe JSON `400` error handling.
- **Accessibility (WCAG 2.1 AA):** Skip-to-content link, `tablist`/`tab`/`tabpanel` semantics, `aria-live` dynamic status regions, explicit `<label htmlFor>` associations on every control, `>= 4.8:1` contrast, and keyboard node cycling (`ArrowLeft`/`ArrowRight`, `F` to toggle substation fault).

---

## 6. Architecture & API Endpoints

```text
src/
├── engine/
│   ├── types.ts        # Strongly-typed socio-thermal & grid telemetry contracts
│   ├── scenarios.ts    # 4 curated 2029–2031 scenarios + pre-indexed ward maps
│   ├── thermal.ts      # Stull psychrometric Tw, WBGT, 1R1C building thermodynamics
│   ├── grid.ts         # Diurnal demand, transformer derating, tie-line & FLISR solver
│   ├── optimizer.ts    # Modular 4-layer AI-deferral + BESS + V2G + equity dispatcher
│   ├── simulator.ts    # 96-tick counterfactual runner, peak summaries & LRU cache
│   ├── copilot.ts      # Pareto sensitivity sweep & Policy Advisor diagnostic engine
│   └── report.ts       # Automated Markdown Resilience Brief generator
├── server/
│   ├── app.ts          # Hardened Express REST API & static production serving
│   └── index.ts        # 0.0.0.0 HTTP entrypoint (Cloud Run / Node ready)
└── client/
    ├── App.tsx         # Accessible mission-control shell with lazy-loaded views
    ├── apiClient.ts    # Abort-aware API client with lazy static-host fallback
    └── components/     # CityTwinCanvas, NodeInspector, TelemetryCharts, CounterfactualLab, PolicyControls, FutureImpactView
tests/
├── engine.test.ts      # Physics, SoC bounds, equity invariants & LRU cache tests
├── api.test.ts         # Express API, security headers, clamping & error tests
└── client.test.ts      # API client & static-host fallback integration tests
```

| Endpoint | Method | Description |
| :--- | :---: | :--- |
| `/api/health` | `GET` | Health and service metadata |
| `/api/topology` | `GET` | Urban substations, transmission lines, wards, and crisis scenarios |
| `/api/scenarios` | `GET` | List of 2029–2031 crisis scenarios |
| `/api/simulate` | `POST` | Runs paired counterfactual simulation for custom parameters/faults |
| `/api/report` | `POST` | Generates downloadable Markdown Resilience Impact Brief |
| `/api/sweep` | `POST` | Computes EV V2G & AI deferral Pareto sensitivity curves |
| `/api/advisor` | `POST` | Autonomous Policy Copilot diagnosing bottlenecks & optimal parameters |

---

## 7. Future Impact (2026–2031 Scalability)

Deployed across **40 heat-vulnerable metropolitan grids** experiencing 18 severe heat-peak days per year, HeliosMesh's co-optimization architecture scales to:
- **Hundreds of thousands of medically fragile residents protected annually** from indoor thermal lethality
- **Tens of thousands of critical blackout hours eliminated** across hospitals and senior estates
- **Thousands of tonnes of diesel peaker CO₂ displaced** by shifting deferrable AI compute and tapping idle EV battery fleets

import {
  Activity,
  AlertTriangle,
  Flame,
  HeartPulse,
  Pause,
  Play,
  Shield,
  Sliders,
  Sparkles,
  Zap,
  ZapOff
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CRISIS_SCENARIOS,
  DEFAULT_SIMULATION_PARAMETERS
} from '../engine/scenarios.js';
import {
  CounterfactualResult,
  SimulationParameters
} from '../engine/types.js';
import {
  exportReportApi,
  simulateCounterfactualApi
} from './apiClient.ts';
import { CityTwinCanvas } from './components/CityTwinCanvas.tsx';
import { NodeInspector } from './components/NodeInspector.tsx';
import { TelemetryCharts } from './components/TelemetryCharts.tsx';

const CounterfactualLab = lazy(() =>
  import('./components/CounterfactualLab.tsx').then((m) => ({ default: m.CounterfactualLab }))
);
const PolicyControls = lazy(() =>
  import('./components/PolicyControls.tsx').then((m) => ({ default: m.PolicyControls }))
);
const FutureImpactView = lazy(() =>
  import('./components/FutureImpactView.tsx').then((m) => ({ default: m.FutureImpactView }))
);

type ActiveTab = 'twin' | 'counterfactual' | 'policy' | 'impact';

const SHORT_SCENARIO_LABELS: Record<string, string> = {
  'heat-dome-ai-2030': '2030 Heat Dome + AI Spike',
  'monsoon-humidity-blackout': '2029 Humidity + N-2 Cascade',
  'ai-grid-oscillation-2031': '2031 AI Surge + Solar Cliff',
  'hospital-microgrid-island': '2030 Storm + Medical Islanding'
};

export default function App() {
  const [parameters, setParameters] = useState<SimulationParameters>(
    DEFAULT_SIMULATION_PARAMETERS
  );
  const [result, setResult] = useState<CounterfactualResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<'helios' | 'baseline'>('helios');
  const [activeTab, setActiveTab] = useState<ActiveTab>('twin');
  const [currentTickIdx, setCurrentTickIdx] = useState<number>(62); // 15:30 peak stress
  const [playing, setPlaying] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string>('elderly-east');
  const [selectedKind, setSelectedKind] = useState<'ward' | 'substation'>('ward');
  const [exporting, setExporting] = useState<boolean>(false);

  const startCrisisPeakReplay = () => {
    setCurrentTickIdx(44);
    setPlaying(true);
  };

  const runSimulation = useCallback(
    async (params: SimulationParameters, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const data = await simulateCounterfactualApi(params, signal);
        setResult(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Simulation request failed');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void runSimulation(parameters, controller.signal);
    }, 80);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [parameters, runSimulation]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setCurrentTickIdx((prev) => (prev >= 95 ? 0 : prev + 1));
    }, 260);
    return () => clearInterval(id);
  }, [playing]);

  const handleToggleSubstationFault = useCallback((substationId: string) => {
    setParameters((prev) => {
      const exists = prev.manualTrippedSubstations.includes(substationId);
      return {
        ...prev,
        manualTrippedSubstations: exists
          ? prev.manualTrippedSubstations.filter((id) => id !== substationId)
          : [...prev.manualTrippedSubstations, substationId]
      };
    });
  }, []);

  const handleExportReport = useCallback(async () => {
    setExporting(true);
    try {
      const data = await exportReportApi(parameters);
      const blob = new Blob([data.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `heliosmesh-resilience-${data.scenarioId}.md`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }, [parameters]);

  const activeScenario = useMemo(
    () => CRISIS_SCENARIOS.find((s) => s.id === parameters.scenarioId) ?? CRISIS_SCENARIOS[0],
    [parameters.scenarioId]
  );

  const activeRun = useMemo(() => {
    if (!result) return null;
    return mode === 'helios' ? result.helios : result.baseline;
  }, [result, mode]);

  const currentTickState = activeRun?.ticks[currentTickIdx] ?? activeRun?.ticks[0];

  const visibleEvents = useMemo(() => {
    if (!activeRun) return [];
    return activeRun.events
      .filter((e) => e.tick <= currentTickIdx)
      .slice(-12)
      .reverse();
  }, [activeRun, currentTickIdx]);

  const inspectedWard = useMemo(() => {
    if (!result || !currentTickState || selectedKind !== 'ward') return null;
    const wardMeta = result.wards.find((w) => w.id === selectedId) ?? result.wards[0];
    return { wardMeta, tickWard: currentTickState.wards[wardMeta.id] };
  }, [result, currentTickState, selectedId, selectedKind]);

  const inspectedSub = useMemo(() => {
    if (!result || !currentTickState || selectedKind !== 'substation') return null;
    const subMeta = result.substations.find((s) => s.id === selectedId) ?? result.substations[0];
    return { subMeta, tickSub: currentTickState.substations[subMeta.id] };
  }, [result, currentTickState, selectedId, selectedKind]);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Unified Single-Row Top Bar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            <Zap size={20} />
          </div>
          <div>
            <div className="brand-title">
              HeliosMesh
              <span className="badge-pill">2026–2031 Twin</span>
            </div>
            <div className="brand-sub">AI-Grid &amp; Heatwave Life-Safety Engine</div>
          </div>
        </div>

        <nav className="nav-tabs" role="tablist" aria-label="Primary Views">
          <button
            id="tab-twin"
            role="tab"
            aria-selected={activeTab === 'twin'}
            aria-controls="panel-twin"
            className={`nav-tab ${activeTab === 'twin' ? 'active' : ''}`}
            onClick={() => setActiveTab('twin')}
          >
            <Activity size={15} aria-hidden="true" /> Live Digital Twin
          </button>
          <button
            id="tab-counterfactual"
            role="tab"
            aria-selected={activeTab === 'counterfactual'}
            aria-controls="panel-counterfactual"
            className={`nav-tab ${activeTab === 'counterfactual' ? 'active' : ''}`}
            onClick={() => setActiveTab('counterfactual')}
          >
            <Shield size={15} aria-hidden="true" /> Impact Comparison
          </button>
          <button
            id="tab-policy"
            role="tab"
            aria-selected={activeTab === 'policy'}
            aria-controls="panel-policy"
            className={`nav-tab ${activeTab === 'policy' ? 'active' : ''}`}
            onClick={() => setActiveTab('policy')}
          >
            <Sliders size={15} aria-hidden="true" /> Policy &amp; AI Copilot
          </button>
          <button
            id="tab-impact"
            role="tab"
            aria-selected={activeTab === 'impact'}
            aria-controls="panel-impact"
            className={`nav-tab ${activeTab === 'impact' ? 'active' : ''}`}
            onClick={() => setActiveTab('impact')}
          >
            <Sparkles size={15} aria-hidden="true" /> 2030 Mission &amp; Scale
          </button>
        </nav>

        <div className="mode-switch" role="group" aria-label="Simulation Mode">
          <button
            className={`mode-btn ${mode === 'helios' ? 'active-helios' : ''}`}
            aria-pressed={mode === 'helios'}
            onClick={() => setMode('helios')}
            data-testid="mode-helios"
          >
            <Shield size={14} aria-hidden="true" /> HeliosMesh
          </button>
          <button
            className={`mode-btn ${mode === 'baseline' ? 'active-baseline' : ''}`}
            aria-pressed={mode === 'baseline'}
            onClick={() => setMode('baseline')}
            data-testid="mode-baseline"
          >
            <AlertTriangle size={14} aria-hidden="true" /> Passive Grid
          </button>
        </div>
      </header>

      {/* Clean Compact Scenario Selector Strip */}
      <section className="scenario-strip" aria-label="2029-2031 Crisis Scenarios">
        <div className="scenario-strip-head">
          <div className="scenario-pills">
            {CRISIS_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                className={`scenario-pill ${parameters.scenarioId === sc.id ? 'active' : ''}`}
                aria-pressed={parameters.scenarioId === sc.id}
                onClick={() => setParameters((prev) => ({ ...prev, scenarioId: sc.id }))}
              >
                {SHORT_SCENARIO_LABELS[sc.id] ?? sc.name}
              </button>
            ))}
          </div>
          <span className="badge-pill tabular">
            {activeScenario.peakAmbientTempC}°C Peak · {activeScenario.relativeHumidityPct}% RH · AI ×
            {activeScenario.aiComputeSpikeMultiplier}
          </span>
        </div>
        <div className="scenario-summary">
          <strong>{activeScenario.name}:</strong> {activeScenario.description}
        </div>
      </section>

      {error && (
        <div className="panel panel-error" role="alert">
          Error running physics engine: {error}
        </div>
      )}

      {/* Spacious 4-Card KPI Strip */}
      {result && activeRun && (
        <section className="kpi-strip" aria-label="Key Resilience Metrics" aria-live="polite">
          <div className="kpi-card" data-testid="kpi-resilience">
            <div className="kpi-label">
              <span>
                {mode === 'helios' ? 'Urban Resilience Index' : 'Passive Grid Equity Score'}
              </span>
              <Shield
                size={15}
                className={mode === 'helios' ? 'c-cyan' : 'c-crimson'}
                aria-hidden="true"
              />
            </div>
            <div className={`kpi-value tabular ${mode === 'helios' ? 'c-cyan' : 'c-crimson'}`}>
              {mode === 'helios' ? result.impactDelta.resilienceIndex : activeRun.summary.equityScore}
              <span className="kpi-unit"> / 100</span>
            </div>
            <div className="kpi-delta c-emerald">
              +{result.impactDelta.equityScoreGain} pts equity shielding vs. legacy grid
            </div>
          </div>

          <div className="kpi-card" data-testid="kpi-residents">
            <div className="kpi-label">
              <span>
                {mode === 'helios'
                  ? 'Vulnerable Residents Protected'
                  : 'Vulnerable Person-Hrs at Risk'}
              </span>
              <HeartPulse
                size={15}
                className={mode === 'helios' ? 'c-emerald' : 'c-crimson'}
                aria-hidden="true"
              />
            </div>
            <div className={`kpi-value tabular ${mode === 'helios' ? 'c-emerald' : 'c-crimson'}`}>
              {mode === 'helios'
                ? result.impactDelta.residentsProtectedEstimate.toLocaleString()
                : activeRun.summary.vulnerablePersonHoursAtRisk.toLocaleString()}
            </div>
            <div className="kpi-delta c-emerald">
              {result.impactDelta.vulnerablePersonHoursSaved.toLocaleString()} lethal heat person-hrs
              saved
            </div>
          </div>

          <div className="kpi-card" data-testid="kpi-outage">
            <div className="kpi-label">
              <span>Critical Outage Minutes ({mode === 'helios' ? 'Helios' : 'Passive'})</span>
              <ZapOff
                size={15}
                className={activeRun.summary.blackoutWardMinutes === 0 ? 'c-emerald' : 'c-crimson'}
                aria-hidden="true"
              />
            </div>
            <div
              className={`kpi-value tabular ${activeRun.summary.blackoutWardMinutes === 0 ? 'c-emerald' : 'c-crimson'}`}
            >
              {activeRun.summary.blackoutWardMinutes} min
            </div>
            <div className="kpi-delta c-cyan">
              {result.impactDelta.blackoutMinutesPrevented} min prevented ·{' '}
              {result.impactDelta.substationTripsPrevented} cascade trips avoided
            </div>
          </div>

          <div className="kpi-card" data-testid="kpi-thermal">
            <div className="kpi-label">
              <span>Peak Indoor Heat / Transformer Stress</span>
              <Flame
                size={15}
                className={activeRun.summary.peakWbgtC >= 29.2 ? 'c-crimson' : 'c-amber'}
                aria-hidden="true"
              />
            </div>
            <div
              className={`kpi-value tabular ${activeRun.summary.peakWbgtC >= 29.2 ? 'c-crimson' : 'c-emerald'}`}
            >
              {activeRun.summary.peakWbgtC}°C{' '}
              <span className="kpi-unit">· {activeRun.summary.peakTransformerStressPct}%</span>
            </div>
            <div className="kpi-delta c-emerald">
              -{result.impactDelta.peakTransformerStressReductionPct}% transformer stress ·{' '}
              {result.impactDelta.co2AvoidedKg.toLocaleString()} kg CO₂ saved
            </div>
          </div>
        </section>
      )}

      {/* Main Content */}
      <main id="main-content">
        {loading && !result ? (
          <div className="panel" aria-live="polite">
            Initializing socio-thermal microgrid simulation...
          </div>
        ) : result && activeRun && currentTickState ? (
          <Suspense fallback={<div className="panel">Loading view...</div>}>
            {activeTab === 'twin' && (
              <div id="panel-twin" role="tabpanel" aria-labelledby="tab-twin" className="stack-lg">
                <div className="twin-grid">
                  <div className="panel">
                    <div className="panel-header">
                      <div>
                        <div className="panel-title">
                          Interactive City Thermal &amp; Substation Topology
                        </div>
                        <div className="panel-subtitle">
                          Click any ward or substation to inspect live telemetry · Shift+Click a substation to inject or clear a fault
                        </div>
                      </div>
                      <span className="badge-pill tabular">
                        {currentTickState.timeLabel} · {currentTickState.totalServedMW.toFixed(0)} /{' '}
                        {currentTickState.totalDemandMW.toFixed(0)} MW
                      </span>
                    </div>

                    <CityTwinCanvas
                      substations={result.substations}
                      wards={result.wards}
                      tickState={currentTickState}
                      selectedId={selectedId}
                      mode={mode}
                      onSelectNode={(id, kind) => {
                        setSelectedId(id);
                        setSelectedKind(kind);
                      }}
                      onToggleSubstationFault={handleToggleSubstationFault}
                    />

                    <div className="timeline-bar">
                      <button
                        className="btn btn-primary"
                        onClick={() => setPlaying((p) => !p)}
                      >
                        {playing ? (
                          <Pause size={14} aria-hidden="true" />
                        ) : (
                          <Play size={14} aria-hidden="true" />
                        )}
                        {playing ? 'Pause' : 'Play 24h'}
                      </button>
                      <button
                        className="btn"
                        onClick={startCrisisPeakReplay}
                        title="Replay afternoon peak stress from 11:00 solar pre-cooling through evening recovery"
                      >
                        <Sparkles size={14} className="c-cyan" aria-hidden="true" /> Peak Demo
                      </button>
                      <label htmlFor="timeline-scrubber" className="sr-only">
                        24-hour simulation timeline scrubber
                      </label>
                      <input
                        id="timeline-scrubber"
                        type="range"
                        className="slider"
                        min={0}
                        max={95}
                        value={currentTickIdx}
                        onChange={(e) => {
                          setPlaying(false);
                          setCurrentTickIdx(Number(e.target.value));
                        }}
                      />
                      <span className="tabular timeline-clock">{currentTickState.timeLabel}</span>
                    </div>
                  </div>

                  {/* Right Column: Inspector + Event Trail */}
                  <div className="stack-lg">
                    <NodeInspector
                      wards={result.wards}
                      substations={result.substations}
                      selectedId={selectedId}
                      selectedKind={selectedKind}
                      inspectedWard={inspectedWard}
                      inspectedSub={inspectedSub}
                      manualTrippedSubstations={parameters.manualTrippedSubstations}
                      onSelectNode={(id, kind) => {
                        setSelectedId(id);
                        setSelectedKind(kind);
                      }}
                      onToggleSubstationFault={handleToggleSubstationFault}
                    />

                    <div className="panel" style={{ flex: 1 }}>
                      <div className="panel-header">
                        <div>
                          <div className="panel-title">Autonomous Dispatch &amp; Relay Log</div>
                          <div className="panel-subtitle">
                            Interventions &amp; cascade protection events up to{' '}
                            {currentTickState.timeLabel}
                          </div>
                        </div>
                      </div>
                      <div className="event-list" aria-live="polite">
                        {visibleEvents.map((ev, idx) => (
                          <div
                            key={`${ev.tick}-${ev.targetId}-${idx}`}
                            className={`event-row sev-${ev.severity}`}
                          >
                            <div className="event-meta">
                              <span className="tabular">
                                {ev.timeLabel} · {ev.category.replace('_', ' ').toUpperCase()}
                              </span>
                              <span>{ev.targetId}</span>
                            </div>
                            <div>{ev.message}</div>
                          </div>
                        ))}
                        {visibleEvents.length === 0 && (
                          <div className="panel-subtitle">
                            Grid running in morning solar surplus window ({currentTickState.timeLabel}
                            ). Click <strong>Peak Demo</strong> or scrub to 13:00–20:00 to observe
                            active interventions.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <TelemetryCharts
                  baselineTicks={result.baseline.ticks}
                  heliosTicks={result.helios.ticks}
                  activeTicks={activeRun.ticks}
                  currentTick={currentTickIdx}
                  mode={mode}
                />
              </div>
            )}

            {activeTab === 'counterfactual' && (
              <div id="panel-counterfactual" role="tabpanel" aria-labelledby="tab-counterfactual">
                <CounterfactualLab
                  result={result}
                  onExportReport={handleExportReport}
                  exporting={exporting}
                />
              </div>
            )}

            {activeTab === 'policy' && (
              <div id="panel-policy" role="tabpanel" aria-labelledby="tab-policy">
                <PolicyControls
                  parameters={parameters}
                  substations={result.substations}
                  onChange={setParameters}
                />
              </div>
            )}

            {activeTab === 'impact' && (
              <div id="panel-impact" role="tabpanel" aria-labelledby="tab-impact">
                <FutureImpactView result={result} />
              </div>
            )}
          </Suspense>
        ) : null}
      </main>
    </div>
  );
}

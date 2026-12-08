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
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { CounterfactualLab } from './components/CounterfactualLab.tsx';
import { FutureImpactView } from './components/FutureImpactView.tsx';
import { PolicyControls } from './components/PolicyControls.tsx';
import { TelemetryCharts } from './components/TelemetryCharts.tsx';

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
  const [currentTickIdx, setCurrentTickIdx] = useState<number>(62); // 15:30 peak heatwave stress
  const [playing, setPlaying] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string>('elderly-east');
  const [selectedKind, setSelectedKind] = useState<'ward' | 'substation'>('ward');
  const [exporting, setExporting] = useState<boolean>(false);

  const startCrisisPeakReplay = () => {
    setCurrentTickIdx(44); // 11:00 AM solar pre-cooling -> 15:30 peak -> 21:00 recovery
    setPlaying(true);
  };

  const runSimulation = useCallback(async (params: SimulationParameters) => {
    setLoading(true);
    setError(null);
    try {
      const data = await simulateCounterfactualApi(params);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation request failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void runSimulation(parameters);
    }, 80);
    return () => clearTimeout(timer);
  }, [parameters, runSimulation]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setCurrentTickIdx((prev) => (prev >= 95 ? 0 : prev + 1));
    }, 260);
    return () => clearInterval(id);
  }, [playing]);

  const handleToggleSubstationFault = (substationId: string) => {
    setParameters((prev) => {
      const exists = prev.manualTrippedSubstations.includes(substationId);
      return {
        ...prev,
        manualTrippedSubstations: exists
          ? prev.manualTrippedSubstations.filter((id) => id !== substationId)
          : [...prev.manualTrippedSubstations, substationId]
      };
    });
  };

  const handleExportReport = async () => {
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
  };

  const activeScenario = useMemo(
    () => CRISIS_SCENARIOS.find((s) => s.id === parameters.scenarioId) ?? CRISIS_SCENARIOS[0],
    [parameters.scenarioId]
  );

  const activeRun = useMemo(() => {
    if (!result) return null;
    return mode === 'helios' ? result.helios : result.baseline;
  }, [result, mode]);

  const currentTickState = activeRun?.ticks[currentTickIdx] ?? activeRun?.ticks[0];

  const inspectedWard = useMemo(() => {
    if (!result || !currentTickState || selectedKind !== 'ward') return null;
    const wardMeta = result.wards.find((w) => w.id === selectedId) ?? result.wards[0];
    const tickWard = currentTickState.wards[wardMeta.id];
    return { wardMeta, tickWard };
  }, [result, currentTickState, selectedId, selectedKind]);

  const inspectedSub = useMemo(() => {
    if (!result || !currentTickState || selectedKind !== 'substation') return null;
    const subMeta = result.substations.find((s) => s.id === selectedId) ?? result.substations[0];
    const tickSub = currentTickState.substations[subMeta.id];
    return { subMeta, tickSub };
  }, [result, currentTickState, selectedId, selectedKind]);

  return (
    <div className="app-shell">
      {/* Unified Single-Row Top Bar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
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

        <nav className="nav-tabs" aria-label="Primary Views">
          <button
            className={`nav-tab ${activeTab === 'twin' ? 'active' : ''}`}
            onClick={() => setActiveTab('twin')}
          >
            <Activity size={15} /> Live Digital Twin
          </button>
          <button
            className={`nav-tab ${activeTab === 'counterfactual' ? 'active' : ''}`}
            onClick={() => setActiveTab('counterfactual')}
          >
            <Shield size={15} /> Impact Comparison
          </button>
          <button
            className={`nav-tab ${activeTab === 'policy' ? 'active' : ''}`}
            onClick={() => setActiveTab('policy')}
          >
            <Sliders size={15} /> Policy &amp; AI Copilot
          </button>
          <button
            className={`nav-tab ${activeTab === 'impact' ? 'active' : ''}`}
            onClick={() => setActiveTab('impact')}
          >
            <Sparkles size={15} /> 2030 Mission &amp; Scale
          </button>
        </nav>

        <div className="mode-switch" role="group" aria-label="Simulation Mode">
          <button
            className={`mode-btn ${mode === 'helios' ? 'active-helios' : ''}`}
            onClick={() => setMode('helios')}
            data-testid="mode-helios"
          >
            <Shield size={14} /> HeliosMesh
          </button>
          <button
            className={`mode-btn ${mode === 'baseline' ? 'active-baseline' : ''}`}
            onClick={() => setMode('baseline')}
            data-testid="mode-baseline"
          >
            <AlertTriangle size={14} /> Passive Grid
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
                onClick={() => setParameters((prev) => ({ ...prev, scenarioId: sc.id }))}
              >
                {SHORT_SCENARIO_LABELS[sc.id] ?? sc.name}
              </button>
            ))}
          </div>
          <span className="badge-pill tabular">
            {activeScenario.peakAmbientTempC}°C Peak · {activeScenario.relativeHumidityPct}% RH · AI ×{activeScenario.aiComputeSpikeMultiplier}
          </span>
        </div>
        <div className="scenario-summary">
          <strong>{activeScenario.name}:</strong> {activeScenario.description}
        </div>
      </section>

      {error && (
        <div className="panel" style={{ borderColor: 'var(--crimson)', color: '#ff9c96' }}>
          Error running physics engine: {error}
        </div>
      )}

      {/* Spacious 4-Card KPI Strip */}
      {result && activeRun && (
        <section className="kpi-strip" aria-label="Key Resilience Metrics">
          <div className="kpi-card" data-testid="kpi-resilience">
            <div className="kpi-label">
              <span>{mode === 'helios' ? 'Urban Resilience Index' : 'Passive Grid Equity Score'}</span>
              <Shield size={15} className={mode === 'helios' ? 'c-cyan' : 'c-crimson'} />
            </div>
            <div className={`kpi-value tabular ${mode === 'helios' ? 'c-cyan' : 'c-crimson'}`}>
              {mode === 'helios' ? result.impactDelta.resilienceIndex : activeRun.summary.equityScore}
              <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}> / 100</span>
            </div>
            <div className="kpi-delta c-emerald">
              +{result.impactDelta.equityScoreGain} pts equity shielding vs. legacy grid
            </div>
          </div>

          <div className="kpi-card" data-testid="kpi-residents">
            <div className="kpi-label">
              <span>{mode === 'helios' ? 'Vulnerable Residents Protected' : 'Vulnerable Person-Hrs at Risk'}</span>
              <HeartPulse size={15} className={mode === 'helios' ? 'c-emerald' : 'c-crimson'} />
            </div>
            <div className={`kpi-value tabular ${mode === 'helios' ? 'c-emerald' : 'c-crimson'}`}>
              {mode === 'helios'
                ? result.impactDelta.residentsProtectedEstimate.toLocaleString()
                : activeRun.summary.vulnerablePersonHoursAtRisk.toLocaleString()}
            </div>
            <div className="kpi-delta c-emerald">
              {result.impactDelta.vulnerablePersonHoursSaved.toLocaleString()} lethal heat person-hrs saved
            </div>
          </div>

          <div className="kpi-card" data-testid="kpi-outage">
            <div className="kpi-label">
              <span>Critical Outage Minutes ({mode === 'helios' ? 'Helios' : 'Passive'})</span>
              <ZapOff size={15} className={activeRun.summary.blackoutWardMinutes === 0 ? 'c-emerald' : 'c-crimson'} />
            </div>
            <div className={`kpi-value tabular ${activeRun.summary.blackoutWardMinutes === 0 ? 'c-emerald' : 'c-crimson'}`}>
              {activeRun.summary.blackoutWardMinutes} min
            </div>
            <div className="kpi-delta c-cyan">
              {result.impactDelta.blackoutMinutesPrevented} min prevented · {result.impactDelta.substationTripsPrevented} cascade trips avoided
            </div>
          </div>

          <div className="kpi-card" data-testid="kpi-thermal">
            <div className="kpi-label">
              <span>Peak Indoor Heat / Transformer Stress</span>
              <Flame size={15} className={activeRun.summary.peakWbgtC >= 29.2 ? 'c-crimson' : 'c-amber'} />
            </div>
            <div className={`kpi-value tabular ${activeRun.summary.peakWbgtC >= 29.2 ? 'c-crimson' : 'c-emerald'}`}>
              {activeRun.summary.peakWbgtC}°C <span style={{ fontSize: '0.95rem', color: 'var(--text-secondary)' }}>· {activeRun.summary.peakTransformerStressPct}%</span>
            </div>
            <div className="kpi-delta c-emerald">
              -{result.impactDelta.peakTransformerStressReductionPct}% transformer stress · {result.impactDelta.co2AvoidedKg.toLocaleString()} kg CO₂ saved
            </div>
          </div>
        </section>
      )}

      {/* Main Content */}
      <main>
        {loading && !result ? (
          <div className="panel">Initializing socio-thermal microgrid simulation...</div>
        ) : result && activeRun && currentTickState ? (
          <>
            {activeTab === 'twin' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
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
                        {currentTickState.timeLabel} · {currentTickState.totalServedMW.toFixed(0)} / {currentTickState.totalDemandMW.toFixed(0)} MW
                      </span>
                    </div>

                    <CityTwinCanvas
                      substations={result.substations}
                      lines={result.lines}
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
                        {playing ? <Pause size={14} /> : <Play size={14} />}
                        {playing ? 'Pause' : 'Play 24h'}
                      </button>
                      <button
                        className="btn"
                        onClick={startCrisisPeakReplay}
                        title="Replay afternoon peak stress from 11:00 solar pre-cooling through evening recovery"
                      >
                        <Sparkles size={14} className="c-cyan" /> Peak Demo
                      </button>
                      <input
                        type="range"
                        className="slider"
                        min={0}
                        max={95}
                        value={currentTickIdx}
                        onChange={(e) => {
                          setPlaying(false);
                          setCurrentTickIdx(Number(e.target.value));
                        }}
                        aria-label="Simulation timeline scrubber"
                      />
                      <span className="tabular" style={{ fontSize: '0.86rem', fontWeight: 700, minWidth: 50 }}>
                        {currentTickState.timeLabel}
                      </span>
                    </div>
                  </div>

                  {/* Right Column: Inspector + Event Trail */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <div className="panel-title">
                            {inspectedWard
                              ? inspectedWard.wardMeta.name
                              : inspectedSub
                                ? `${inspectedSub.subMeta.id} · ${inspectedSub.subMeta.name}`
                                : 'Node Inspector'}
                          </div>
                          <div className="panel-subtitle">
                            {inspectedWard
                              ? `Equity Tier P${inspectedWard.wardMeta.equityPriority} · ${inspectedWard.wardMeta.vulnerableCount.toLocaleString()} vulnerable residents`
                              : inspectedSub
                                ? `Rated ${inspectedSub.subMeta.capacityMW} MW · Hot-ambient derated ${inspectedSub.tickSub.effectiveCapacityMW} MW`
                                : ''}
                          </div>
                        </div>
                        {inspectedSub && (
                          <button
                            className={`btn ${inspectedSub.tickSub.tripped ? 'btn-danger' : ''}`}
                            onClick={() => handleToggleSubstationFault(inspectedSub.subMeta.id)}
                          >
                            <ZapOff size={14} />
                            {parameters.manualTrippedSubstations.includes(inspectedSub.subMeta.id)
                              ? 'Restore Fault'
                              : 'Inject Fault'}
                          </button>
                        )}
                      </div>

                      {inspectedWard && (
                        <div className="inspector-grid tabular">
                          <div className="mini-stat">
                            <div className="mini-stat-label">Indoor Temp / WBGT</div>
                            <div className={`mini-stat-val ${inspectedWard.tickWard.wbgtC >= 29.2 ? 'c-crimson' : 'c-emerald'}`}>
                              {inspectedWard.tickWard.indoorTempC.toFixed(1)}°C / {inspectedWard.tickWard.wbgtC.toFixed(1)}°C
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">Heat-Risk Index</div>
                            <div className={`mini-stat-val ${inspectedWard.tickWard.heatRiskScore >= 55 ? 'c-crimson' : 'c-cyan'}`}>
                              {inspectedWard.tickWard.heatRiskScore} / 100
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">Served / Demand MW</div>
                            <div className="mini-stat-val">
                              {inspectedWard.tickWard.servedMW.toFixed(1)} / {inspectedWard.tickWard.demandMW.toFixed(1)} MW
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">AI Shift / Solar PV</div>
                            <div className="mini-stat-val c-cyan">
                              -{inspectedWard.tickWard.aiDeferredMW.toFixed(1)} / +{inspectedWard.tickWard.solarMW.toFixed(1)} MW
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">Community BESS (SoC)</div>
                            <div className="mini-stat-val c-emerald">
                              {inspectedWard.tickWard.bessPowerMW >= 0 ? '+' : ''}
                              {inspectedWard.tickWard.bessPowerMW.toFixed(1)} MW ({Math.round(inspectedWard.tickWard.bessSoc * 100)}%)
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">EV V2G Fleet (SoC)</div>
                            <div className="mini-stat-val c-violet">
                              {inspectedWard.tickWard.v2gPowerMW >= 0 ? '+' : ''}
                              {inspectedWard.tickWard.v2gPowerMW.toFixed(1)} MW ({Math.round(inspectedWard.tickWard.v2gSoc * 100)}%)
                            </div>
                          </div>
                        </div>
                      )}

                      {inspectedSub && (
                        <div className="inspector-grid tabular">
                          <div className="mini-stat">
                            <div className="mini-stat-label">Transformer Loading</div>
                            <div className={`mini-stat-val ${inspectedSub.tickSub.loadingRatio > 1 ? 'c-crimson' : 'c-cyan'}`}>
                              {(inspectedSub.tickSub.loadingRatio * 100).toFixed(1)}%
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">Hot-Spot Oil Temp</div>
                            <div className={`mini-stat-val ${inspectedSub.tickSub.transformerTempC >= 98 ? 'c-crimson' : 'c-amber'}`}>
                              {inspectedSub.tickSub.transformerTempC.toFixed(1)}°C
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">Served Load</div>
                            <div className="mini-stat-val">
                              {inspectedSub.tickSub.loadMW.toFixed(1)} MW
                            </div>
                          </div>
                          <div className="mini-stat">
                            <div className="mini-stat-label">Relay Status</div>
                            <div className={`mini-stat-val ${inspectedSub.tickSub.tripped ? 'c-crimson' : 'c-emerald'}`}>
                              {inspectedSub.tickSub.tripped ? 'TRIPPED' : 'ONLINE'}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="panel" style={{ flex: 1 }}>
                      <div className="panel-header">
                        <div>
                          <div className="panel-title">Autonomous Dispatch &amp; Relay Log</div>
                          <div className="panel-subtitle">
                            Interventions &amp; cascade protection events up to {currentTickState.timeLabel}
                          </div>
                        </div>
                      </div>
                      <div className="event-list">
                        {activeRun.events
                          .filter((e) => e.tick <= currentTickIdx)
                          .slice(-12)
                          .reverse()
                          .map((ev, idx) => (
                            <div key={`${ev.tick}-${ev.targetId}-${idx}`} className={`event-row sev-${ev.severity}`}>
                              <div className="event-meta">
                                <span className="tabular">{ev.timeLabel} · {ev.category.replace('_', ' ').toUpperCase()}</span>
                                <span>{ev.targetId}</span>
                              </div>
                              <div>{ev.message}</div>
                            </div>
                          ))}
                        {activeRun.events.filter((e) => e.tick <= currentTickIdx).length === 0 && (
                          <div className="panel-subtitle">
                            Grid running in morning solar surplus window ({currentTickState.timeLabel}). Click <strong>Peak Demo</strong> or scrub to 13:00–20:00 to observe active interventions.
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
              <CounterfactualLab
                result={result}
                onExportReport={handleExportReport}
                exporting={exporting}
              />
            )}

            {activeTab === 'policy' && (
              <PolicyControls
                parameters={parameters}
                substations={result.substations}
                onChange={setParameters}
              />
            )}

            {activeTab === 'impact' && <FutureImpactView result={result} />}
          </>
        ) : null}
      </main>
    </div>
  );
}

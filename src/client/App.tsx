import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { CRISIS_SCENARIOS } from '../engine/scenarios.js';
import { ActiveTab, AppHeader } from './components/AppHeader.tsx';
import { KpiStrip } from './components/KpiStrip.tsx';
import { LiveTwinView } from './components/LiveTwinView.tsx';
import { ScenarioStrip } from './components/ScenarioStrip.tsx';
import { useSimulation } from './hooks/useSimulation.ts';

const CounterfactualLab = lazy(() =>
  import('./components/CounterfactualLab.tsx').then((m) => ({ default: m.CounterfactualLab }))
);
const PolicyControls = lazy(() =>
  import('./components/PolicyControls.tsx').then((m) => ({ default: m.PolicyControls }))
);
const FutureImpactView = lazy(() =>
  import('./components/FutureImpactView.tsx').then((m) => ({ default: m.FutureImpactView }))
);

import { CounterfactualResult } from '../engine/types.js';

function deriveInspectorSlice(
  result: CounterfactualResult | null,
  mode: 'helios' | 'baseline',
  tickIdx: number,
  selectedId: string,
  selectedKind: 'ward' | 'substation'
) {
  if (!result) return null;
  const activeRun = mode === 'helios' ? result.helios : result.baseline;
  const currentTickState = activeRun.ticks[tickIdx] ?? activeRun.ticks[0];
  const visibleEvents = activeRun.events
    .filter((e) => e.tick <= tickIdx)
    .slice(-12)
    .reverse();
  const wardMeta =
    selectedKind === 'ward'
      ? (result.wards.find((w) => w.id === selectedId) ?? result.wards[0])
      : null;
  const subMeta =
    selectedKind === 'substation'
      ? (result.substations.find((s) => s.id === selectedId) ?? result.substations[0])
      : null;

  return {
    activeRun,
    currentTickState,
    visibleEvents,
    inspectedWard: wardMeta ? { wardMeta, tickWard: currentTickState.wards[wardMeta.id] } : null,
    inspectedSub: subMeta ? { subMeta, tickSub: currentTickState.substations[subMeta.id] } : null
  };
}

export default function App() {
  const sim = useSimulation();
  const [mode, setMode] = useState<'helios' | 'baseline'>('helios');
  const [activeTab, setActiveTab] = useState<ActiveTab>('twin');
  const [selectedId, setSelectedId] = useState<string>('elderly-east');
  const [selectedKind, setSelectedKind] = useState<'ward' | 'substation'>('ward');

  const activeScenario = useMemo(
    () => CRISIS_SCENARIOS.find((s) => s.id === sim.parameters.scenarioId) ?? CRISIS_SCENARIOS[0],
    [sim.parameters.scenarioId]
  );

  const slice = useMemo(
    () => deriveInspectorSlice(sim.result, mode, sim.currentTickIdx, selectedId, selectedKind),
    [sim.result, mode, sim.currentTickIdx, selectedId, selectedKind]
  );

  const handleSelectNode = useCallback((id: string, kind: 'ward' | 'substation') => {
    setSelectedId(id);
    setSelectedKind(kind);
  }, []);

  const handleScrub = useCallback(
    (tick: number) => {
      sim.setPlaying(false);
      sim.setCurrentTickIdx(tick);
    },
    [sim]
  );

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <AppHeader
        activeTab={activeTab}
        mode={mode}
        onSelectTab={setActiveTab}
        onSelectMode={setMode}
      />

      <ScenarioStrip
        scenarioId={sim.parameters.scenarioId}
        activeScenario={activeScenario}
        onSelectScenario={(id) => sim.setParameters((prev) => ({ ...prev, scenarioId: id }))}
      />

      {sim.error && (
        <div className="panel panel-error" role="alert">
          Error running physics engine: {sim.error}
        </div>
      )}

      {sim.result && slice && (
        <KpiStrip mode={mode} result={sim.result} activeRun={slice.activeRun} />
      )}

      <main id="main-content">
        {sim.loading && !sim.result && (
          <div className="panel" aria-live="polite">
            Initializing socio-thermal microgrid simulation...
          </div>
        )}
        {sim.result && slice && (
          <Suspense fallback={<div className="panel">Loading view...</div>}>
            {activeTab === 'twin' && (
              <LiveTwinView
                result={sim.result}
                activeRun={slice.activeRun}
                currentTickState={slice.currentTickState}
                currentTickIdx={sim.currentTickIdx}
                playing={sim.playing}
                mode={mode}
                selectedId={selectedId}
                selectedKind={selectedKind}
                inspectedWard={slice.inspectedWard}
                inspectedSub={slice.inspectedSub}
                parameters={sim.parameters}
                visibleEvents={slice.visibleEvents}
                onSelectNode={handleSelectNode}
                onToggleFault={sim.toggleSubstationFault}
                onTogglePlay={() => sim.setPlaying((p) => !p)}
                onPeakReplay={sim.startCrisisPeakReplay}
                onScrub={handleScrub}
              />
            )}

            {activeTab === 'counterfactual' && (
              <div id="panel-counterfactual" role="tabpanel" aria-labelledby="tab-counterfactual">
                <CounterfactualLab
                  result={sim.result}
                  onExportReport={sim.exportReport}
                  exporting={sim.exporting}
                />
              </div>
            )}

            {activeTab === 'policy' && (
              <div id="panel-policy" role="tabpanel" aria-labelledby="tab-policy">
                <PolicyControls
                  parameters={sim.parameters}
                  substations={sim.result.substations}
                  onChange={sim.setParameters}
                />
              </div>
            )}

            {activeTab === 'impact' && (
              <div id="panel-impact" role="tabpanel" aria-labelledby="tab-impact">
                <FutureImpactView result={sim.result} />
              </div>
            )}
          </Suspense>
        )}
      </main>

      <footer className="panel" style={{ padding: '12px 18px' }}>
        <div className="row-between panel-subtitle">
          <span>
            HeliosMesh · Autonomous Socio-Thermal Microgrid &amp; Heatwave Resilience Twin
          </span>
          <span>
            Stull WBGT + 1R1C Building Thermodynamics + IEEE Transformer Derating + FLISR Equity
            Dispatch
          </span>
        </div>
      </footer>
    </div>
  );
}

import { Pause, Play, Sparkles } from 'lucide-react';
import React, { memo } from 'react';
import {
  CounterfactualResult,
  DispatchEvent,
  SimulationParameters,
  SimulationRunResult,
  SimulationTick,
  Substation,
  SubstationTickState,
  UrbanWard,
  WardTickState
} from '../../engine/types.js';
import { CityTwinCanvas } from './CityTwinCanvas.tsx';
import { DispatchLogPanel } from './DispatchLogPanel.tsx';
import { NodeInspector } from './NodeInspector.tsx';
import { TelemetryCharts } from './TelemetryCharts.tsx';

interface LiveTwinViewProps {
  result: CounterfactualResult;
  activeRun: SimulationRunResult;
  currentTickState: SimulationTick;
  currentTickIdx: number;
  playing: boolean;
  mode: 'helios' | 'baseline';
  selectedId: string;
  selectedKind: 'ward' | 'substation';
  inspectedWard: { wardMeta: UrbanWard; tickWard: WardTickState } | null;
  inspectedSub: { subMeta: Substation; tickSub: SubstationTickState } | null;
  parameters: SimulationParameters;
  visibleEvents: DispatchEvent[];
  onSelectNode: (id: string, kind: 'ward' | 'substation') => void;
  onToggleFault: (id: string) => void;
  onTogglePlay: () => void;
  onPeakReplay: () => void;
  onScrub: (tick: number) => void;
}

export const LiveTwinView: React.FC<LiveTwinViewProps> = memo(
  ({
    result,
    activeRun,
    currentTickState,
    currentTickIdx,
    playing,
    mode,
    selectedId,
    selectedKind,
    inspectedWard,
    inspectedSub,
    parameters,
    visibleEvents,
    onSelectNode,
    onToggleFault,
    onTogglePlay,
    onPeakReplay,
    onScrub
  }) => (
    <div id="panel-twin" role="tabpanel" aria-labelledby="tab-twin" className="stack-lg">
      <div className="twin-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Interactive City Thermal &amp; Substation Topology</h2>
              <div className="panel-subtitle">
                Click any ward or substation to inspect live telemetry · Shift+Click a substation to
                inject or clear a fault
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
            onSelectNode={onSelectNode}
            onToggleSubstationFault={onToggleFault}
          />

          <div className="timeline-bar">
            <button className="btn btn-primary" onClick={onTogglePlay}>
              {playing ? (
                <Pause size={14} aria-hidden="true" />
              ) : (
                <Play size={14} aria-hidden="true" />
              )}
              {playing ? 'Pause' : 'Play 24h'}
            </button>
            <button
              className="btn"
              onClick={onPeakReplay}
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
              onChange={(e) => onScrub(Number(e.target.value))}
            />
            <span className="tabular timeline-clock">{currentTickState.timeLabel}</span>
          </div>
        </div>

        <div className="stack-lg">
          <NodeInspector
            wards={result.wards}
            substations={result.substations}
            selectedId={selectedId}
            selectedKind={selectedKind}
            inspectedWard={inspectedWard}
            inspectedSub={inspectedSub}
            manualTrippedSubstations={parameters.manualTrippedSubstations}
            onSelectNode={onSelectNode}
            onToggleSubstationFault={onToggleFault}
          />
          <DispatchLogPanel timeLabel={currentTickState.timeLabel} events={visibleEvents} />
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
  )
);
LiveTwinView.displayName = 'LiveTwinView';

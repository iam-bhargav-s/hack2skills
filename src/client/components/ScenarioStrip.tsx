import React, { memo } from 'react';
import { CRISIS_SCENARIOS } from '../../engine/scenarios.js';
import { CrisisScenario } from '../../engine/types.js';

const SHORT_SCENARIO_LABELS: Record<string, string> = {
  'heat-dome-ai-2030': '2030 Heat Dome + AI Spike',
  'monsoon-humidity-blackout': '2029 Humidity + N-2 Cascade',
  'ai-grid-oscillation-2031': '2031 AI Surge + Solar Cliff',
  'hospital-microgrid-island': '2030 Storm + Medical Islanding'
};

interface ScenarioStripProps {
  scenarioId: string;
  activeScenario: CrisisScenario;
  onSelectScenario: (id: string) => void;
}

export const ScenarioStrip: React.FC<ScenarioStripProps> = memo(
  ({ scenarioId, activeScenario, onSelectScenario }) => (
    <section className="scenario-strip" aria-label="2029-2031 Crisis Scenarios">
      <div className="scenario-strip-head">
        <div className="scenario-pills">
          {CRISIS_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              className={`scenario-pill ${scenarioId === sc.id ? 'active' : ''}`}
              aria-pressed={scenarioId === sc.id}
              onClick={() => onSelectScenario(sc.id)}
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
  )
);
ScenarioStrip.displayName = 'ScenarioStrip';

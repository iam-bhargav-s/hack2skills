import { RotateCcw, Sliders, ZapOff } from 'lucide-react';
import React from 'react';
import { DEFAULT_SIMULATION_PARAMETERS } from '../../engine/scenarios.js';
import { SimulationParameters, Substation } from '../../engine/types.js';

interface PolicyControlsProps {
  parameters: SimulationParameters;
  substations: Substation[];
  onChange: (next: SimulationParameters) => void;
}

export const PolicyControls: React.FC<PolicyControlsProps> = ({
  parameters,
  substations,
  onChange
}) => {
  const update = <K extends keyof SimulationParameters>(key: K, value: SimulationParameters[K]) => {
    onChange({ ...parameters, [key]: value });
  };

  const toggleSubFault = (subId: string) => {
    const exists = parameters.manualTrippedSubstations.includes(subId);
    const next = exists
      ? parameters.manualTrippedSubstations.filter((id) => id !== subId)
      : [...parameters.manualTrippedSubstations, subId];
    update('manualTrippedSubstations', next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <Sliders size={18} className="c-cyan" />
              Autonomous Co-Optimization Policy &amp; Climate Stress Tuning
            </div>
            <div className="panel-subtitle">
              Adjust 2026–2031 climate severity, AI workload elasticity, EV V2G reserves, and human-equity weights
            </div>
          </div>
          <button
            className="btn"
            onClick={() =>
              onChange({
                ...DEFAULT_SIMULATION_PARAMETERS,
                scenarioId: parameters.scenarioId
              })
            }
          >
            <RotateCcw size={14} /> Reset Defaults
          </button>
        </div>

        <div className="controls-grid">
          <div className="control-row">
            <div className="control-head">
              <span>Ambient Heat Anomaly Offset</span>
              <span className="c-amber tabular">
                {parameters.ambientTempOffsetC >= 0 ? '+' : ''}
                {parameters.ambientTempOffsetC.toFixed(1)}°C
              </span>
            </div>
            <input
              type="range"
              className="slider"
              min={-4}
              max={6}
              step={0.5}
              value={parameters.ambientTempOffsetC}
              onChange={(e) => update('ambientTempOffsetC', Number(e.target.value))}
            />
            <span className="panel-subtitle">Simulates climate-tail heat domes beyond baseline forecast.</span>
          </div>

          <div className="control-row">
            <div className="control-head">
              <span>Relative Humidity Offset</span>
              <span className="c-amber tabular">
                {parameters.humidityOffsetPct >= 0 ? '+' : ''}
                {parameters.humidityOffsetPct}%
              </span>
            </div>
            <input
              type="range"
              className="slider"
              min={-20}
              max={20}
              step={1}
              value={parameters.humidityOffsetPct}
              onChange={(e) => update('humidityOffsetPct', Number(e.target.value))}
            />
            <span className="panel-subtitle">Directly elevates wet-bulb temperature and indoor WBGT danger.</span>
          </div>

          <div className="control-row">
            <div className="control-head">
              <span>AI Batch Compute Deferral SLA Cap</span>
              <span className="c-cyan tabular">{parameters.aiDeferralCapPct}%</span>
            </div>
            <input
              type="range"
              className="slider"
              min={0}
              max={95}
              step={5}
              value={parameters.aiDeferralCapPct}
              onChange={(e) => update('aiDeferralCapPct', Number(e.target.value))}
            />
            <span className="panel-subtitle">Max non-urgent AI training/eval load shifted to morning solar &amp; night.</span>
          </div>

          <div className="control-row">
            <div className="control-head">
              <span>EV V2G Bidirectional Fleet Participation</span>
              <span className="c-cyan tabular">{parameters.v2gParticipationPct}%</span>
            </div>
            <input
              type="range"
              className="slider"
              min={0}
              max={100}
              step={5}
              value={parameters.v2gParticipationPct}
              onChange={(e) => update('v2gParticipationPct', Number(e.target.value))}
            />
            <span className="panel-subtitle">Share of municipal &amp; commuter EVs authorized for emergency grid injection.</span>
          </div>

          <div className="control-row">
            <div className="control-head">
              <span>EV Driver Minimum SoC Floor</span>
              <span className="c-emerald tabular">{parameters.v2gMinSocPct}%</span>
            </div>
            <input
              type="range"
              className="slider"
              min={15}
              max={50}
              step={5}
              value={parameters.v2gMinSocPct}
              onChange={(e) => update('v2gMinSocPct', Number(e.target.value))}
            />
            <span className="panel-subtitle">Hard mobility guarantee so EV owners never get stranded during evacuations.</span>
          </div>

          <div className="control-row">
            <div className="control-head">
              <span>Equity Protection Priority Weight</span>
              <span className="c-emerald tabular">{(parameters.equityProtectionWeight * 100).toFixed(0)}%</span>
            </div>
            <input
              type="range"
              className="slider"
              min={0}
              max={1}
              step={0.05}
              value={parameters.equityProtectionWeight}
              onChange={(e) => update('equityProtectionWeight', Number(e.target.value))}
            />
            <span className="panel-subtitle">Shields hospitals &amp; senior wards before commercial/compute loads.</span>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <ZapOff size={18} className="c-crimson" />
              Chaos Engineering: Manual Substation Outage Injection
            </div>
            <div className="panel-subtitle">
              Force any substation offline across the full 24h cycle to stress-test FLISR tie-line rerouting &amp; hospital islanding
            </div>
          </div>
        </div>
        <div className="fault-pills">
          {substations.map((sub) => {
            const tripped = parameters.manualTrippedSubstations.includes(sub.id);
            return (
              <button
                key={sub.id}
                className={`fault-pill ${tripped ? 'tripped' : ''}`}
                onClick={() => toggleSubFault(sub.id)}
              >
                <ZapOff size={14} />
                {sub.id} ({sub.name}) — {tripped ? 'FORCED OFFLINE' : 'ONLINE'}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

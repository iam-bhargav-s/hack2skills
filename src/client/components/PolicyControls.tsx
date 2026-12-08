import { Bot, CheckCircle2, RotateCcw, Sliders, Sparkles, TrendingUp, ZapOff } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { PolicyAdvisorResponse, SensitivitySweepResult } from '../../engine/copilot.js';
import { DEFAULT_SIMULATION_PARAMETERS } from '../../engine/scenarios.js';
import { SimulationParameters, Substation } from '../../engine/types.js';

interface PolicyControlsProps {
  parameters: SimulationParameters;
  substations: Substation[];
  onChange: (next: SimulationParameters) => void;
}

const PRESET_QUERIES = [
  'Optimize policy for maximum life-safety resilience',
  'What if humidity rises +12% and SUB-SOUTH fails?',
  'Extreme 47C heat dome stress test'
];

export const PolicyControls: React.FC<PolicyControlsProps> = ({
  parameters,
  substations,
  onChange
}) => {
  const [query, setQuery] = useState(PRESET_QUERIES[0]);
  const [advice, setAdvice] = useState<PolicyAdvisorResponse | null>(null);
  const [advising, setAdvising] = useState(false);
  const [sweep, setSweep] = useState<SensitivitySweepResult | null>(null);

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

  const runAdvisor = async (promptText: string) => {
    setAdvising(true);
    try {
      const res = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: promptText, parameters })
      });
      if (res.ok) {
        const data = (await res.json()) as PolicyAdvisorResponse;
        setAdvice(data);
      }
    } finally {
      setAdvising(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadSweep = async () => {
      try {
        const res = await fetch('/api/sweep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parameters)
        });
        if (res.ok && active) {
          const data = (await res.json()) as SensitivitySweepResult;
          setSweep(data);
        }
      } catch {
        // Ignore transient network cancels during rapid slider drags
      }
    };
    const t = setTimeout(() => {
      void loadSweep();
    }, 140);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [parameters]);

  useEffect(() => {
    void runAdvisor(PRESET_QUERIES[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parameters.scenarioId]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Autonomous Policy Advisor Copilot */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <Bot size={18} className="c-cyan" />
              Autonomous Grid Policy Copilot &amp; Root-Cause Diagnostic Engine
            </div>
            <div className="panel-subtitle">
              Runs multi-policy Pareto optimization over the live physics engine to diagnose thermal bottlenecks and recommend optimal controls
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {PRESET_QUERIES.map((q) => (
            <button
              key={q}
              className="fault-pill"
              onClick={() => {
                setQuery(q);
                void runAdvisor(q);
              }}
            >
              <Sparkles size={13} className="c-cyan" /> {q}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask a what-if question (e.g. What if humidity rises and SUB-NORTH fails?)"
            style={{
              flex: 1,
              minWidth: '240px',
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-bright)',
              background: 'var(--bg-root)',
              color: 'var(--text-primary)',
              fontSize: '0.84rem'
            }}
          />
          <button
            className="btn btn-primary"
            onClick={() => void runAdvisor(query)}
            disabled={advising}
          >
            {advising ? 'Optimizing...' : 'Run Diagnostic & Optimize'}
          </button>
        </div>

        {advice && (
          <div
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid rgba(0, 229, 255, 0.35)',
              borderRadius: '10px',
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <div style={{ fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--text-primary)' }}>
              {advice.diagnosis}
            </div>
            <div className="impact-grid">
              {advice.rootCauses.map((rc) => (
                <div key={rc.target} className="mini-stat" style={{ background: 'var(--bg-panel)' }}>
                  <div className="mini-stat-label">{rc.target}</div>
                  <div className="mini-stat-val c-cyan" style={{ fontSize: '0.88rem' }}>{rc.peakMetric}</div>
                  <div className="panel-subtitle" style={{ marginTop: 4 }}>{rc.detail}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <span className="panel-subtitle tabular">
                Projected Resilience Index: <strong className="c-emerald">{advice.projectedResilienceIndex}/100</strong> · Blackout Prevented: <strong className="c-cyan">{advice.projectedBlackoutMinutesPrevented} min</strong>
              </span>
              <button
                className="btn btn-primary"
                onClick={() => onChange({ ...parameters, ...advice.recommendedParameters })}
              >
                <CheckCircle2 size={14} /> Apply Recommended Policy
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Parameter Sliders */}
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

      {/* Pareto Sensitivity Sweep */}
      {sweep && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-title">
                <TrendingUp size={18} className="c-emerald" />
                Live Flexibility Sensitivity Sweep (V2G &amp; AI Deferral Marginal Impact)
              </div>
              <div className="panel-subtitle">
                Quantifies Resilience Index &amp; Critical Outage Minutes Prevented across 0%–100% fleet participation
              </div>
            </div>
          </div>

          <div className="charts-grid">
            <div className="mini-stat" style={{ padding: '12px' }}>
              <div className="mini-stat-label" style={{ marginBottom: 8 }}>EV V2G Participation Sweep (0% → 100%)</div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>V2G %</th>
                    <th>Resilience</th>
                    <th>Outage Saved</th>
                    <th>Peak Stress</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {sweep.v2gCurve.map((pt) => (
                    <tr key={pt.pct}>
                      <td style={{ fontWeight: 700 }}>{pt.pct}%</td>
                      <td className="c-cyan" style={{ fontWeight: 700 }}>{pt.resilienceIndex}</td>
                      <td className="c-emerald">{pt.blackoutMinutesPrevented} min</td>
                      <td>{pt.peakTransformerStressPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mini-stat" style={{ padding: '12px' }}>
              <div className="mini-stat-label" style={{ marginBottom: 8 }}>AI Batch Deferral Elasticity Sweep (0% → 95%)</div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>AI Deferral %</th>
                    <th>Resilience</th>
                    <th>Outage Saved</th>
                    <th>CO₂ Avoided</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {sweep.aiDeferralCurve.map((pt) => (
                    <tr key={pt.pct}>
                      <td style={{ fontWeight: 700 }}>{pt.pct}%</td>
                      <td className="c-cyan" style={{ fontWeight: 700 }}>{pt.resilienceIndex}</td>
                      <td className="c-emerald">{pt.blackoutMinutesPrevented} min</td>
                      <td className="c-violet">{pt.co2AvoidedKg.toLocaleString()} kg</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Manual Fault Injection */}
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

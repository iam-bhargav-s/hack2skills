import {
  Bot,
  CheckCircle2,
  RotateCcw,
  Sliders,
  Sparkles,
  TrendingUp,
  ZapOff
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { PolicyAdvisorResponse, SensitivitySweepResult } from '../../engine/copilot.js';
import { DEFAULT_SIMULATION_PARAMETERS } from '../../engine/scenarios.js';
import { SimulationParameters, Substation } from '../../engine/types.js';
import { runAdvisorApi, runSweepApi } from '../apiClient.ts';

interface PolicyControlsProps {
  parameters: SimulationParameters;
  substations: Substation[];
  onChange: (next: SimulationParameters) => void;
}

type NumericSliderKey = Exclude<
  keyof SimulationParameters,
  'scenarioId' | 'manualTrippedSubstations'
>;

interface SliderSpec {
  key: NumericSliderKey;
  label: string;
  min: number;
  max: number;
  step: number;
  accentClass: string;
  formatValue: (val: number) => string;
  help: string;
}

const SLIDER_SPECS: readonly SliderSpec[] = [
  {
    key: 'ambientTempOffsetC',
    label: 'Ambient Heat Anomaly Offset',
    min: -4,
    max: 6,
    step: 0.5,
    accentClass: 'c-amber',
    formatValue: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}°C`,
    help: 'Simulates climate-tail heat domes beyond baseline forecast.'
  },
  {
    key: 'humidityOffsetPct',
    label: 'Relative Humidity Offset',
    min: -20,
    max: 20,
    step: 1,
    accentClass: 'c-amber',
    formatValue: (v) => `${v >= 0 ? '+' : ''}${v}%`,
    help: 'Directly elevates wet-bulb temperature and indoor WBGT danger.'
  },
  {
    key: 'aiDeferralCapPct',
    label: 'AI Batch Compute Deferral SLA Cap',
    min: 0,
    max: 95,
    step: 5,
    accentClass: 'c-cyan',
    formatValue: (v) => `${v}%`,
    help: 'Max non-urgent AI training/eval load shifted to morning solar & night.'
  },
  {
    key: 'v2gParticipationPct',
    label: 'EV V2G Bidirectional Fleet Participation',
    min: 0,
    max: 100,
    step: 5,
    accentClass: 'c-cyan',
    formatValue: (v) => `${v}%`,
    help: 'Share of municipal & commuter EVs authorized for emergency grid injection.'
  },
  {
    key: 'v2gMinSocPct',
    label: 'EV Driver Minimum SoC Floor',
    min: 15,
    max: 50,
    step: 5,
    accentClass: 'c-emerald',
    formatValue: (v) => `${v}%`,
    help: 'Hard mobility guarantee so EV owners never get stranded during evacuations.'
  },
  {
    key: 'equityProtectionWeight',
    label: 'Equity Protection Priority Weight',
    min: 0,
    max: 1,
    step: 0.05,
    accentClass: 'c-emerald',
    formatValue: (v) => `${(v * 100).toFixed(0)}%`,
    help: 'Shields hospitals & senior wards before commercial/compute loads.'
  }
];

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
      const data = await runAdvisorApi(promptText, parameters);
      setAdvice(data);
    } finally {
      setAdvising(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(async () => {
      try {
        const data = await runSweepApi(parameters, controller.signal);
        setSweep(data);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          // Preserve previous sweep table on transient error
        }
      }
    }, 150);

    return () => {
      controller.abort();
      clearTimeout(t);
    };
  }, [parameters]);

  useEffect(() => {
    void runAdvisor(PRESET_QUERIES[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parameters.scenarioId]);

  return (
    <div className="stack-md">
      {/* Autonomous Policy Advisor Copilot */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <Bot size={18} className="c-cyan" aria-hidden="true" />
              Autonomous Grid Policy Copilot &amp; Root-Cause Diagnostic Engine
            </div>
            <div className="panel-subtitle">
              Runs multi-policy Pareto optimization over the live physics engine to diagnose thermal bottlenecks and recommend optimal controls
            </div>
          </div>
        </div>

        <div className="row-wrap">
          {PRESET_QUERIES.map((q) => (
            <button
              key={q}
              className="fault-pill"
              onClick={() => {
                setQuery(q);
                void runAdvisor(q);
              }}
            >
              <Sparkles size={13} className="c-cyan" aria-hidden="true" /> {q}
            </button>
          ))}
        </div>

        <div className="row-wrap">
          <label htmlFor="copilot-query-input" className="sr-only">
            Ask a grid what-if question
          </label>
          <input
            id="copilot-query-input"
            type="text"
            className="query-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask a what-if question (e.g. What if humidity rises and SUB-NORTH fails?)"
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
          <div className="copilot-box" aria-live="polite">
            <div className="copilot-diagnosis">{advice.diagnosis}</div>
            <div className="impact-grid">
              {advice.rootCauses.map((rc) => (
                <div key={rc.target} className="mini-stat" style={{ background: 'var(--bg-panel)' }}>
                  <div className="mini-stat-label">{rc.target}</div>
                  <div className="mini-stat-val c-cyan" style={{ fontSize: '0.88rem' }}>
                    {rc.peakMetric}
                  </div>
                  <div className="panel-subtitle" style={{ marginTop: 4 }}>
                    {rc.detail}
                  </div>
                </div>
              ))}
            </div>
            <div className="row-between">
              <span className="panel-subtitle tabular">
                Projected Resilience Index:{' '}
                <strong className="c-emerald">{advice.projectedResilienceIndex}/100</strong> ·
                Blackout Prevented:{' '}
                <strong className="c-cyan">{advice.projectedBlackoutMinutesPrevented} min</strong>
              </span>
              <button
                className="btn btn-primary"
                onClick={() => onChange({ ...parameters, ...advice.recommendedParameters })}
              >
                <CheckCircle2 size={14} aria-hidden="true" /> Apply Recommended Policy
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
              <Sliders size={18} className="c-cyan" aria-hidden="true" />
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
            <RotateCcw size={14} aria-hidden="true" /> Reset Defaults
          </button>
        </div>

        <div className="controls-grid">
          {SLIDER_SPECS.map((spec) => {
            const inputId = `policy-slider-${spec.key}`;
            const val = parameters[spec.key];
            return (
              <div key={spec.key} className="control-row">
                <div className="control-head">
                  <label htmlFor={inputId}>{spec.label}</label>
                  <span className={`${spec.accentClass} tabular`}>{spec.formatValue(val)}</span>
                </div>
                <input
                  id={inputId}
                  type="range"
                  className="slider"
                  min={spec.min}
                  max={spec.max}
                  step={spec.step}
                  value={val}
                  onChange={(e) => update(spec.key, Number(e.target.value))}
                />
                <span className="panel-subtitle">{spec.help}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pareto Sensitivity Sweep */}
      {sweep && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-title">
                <TrendingUp size={18} className="c-emerald" aria-hidden="true" />
                Live Flexibility Sensitivity Sweep (V2G &amp; AI Deferral Marginal Impact)
              </div>
              <div className="panel-subtitle">
                Quantifies Resilience Index &amp; Critical Outage Minutes Prevented across 0%–100% fleet participation
              </div>
            </div>
          </div>

          <div className="charts-grid">
            <div className="mini-stat" style={{ padding: '12px' }}>
              <div className="mini-stat-label" style={{ marginBottom: 8 }}>
                EV V2G Participation Sweep (0% → 100%)
              </div>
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
                      <td className="c-cyan" style={{ fontWeight: 700 }}>
                        {pt.resilienceIndex}
                      </td>
                      <td className="c-emerald">{pt.blackoutMinutesPrevented} min</td>
                      <td>{pt.peakTransformerStressPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mini-stat" style={{ padding: '12px' }}>
              <div className="mini-stat-label" style={{ marginBottom: 8 }}>
                AI Batch Deferral Elasticity Sweep (0% → 95%)
              </div>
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
                      <td className="c-cyan" style={{ fontWeight: 700 }}>
                        {pt.resilienceIndex}
                      </td>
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
              <ZapOff size={18} className="c-crimson" aria-hidden="true" />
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
                aria-pressed={tripped}
                onClick={() => toggleSubFault(sub.id)}
              >
                <ZapOff size={14} aria-hidden="true" />
                {sub.id} ({sub.name}) — {tripped ? 'FORCED OFFLINE' : 'ONLINE'}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

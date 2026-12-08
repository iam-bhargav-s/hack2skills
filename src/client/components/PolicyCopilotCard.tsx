import { Bot, CheckCircle2, Sparkles } from 'lucide-react';
import React, { memo, useEffect, useState } from 'react';
import type { PolicyAdvisorResponse } from '../../engine/copilot.js';
import { SimulationParameters } from '../../engine/types.js';
import { runAdvisorApi } from '../apiClient.ts';

interface PolicyCopilotCardProps {
  parameters: SimulationParameters;
  onApplyPolicy: (patch: Partial<SimulationParameters>) => void;
}

const PRESET_QUERIES = [
  'Optimize policy for maximum life-safety resilience',
  'What if humidity rises +12% and SUB-SOUTH fails?',
  'Extreme 47C heat dome stress test'
];

export const PolicyCopilotCard: React.FC<PolicyCopilotCardProps> = memo(
  ({ parameters, onApplyPolicy }) => {
    const [query, setQuery] = useState(PRESET_QUERIES[0]);
    const [advice, setAdvice] = useState<PolicyAdvisorResponse | null>(null);
    const [advising, setAdvising] = useState(false);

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
      void runAdvisor(PRESET_QUERIES[0]);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [parameters.scenarioId]);

    return (
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Bot size={18} className="c-cyan" aria-hidden="true" />
              Autonomous Grid Policy Copilot &amp; Root-Cause Diagnostic Engine
            </h2>
            <div className="panel-subtitle">
              Runs multi-policy Pareto optimization over the live physics engine to diagnose thermal
              bottlenecks and recommend optimal controls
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
                <div
                  key={rc.target}
                  className="mini-stat"
                  style={{ background: 'var(--bg-panel)' }}
                >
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
                onClick={() => onApplyPolicy(advice.recommendedParameters)}
              >
                <CheckCircle2 size={14} aria-hidden="true" /> Apply Recommended Policy
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);
PolicyCopilotCard.displayName = 'PolicyCopilotCard';

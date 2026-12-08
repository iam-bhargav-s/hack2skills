import { Flame, HeartPulse, Shield, ZapOff } from 'lucide-react';
import React, { memo } from 'react';
import { CounterfactualResult, SimulationRunResult } from '../../engine/types.js';

interface KpiStripProps {
  mode: 'helios' | 'baseline';
  result: CounterfactualResult;
  activeRun: SimulationRunResult;
}

export const KpiStrip: React.FC<KpiStripProps> = memo(({ mode, result, activeRun }) => {
  const isHelios = mode === 'helios';
  const outageFree = activeRun.summary.blackoutWardMinutes === 0;
  const wbgtDanger = activeRun.summary.peakWbgtC >= 29.2;

  return (
    <section className="kpi-strip" aria-label="Key Resilience Metrics" aria-live="polite">
      <div className="kpi-card" data-testid="kpi-resilience">
        <div className="kpi-label">
          <span>{isHelios ? 'Urban Resilience Index' : 'Passive Grid Equity Score'}</span>
          <Shield size={15} className={isHelios ? 'c-cyan' : 'c-crimson'} aria-hidden="true" />
        </div>
        <div className={`kpi-value tabular ${isHelios ? 'c-cyan' : 'c-crimson'}`}>
          {isHelios ? result.impactDelta.resilienceIndex : activeRun.summary.equityScore}
          <span className="kpi-unit"> / 100</span>
        </div>
        <div className="kpi-delta c-emerald">
          +{result.impactDelta.equityScoreGain} pts equity shielding vs. legacy grid
        </div>
      </div>

      <div className="kpi-card" data-testid="kpi-residents">
        <div className="kpi-label">
          <span>
            {isHelios ? 'Vulnerable Residents Protected' : 'Vulnerable Person-Hrs at Risk'}
          </span>
          <HeartPulse
            size={15}
            className={isHelios ? 'c-emerald' : 'c-crimson'}
            aria-hidden="true"
          />
        </div>
        <div className={`kpi-value tabular ${isHelios ? 'c-emerald' : 'c-crimson'}`}>
          {isHelios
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
          <span>Critical Outage Minutes ({isHelios ? 'Helios' : 'Passive'})</span>
          <ZapOff size={15} className={outageFree ? 'c-emerald' : 'c-crimson'} aria-hidden="true" />
        </div>
        <div className={`kpi-value tabular ${outageFree ? 'c-emerald' : 'c-crimson'}`}>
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
          <Flame size={15} className={wbgtDanger ? 'c-crimson' : 'c-amber'} aria-hidden="true" />
        </div>
        <div className={`kpi-value tabular ${wbgtDanger ? 'c-crimson' : 'c-emerald'}`}>
          {activeRun.summary.peakWbgtC}°C{' '}
          <span className="kpi-unit">· {activeRun.summary.peakTransformerStressPct}%</span>
        </div>
        <div className="kpi-delta c-emerald">
          -{result.impactDelta.peakTransformerStressReductionPct}% transformer stress ·{' '}
          {result.impactDelta.co2AvoidedKg.toLocaleString()} kg CO₂ saved
        </div>
      </div>
    </section>
  );
});
KpiStrip.displayName = 'KpiStrip';

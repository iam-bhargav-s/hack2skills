import { Download, ShieldCheck, TrendingUp } from 'lucide-react';
import React, { useState } from 'react';
import { CounterfactualResult } from '../../engine/types.js';

interface CounterfactualLabProps {
  result: CounterfactualResult;
  onExportReport: () => Promise<void>;
  exporting: boolean;
}

export const CounterfactualLab: React.FC<CounterfactualLabProps> = ({
  result,
  onExportReport,
  exporting
}) => {
  const { baseline, helios, impactDelta, wards } = result;
  const [sortBy, setSortBy] = useState<'priority' | 'risk'>('priority');

  const wardRows = wards
    .map((w) => {
      const baseMaxTemp = Math.max(...baseline.ticks.map((t) => t.wards[w.id].indoorTempC));
      const heliosMaxTemp = Math.max(...helios.ticks.map((t) => t.wards[w.id].indoorTempC));
      const baseMaxWbgt = Math.max(...baseline.ticks.map((t) => t.wards[w.id].wbgtC));
      const heliosMaxWbgt = Math.max(...helios.ticks.map((t) => t.wards[w.id].wbgtC));
      const baseBlackoutMin =
        baseline.ticks.filter((t) => t.wards[w.id].blackoutActive).length * 15;
      const heliosBlackoutMin =
        helios.ticks.filter((t) => t.wards[w.id].blackoutActive).length * 15;

      return {
        ward: w,
        baseMaxTemp,
        heliosMaxTemp,
        baseMaxWbgt,
        heliosMaxWbgt,
        baseBlackoutMin,
        heliosBlackoutMin
      };
    })
    .sort((a, b) =>
      sortBy === 'priority'
        ? b.ward.equityPriority - a.ward.equityPriority
        : b.baseMaxWbgt - a.baseMaxWbgt
    );

  const metrics = [
    {
      label: 'Residential & Critical Blackout Minutes',
      base: `${baseline.summary.blackoutWardMinutes} min`,
      helios: `${helios.summary.blackoutWardMinutes} min`,
      delta: `-${impactDelta.blackoutMinutesPrevented} min prevented`
    },
    {
      label: 'Vulnerable Person-Hours at Heat Risk',
      base: `${baseline.summary.vulnerablePersonHoursAtRisk.toLocaleString()} hrs`,
      helios: `${helios.summary.vulnerablePersonHoursAtRisk.toLocaleString()} hrs`,
      delta: `-${impactDelta.vulnerablePersonHoursSaved.toLocaleString()} hrs saved`
    },
    {
      label: 'Peak Indoor Temperature / WBGT',
      base: `${baseline.summary.peakIndoorTempC}°C / ${baseline.summary.peakWbgtC}°C`,
      helios: `${helios.summary.peakIndoorTempC}°C / ${helios.summary.peakWbgtC}°C`,
      delta: `${(helios.summary.peakWbgtC - baseline.summary.peakWbgtC).toFixed(2)}°C WBGT`
    },
    {
      label: 'Peak Transformer Thermal Stress',
      base: `${baseline.summary.peakTransformerStressPct}%`,
      helios: `${helios.summary.peakTransformerStressPct}%`,
      delta: `-${impactDelta.peakTransformerStressReductionPct}% peak load`
    },
    {
      label: 'Substation Cascade Trips',
      base: `${baseline.summary.substationTripsCount}`,
      helios: `${helios.summary.substationTripsCount}`,
      delta: `${impactDelta.substationTripsPrevented} prevented`
    },
    {
      label: 'Equity-Weighted Service Score',
      base: `${baseline.summary.equityScore}%`,
      helios: `${helios.summary.equityScore}%`,
      delta: `+${impactDelta.equityScoreGain} pts`
    },
    {
      label: 'Diesel Peaker CO₂ Emissions',
      base: `${baseline.summary.co2EmissionsKg.toLocaleString()} kg`,
      helios: `${helios.summary.co2EmissionsKg.toLocaleString()} kg`,
      delta: `-${impactDelta.co2AvoidedKg.toLocaleString()} kg avoided`
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <TrendingUp size={18} className="c-cyan" />
              Paired Counterfactual Impact Proof: Passive Legacy Grid vs. HeliosMesh
            </div>
            <div className="panel-subtitle">
              Deterministic 24-hour paired simulation on identical ambient weather, AI spike, and fault conditions
            </div>
          </div>
          <button className="btn btn-primary" onClick={onExportReport} disabled={exporting}>
            <Download size={15} />
            {exporting ? 'Generating Brief...' : 'Download Markdown Resilience Brief'}
          </button>
        </div>

        <table className="data-table">
          <thead>
            <tr>
              <th>Resilience Dimension</th>
              <th>Passive Legacy Grid</th>
              <th>HeliosMesh Autonomous</th>
              <th>Verified Net Impact</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {metrics.map((m) => (
              <tr key={m.label}>
                <td style={{ fontWeight: 600 }}>{m.label}</td>
                <td className="c-crimson">{m.base}</td>
                <td className="c-cyan" style={{ fontWeight: 700 }}>{m.helios}</td>
                <td className="c-emerald" style={{ fontWeight: 700 }}>{m.delta}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <ShieldCheck size={18} className="c-emerald" />
              Ward-by-Ward Equity &amp; Thermal Survival Breakdown
            </div>
            <div className="panel-subtitle">
              Demonstrates how Priority 5 (Hospitals &amp; Senior Housing) stay shielded while Priority 1–2 AI batch loads absorb grid stress
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              className={`btn ${sortBy === 'priority' ? 'btn-primary' : ''}`}
              onClick={() => setSortBy('priority')}
            >
              Sort by Equity Priority
            </button>
            <button
              className={`btn ${sortBy === 'risk' ? 'btn-primary' : ''}`}
              onClick={() => setSortBy('risk')}
            >
              Sort by Baseline WBGT
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Urban Ward</th>
                <th>Equity Tier</th>
                <th>Vulnerable Pop.</th>
                <th>Baseline Peak Temp / WBGT</th>
                <th>Helios Peak Temp / WBGT</th>
                <th>Baseline Outage</th>
                <th>Helios Outage</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {wardRows.map((row) => (
                <tr key={row.ward.id}>
                  <td style={{ fontWeight: 600 }}>{row.ward.name}</td>
                  <td>
                    <span
                      className="badge-pill"
                      style={{
                        color: row.ward.equityPriority >= 4 ? '#10b981' : '#98abc7',
                        borderColor: row.ward.equityPriority >= 4 ? 'rgba(16,185,129,0.4)' : 'var(--border)',
                        background: row.ward.equityPriority >= 4 ? 'var(--emerald-dim)' : 'var(--bg-elevated)'
                      }}
                    >
                      P{row.ward.equityPriority}
                    </span>
                  </td>
                  <td>{row.ward.vulnerableCount.toLocaleString()}</td>
                  <td className={row.baseMaxWbgt >= 29.2 ? 'c-crimson' : ''}>
                    {row.baseMaxTemp.toFixed(1)}°C / {row.baseMaxWbgt.toFixed(1)}°C
                  </td>
                  <td className="c-cyan" style={{ fontWeight: 600 }}>
                    {row.heliosMaxTemp.toFixed(1)}°C / {row.heliosMaxWbgt.toFixed(1)}°C
                  </td>
                  <td className={row.baseBlackoutMin > 0 ? 'c-crimson' : ''}>
                    {row.baseBlackoutMin} min
                  </td>
                  <td className={row.heliosBlackoutMin === 0 ? 'c-emerald' : 'c-amber'} style={{ fontWeight: 600 }}>
                    {row.heliosBlackoutMin} min
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

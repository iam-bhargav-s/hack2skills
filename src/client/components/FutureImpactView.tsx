import { Cpu, Globe2, HeartPulse, ShieldAlert, Sparkles } from 'lucide-react';
import React, { memo, useState } from 'react';
import { CounterfactualResult } from '../../engine/types.js';

interface FutureImpactViewProps {
  result: CounterfactualResult;
}

export const FutureImpactView: React.FC<FutureImpactViewProps> = memo(({ result }) => {
  const [cityCount, setCityCount] = useState(40);
  const [heatwaveDaysPerYear, setHeatwaveDaysPerYear] = useState(18);

  const { impactDelta } = result;
  const projectedPersonHoursSaved =
    impactDelta.vulnerablePersonHoursSaved * cityCount * heatwaveDaysPerYear;
  const projectedResidentsProtected = Math.round(
    impactDelta.residentsProtectedEstimate * cityCount * (heatwaveDaysPerYear / 6)
  );
  const projectedCo2TonnesSaved = Math.round(
    (impactDelta.co2AvoidedKg * cityCount * heatwaveDaysPerYear) / 1000
  );
  const projectedBlackoutHoursPrevented = Math.round(
    (impactDelta.blackoutMinutesPrevented * cityCount * heatwaveDaysPerYear) / 60
  );

  return (
    <div className="stack-md">
      <div className="impact-grid">
        <div className="prose-card">
          <h2>
            <Sparkles
              size={15}
              aria-hidden="true"
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            1. Think Ahead (2026–2031 Horizon)
          </h2>
          <p>
            Two exponential curves collide by 2030:{' '}
            <strong>hyperscale AI inference/training power surges</strong> and{' '}
            <strong>extreme wet-bulb heat domes</strong>. When ambient temperatures cross 43°C,
            substation transformers thermally derate precisely when residential AC and data-center
            chillers hit peak demand.
          </p>
        </div>

        <div className="prose-card">
          <h2>
            <ShieldAlert
              size={15}
              aria-hidden="true"
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            2. Who Suffers &amp; Why Existing Tools Fail
          </h2>
          <p>
            Utility SCADA monitors kilowatts without seeing indoor human lethality; municipal heat
            alerts monitor weather without controlling substation stress. Consequently, rolling
            blackouts hit elderly high-density housing equally with luxury offices, turning grid
            faults into fatal indoor heatstroke events.
          </p>
        </div>

        <div className="prose-card">
          <h2>
            <Cpu
              size={15}
              aria-hidden="true"
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            3. The HeliosMesh Innovation
          </h2>
          <ul>
            <li>
              <strong>Coupled Socio-Thermal Physics:</strong> IEEE-inspired transformer thermal
              derating + Stull WBGT + 1R1C building thermodynamics.
            </li>
            <li>
              <strong>4-Layer Autonomous Dispatch:</strong> AI batch workload deferral, solar+BESS
              peak shaving, V2G fleet injection, and FLISR tie-line rerouting.
            </li>
            <li>
              <strong>Equity-First Life Safety:</strong> Shields hospitals &amp; senior housing
              first while dispatching mobile cooling shelters above 29.2°C WBGT.
            </li>
          </ul>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <Globe2 size={18} className="c-cyan" />
              5-Year Global Scale Impact Simulator (2026–2031 Deployment Projection)
            </div>
            <div className="panel-subtitle">
              Extrapolates verified per-city counterfactual gains from the active scenario (
              {result.scenario.name})
            </div>
          </div>
        </div>

        <div className="controls-grid">
          <div className="control-row">
            <div className="control-head">
              <label htmlFor="impact-cities">Deploying Municipalities / Metro Grids</label>
              <span className="c-cyan tabular">{cityCount} cities</span>
            </div>
            <input
              id="impact-cities"
              type="range"
              className="slider"
              min={5}
              max={200}
              step={5}
              value={cityCount}
              onChange={(e) => setCityCount(Number(e.target.value))}
            />
          </div>

          <div className="control-row">
            <div className="control-head">
              <label htmlFor="impact-days">Severe Heat-Peak Days / Year (2029–2031)</label>
              <span className="c-amber tabular">{heatwaveDaysPerYear} days/yr</span>
            </div>
            <input
              id="impact-days"
              type="range"
              className="slider"
              min={5}
              max={45}
              step={1}
              value={heatwaveDaysPerYear}
              onChange={(e) => setHeatwaveDaysPerYear(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="kpi-strip">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Vulnerable Residents Protected / Yr</span>
              <HeartPulse size={15} className="c-emerald" />
            </div>
            <div className="kpi-value c-emerald tabular">
              {projectedResidentsProtected.toLocaleString()}
            </div>
            <div className="kpi-delta c-emerald">
              {projectedPersonHoursSaved.toLocaleString()} lethal heat person-hrs avoided
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Critical Outage Hours Prevented / Yr</span>
            </div>
            <div className="kpi-value c-cyan tabular">
              {projectedBlackoutHoursPrevented.toLocaleString()} hrs
            </div>
            <div className="kpi-delta c-cyan">
              Across hospitals, senior estates &amp; dense wards
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Diesel Peaker CO₂ Avoided / Yr</span>
            </div>
            <div className="kpi-value c-violet tabular">
              {projectedCo2TonnesSaved.toLocaleString()} tCO₂
            </div>
            <div className="kpi-delta c-violet">Replaced by AI load elasticity + V2G + BESS</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Urban Resilience Index</span>
            </div>
            <div className="kpi-value c-amber tabular">{impactDelta.resilienceIndex} / 100</div>
            <div className="kpi-delta c-emerald">
              +{impactDelta.equityScoreGain} pts equity gain per crisis
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
FutureImpactView.displayName = 'FutureImpactView';

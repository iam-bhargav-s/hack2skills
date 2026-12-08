import { describe, expect, it } from 'vitest';
import {
  computeEffectiveSubstationCapacityMW,
  computeThermalSafeLoadingRatio,
  computeWardDiurnalFactor,
  computeWardRawDemandMW,
  solveTieLineTransfers
} from '../src/engine/grid.js';
import { URBAN_WARDS } from '../src/engine/networkData.js';
import { getScenarioById } from '../src/engine/simulator.js';
import { computeAmbientTempAtTick, computeSolarIrradianceFactor } from '../src/engine/thermal.js';
import { runPolicyAdvisor, runSensitivitySweep } from '../src/engine/copilot.js';
import { generateResilienceMarkdownReport } from '../src/engine/report.js';
import {
  CRISIS_SCENARIOS,
  TRANSMISSION_LINES,
  URBAN_SUBSTATIONS
} from '../src/engine/scenarios.js';
import { clearSimulationCache, runCounterfactualSimulation } from '../src/engine/simulator.js';
import {
  computeHeatRiskScore,
  computeWBGT,
  computeWetBulbTempC,
  stepIndoorTempC
} from '../src/engine/thermal.js';

describe('HeliosMesh Psychrometric & Thermodynamic Physics', () => {
  it('computes accurate Stull wet-bulb temperature below dry-bulb', () => {
    const tw = computeWetBulbTempC(40, 50);
    expect(tw).toBeGreaterThan(28);
    expect(tw).toBeLessThan(33);

    const saturated = computeWetBulbTempC(35, 99);
    expect(saturated).toBeCloseTo(34.8, 0);
  });

  it('increases WBGT with higher humidity and solar exposure', () => {
    const shaded = computeWBGT(42, 40, 0);
    const humid = computeWBGT(42, 75, 0);
    const sunlit = computeWBGT(42, 75, 1);

    expect(humid).toBeGreaterThan(shaded);
    expect(sunlit).toBeGreaterThan(humid);
  });

  it('heats indoor building faster when HVAC service ratio drops to zero', () => {
    const cooled = stepIndoorTempC({
      currentIndoorTempC: 27,
      ambientTempC: 44,
      thermalTimeConstantHrs: 2.3,
      solarFactor: 0.9,
      solarGainFactorC: 5,
      hvacCoolingRateCPerHr: 3.1,
      hvacServiceRatio: 1,
      dtHours: 0.25
    });

    const blackedOut = stepIndoorTempC({
      currentIndoorTempC: 27,
      ambientTempC: 44,
      thermalTimeConstantHrs: 2.3,
      solarFactor: 0.9,
      solarGainFactorC: 5,
      hvacCoolingRateCPerHr: 3.1,
      hvacServiceRatio: 0,
      dtHours: 0.25
    });

    expect(blackedOut).toBeGreaterThan(cooled);
    expect(blackedOut).toBeGreaterThan(29);
  });

  it('computes bounded heat-risk score (0..100)', () => {
    expect(computeHeatRiskScore(22, 0.2)).toBeGreaterThanOrEqual(0);
    expect(computeHeatRiskScore(36, 0.4)).toBeLessThanOrEqual(100);
    expect(computeHeatRiskScore(33, 0.4)).toBeGreaterThan(computeHeatRiskScore(27, 0.1));
  });
});

describe('HeliosMesh Grid Power-Flow & Autonomous Counterfactual Engine', () => {
  it('derates transformer capacity under extreme ambient temperatures', () => {
    const sub = URBAN_SUBSTATIONS[0];
    const nominal = computeEffectiveSubstationCapacityMW(sub, 28);
    const heatwave = computeEffectiveSubstationCapacityMW(sub, 46);
    expect(nominal).toBe(sub.capacityMW);
    expect(heatwave).toBeLessThan(nominal);
  });

  it('transfers surplus power across tie-lines without exceeding line capacity', () => {
    const { assistedLoadMW, lineFlows } = solveTieLineTransfers({
      substations: URBAN_SUBSTATIONS,
      lines: TRANSMISSION_LINES,
      netSubstationLoadMW: {
        'SUB-NORTH': 90,
        'SUB-EAST': 125,
        'SUB-SOUTH': 85,
        'SUB-WEST': 85
      },
      effectiveCapMW: {
        'SUB-NORTH': 140,
        'SUB-EAST': 98,
        'SUB-SOUTH': 115,
        'SUB-WEST': 120
      },
      tripped: {
        'SUB-NORTH': false,
        'SUB-EAST': false,
        'SUB-SOUTH': false,
        'SUB-WEST': false
      }
    });

    expect(assistedLoadMW['SUB-EAST']).toBeLessThan(125);
    for (const flow of lineFlows) {
      expect(Math.abs(flow.loadingRatio)).toBeLessThanOrEqual(1.001);
    }
  });

  it('demonstrates measurable human, grid, and equity gains across all crisis scenarios', () => {
    for (const scenario of CRISIS_SCENARIOS) {
      const result = runCounterfactualSimulation({ scenarioId: scenario.id });

      expect(result.baseline.ticks).toHaveLength(96);
      expect(result.helios.ticks).toHaveLength(96);

      expect(result.helios.summary.blackoutWardMinutes).toBeLessThanOrEqual(
        result.baseline.summary.blackoutWardMinutes
      );
      expect(result.helios.summary.vulnerablePersonHoursAtRisk).toBeLessThan(
        result.baseline.summary.vulnerablePersonHoursAtRisk
      );
      expect(result.helios.summary.equityScore).toBeGreaterThanOrEqual(
        result.baseline.summary.equityScore
      );
      expect(result.impactDelta.resilienceIndex).toBeGreaterThan(60);
    }
  });

  it('shields hospital hub over AI compute during manual substation outage', () => {
    const result = runCounterfactualSimulation({
      scenarioId: 'hospital-microgrid-island',
      manualTrippedSubstations: ['SUB-SOUTH']
    });

    const peakTick = result.helios.ticks[60];
    const hospitalState = peakTick.wards['hospital-central'];
    expect(hospitalState.servedMW / Math.max(1, hospitalState.demandMW)).toBeGreaterThan(0.8);
  });

  it('generates structured Markdown resilience report', () => {
    const result = runCounterfactualSimulation({ scenarioId: 'heat-dome-ai-2030' });
    const md = generateResilienceMarkdownReport(result);
    expect(md).toContain('# HeliosMesh Urban Socio-Thermal Resilience Report');
    expect(md).toContain('Counterfactual Impact Summary');
    expect(md).toContain('Composite Urban Resilience Index');
  });

  it('prevents all unforced thermal cascade trips using dynamic thermal-headroom control', () => {
    expect(computeThermalSafeLoadingRatio(46, 98)).toBeLessThan(
      computeThermalSafeLoadingRatio(32, 70)
    );
    const result = runCounterfactualSimulation({ scenarioId: 'ai-grid-oscillation-2031' });
    expect(result.helios.summary.substationTripsCount).toBe(0);
    expect(result.baseline.summary.substationTripsCount).toBeGreaterThan(0);
  });

  it('computes V2G and AI deferral sensitivity sweep and Pareto advisor recommendations', () => {
    const sweep = runSensitivitySweep({ scenarioId: 'heat-dome-ai-2030' });
    expect(sweep.v2gCurve).toHaveLength(6);
    expect(sweep.aiDeferralCurve).toHaveLength(5);
    expect(sweep.v2gCurve[5].resilienceIndex).toBeGreaterThanOrEqual(
      sweep.v2gCurve[0].resilienceIndex
    );

    const advice = runPolicyAdvisor('What if humidity rises and SUB-SOUTH fails?');
    expect(advice.recommendedParameters.manualTrippedSubstations).toContain('SUB-SOUTH');
    expect(advice.recommendedParameters.humidityOffsetPct).toBeGreaterThan(0);
    expect(advice.rootCauses).toHaveLength(3);
  });

  it('enforces battery SoC bounds, non-negative power invariants, and precomputed peak summaries', () => {
    const result = runCounterfactualSimulation({ scenarioId: 'heat-dome-ai-2030' });

    for (const tick of result.helios.ticks) {
      for (const ward of Object.values(tick.wards)) {
        expect(ward.servedMW).toBeGreaterThanOrEqual(0);
        expect(ward.curtailedMW).toBeGreaterThanOrEqual(0);
        expect(ward.bessSoc).toBeGreaterThanOrEqual(0.02);
        expect(ward.bessSoc).toBeLessThanOrEqual(0.98);
        expect(ward.v2gSoc).toBeGreaterThanOrEqual(0.05);
        expect(ward.v2gSoc).toBeLessThanOrEqual(0.98);
      }
    }

    const elderlyPeak = result.baseline.wardPeaks['elderly-east'];
    const maxTickWbgt = Math.max(
      ...result.baseline.ticks.map((t) => t.wards['elderly-east'].wbgtC)
    );
    expect(elderlyPeak.maxWbgtC).toBe(maxTickWbgt);
  });

  it('improves equity protection when equityProtectionWeight increases from 0 to 1', () => {
    const blind = runCounterfactualSimulation({
      scenarioId: 'hospital-microgrid-island',
      equityProtectionWeight: 0
    });
    const equityFirst = runCounterfactualSimulation({
      scenarioId: 'hospital-microgrid-island',
      equityProtectionWeight: 1
    });
    expect(equityFirst.helios.summary.equityScore).toBeGreaterThanOrEqual(
      blind.helios.summary.equityScore
    );
  });

  it('returns cached CounterfactualResult cleanly on repeated identical parameters', () => {
    clearSimulationCache();
    const first = runCounterfactualSimulation({ scenarioId: 'monsoon-humidity-blackout' });
    const second = runCounterfactualSimulation({ scenarioId: 'monsoon-humidity-blackout' });
    expect(second).toBe(first);
  });

  it('handles edge-case diurnal, solar, temperature, and unknown scenario inputs safely', () => {
    expect(computeSolarIrradianceFactor(0)).toBe(0);
    expect(computeSolarIrradianceFactor(50)).toBeGreaterThan(0.8);
    expect(computeAmbientTempAtTick(20, 28, 44)).toBeGreaterThanOrEqual(28);
    expect(getScenarioById('unknown-id').id).toBe(CRISIS_SCENARIOS[0].id);

    for (const ward of URBAN_WARDS) {
      const factor = computeWardDiurnalFactor(ward, 56);
      const demand = computeWardRawDemandMW({
        ward,
        tick: 56,
        ambientTempC: 48,
        aiComputeSpikeMultiplier: 1.8
      });
      expect(factor).toBeGreaterThan(0);
      expect(demand).toBeGreaterThan(0);
    }
  });
});

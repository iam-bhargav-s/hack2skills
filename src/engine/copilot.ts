import { DEFAULT_SIMULATION_PARAMETERS } from './scenarios.js';
import { runCounterfactualSimulation } from './simulator.js';
import { SimulationParameters } from './types.js';

export interface SensitivityPoint {
  pct: number;
  resilienceIndex: number;
  blackoutMinutesPrevented: number;
  vulnerablePersonHoursSaved: number;
  peakTransformerStressPct: number;
  co2AvoidedKg: number;
}

export interface SensitivitySweepResult {
  scenarioId: string;
  v2gCurve: SensitivityPoint[];
  aiDeferralCurve: SensitivityPoint[];
}

export interface AdvisorRootCause {
  target: string;
  peakMetric: string;
  detail: string;
}

export interface PolicyAdvisorResponse {
  query: string;
  diagnosis: string;
  rootCauses: AdvisorRootCause[];
  recommendedParameters: Partial<SimulationParameters>;
  projectedResilienceIndex: number;
  projectedBlackoutMinutesPrevented: number;
}

export function runSensitivitySweep(
  baseParameters: Partial<SimulationParameters> = {}
): SensitivitySweepResult {
  const params: SimulationParameters = {
    ...DEFAULT_SIMULATION_PARAMETERS,
    ...baseParameters
  };

  const steps = [0, 20, 40, 60, 80, 100];
  const v2gCurve: SensitivityPoint[] = steps.map((pct) => {
    const sim = runCounterfactualSimulation({ ...params, v2gParticipationPct: pct });
    return {
      pct,
      resilienceIndex: sim.impactDelta.resilienceIndex,
      blackoutMinutesPrevented: sim.impactDelta.blackoutMinutesPrevented,
      vulnerablePersonHoursSaved: sim.impactDelta.vulnerablePersonHoursSaved,
      peakTransformerStressPct: sim.helios.summary.peakTransformerStressPct,
      co2AvoidedKg: sim.impactDelta.co2AvoidedKg
    };
  });

  const aiSteps = [0, 25, 50, 75, 95];
  const aiDeferralCurve: SensitivityPoint[] = aiSteps.map((pct) => {
    const sim = runCounterfactualSimulation({ ...params, aiDeferralCapPct: pct });
    return {
      pct,
      resilienceIndex: sim.impactDelta.resilienceIndex,
      blackoutMinutesPrevented: sim.impactDelta.blackoutMinutesPrevented,
      vulnerablePersonHoursSaved: sim.impactDelta.vulnerablePersonHoursSaved,
      peakTransformerStressPct: sim.helios.summary.peakTransformerStressPct,
      co2AvoidedKg: sim.impactDelta.co2AvoidedKg
    };
  });

  return {
    scenarioId: params.scenarioId,
    v2gCurve,
    aiDeferralCurve
  };
}

export function runPolicyAdvisor(
  query: string,
  baseParameters: Partial<SimulationParameters> = {}
): PolicyAdvisorResponse {
  const normalized = query.toLowerCase();
  const baseParams: SimulationParameters = {
    ...DEFAULT_SIMULATION_PARAMETERS,
    ...baseParameters
  };

  // Parse operator intent & stress modifiers from query
  const candidatePatch: Partial<SimulationParameters> = {};

  if (normalized.includes('humid') || normalized.includes('monsoon')) {
    candidatePatch.humidityOffsetPct = Math.min(20, (baseParams.humidityOffsetPct ?? 0) + 12);
  }
  if (normalized.includes('heat') || normalized.includes('47') || normalized.includes('extreme')) {
    candidatePatch.ambientTempOffsetC = Math.min(6, Math.max(2, baseParams.ambientTempOffsetC + 2));
  }

  const trippedFromPrompt = [...baseParams.manualTrippedSubstations];
  for (const subId of ['SUB-NORTH', 'SUB-EAST', 'SUB-SOUTH', 'SUB-WEST']) {
    if (normalized.includes(subId.toLowerCase()) && !trippedFromPrompt.includes(subId)) {
      trippedFromPrompt.push(subId);
    }
  }
  if (trippedFromPrompt.length !== baseParams.manualTrippedSubstations.length) {
    candidatePatch.manualTrippedSubstations = trippedFromPrompt;
  }

  // Search compact Pareto grid for the strongest life-safety & resilience policy under these conditions
  const workingBase: SimulationParameters = { ...baseParams, ...candidatePatch };
  const candidates: Partial<SimulationParameters>[] = [
    { aiDeferralCapPct: 85, v2gParticipationPct: 90, v2gMinSocPct: 20, bessReservePct: 10, equityProtectionWeight: 1.0 },
    { aiDeferralCapPct: 95, v2gParticipationPct: 100, v2gMinSocPct: 20, bessReservePct: 10, equityProtectionWeight: 1.0 },
    { aiDeferralCapPct: 75, v2gParticipationPct: 80, v2gMinSocPct: 25, bessReservePct: 15, equityProtectionWeight: 0.9 }
  ];

  let bestSim = runCounterfactualSimulation(workingBase);
  let bestPolicy: Partial<SimulationParameters> = candidatePatch;

  for (const cand of candidates) {
    const sim = runCounterfactualSimulation({ ...workingBase, ...cand });
    if (
      sim.impactDelta.resilienceIndex > bestSim.impactDelta.resilienceIndex ||
      (sim.impactDelta.resilienceIndex === bestSim.impactDelta.resilienceIndex &&
        sim.impactDelta.blackoutMinutesPrevented > bestSim.impactDelta.blackoutMinutesPrevented)
    ) {
      bestSim = sim;
      bestPolicy = { ...candidatePatch, ...cand };
    }
  }

  // Extract top 3 physical bottlenecks from the baseline simulation to explain WHY intervention matters
  const wardPeakMap = bestSim.wards.map((w) => {
    const peakWbgt = Math.max(...bestSim.baseline.ticks.map((t) => t.wards[w.id].wbgtC));
    const peakHeliosWbgt = Math.max(...bestSim.helios.ticks.map((t) => t.wards[w.id].wbgtC));
    const blackoutMin = bestSim.baseline.ticks.filter((t) => t.wards[w.id].blackoutActive).length * 15;
    return { ward: w, peakWbgt, peakHeliosWbgt, blackoutMin };
  });
  wardPeakMap.sort((a, b) => b.peakWbgt - a.peakWbgt);

  const subPeakMap = bestSim.substations.map((s) => {
    const peakLoad = Math.max(...bestSim.baseline.ticks.map((t) => t.substations[s.id].loadingRatio));
    const peakTemp = Math.max(...bestSim.baseline.ticks.map((t) => t.substations[s.id].transformerTempC));
    return { sub: s, peakLoad, peakTemp };
  });
  subPeakMap.sort((a, b) => b.peakTemp - a.peakTemp);

  const topWard = wardPeakMap[0];
  const topSub = subPeakMap[0];

  const rootCauses: AdvisorRootCause[] = [
    {
      target: topWard.ward.name,
      peakMetric: `${topWard.peakWbgt.toFixed(1)}°C -> ${topWard.peakHeliosWbgt.toFixed(1)}°C WBGT`,
      detail: `Baseline outage (${topWard.blackoutMin} min) drives indoor WBGT into critical danger; HeliosMesh solar pre-cooling + equity shielding holds it safe.`
    },
    {
      target: topSub.sub.id,
      peakMetric: `${(topSub.peakLoad * 100).toFixed(0)}% load / ${topSub.peakTemp.toFixed(1)}°C oil`,
      detail: `Highest thermal transformer bottleneck under ambient derating; shifting AI batch loads + V2G discharge avoids cascade lockouts.`
    },
    {
      target: 'City-Wide Co-Optimization',
      peakMetric: `${bestSim.impactDelta.residentsProtectedEstimate.toLocaleString()} residents protected`,
      detail: `Recommended policy achieves Resilience Index ${bestSim.impactDelta.resilienceIndex}/100, prevents ${bestSim.impactDelta.blackoutMinutesPrevented} critical outage min, and avoids ${bestSim.impactDelta.co2AvoidedKg.toLocaleString()} kg CO₂.`
    }
  ];

  const diagnosis =
    `Under "${bestSim.scenario.name}", passive grid operation exposes ${topWard.ward.name} to ${topWard.peakWbgt.toFixed(1)}°C indoor WBGT while ${topSub.sub.id} peaks at ${topSub.peakTemp.toFixed(1)}°C. ` +
    `Applying AI Deferral ${bestPolicy.aiDeferralCapPct ?? workingBase.aiDeferralCapPct}% + V2G ${bestPolicy.v2gParticipationPct ?? workingBase.v2gParticipationPct}% + 100% Equity Priority brings Resilience Index to ${bestSim.impactDelta.resilienceIndex}/100 and saves ${bestSim.impactDelta.vulnerablePersonHoursSaved.toLocaleString()} vulnerable person-hours.`;

  return {
    query,
    diagnosis,
    rootCauses,
    recommendedParameters: bestPolicy,
    projectedResilienceIndex: bestSim.impactDelta.resilienceIndex,
    projectedBlackoutMinutesPrevented: bestSim.impactDelta.blackoutMinutesPrevented
  };
}

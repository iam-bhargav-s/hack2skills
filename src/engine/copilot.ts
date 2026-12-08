import { DEFAULT_SIMULATION_PARAMETERS } from './scenarios.js';
import { runCounterfactualSimulation } from './simulator.js';
import { CounterfactualResult, SimulationParameters } from './types.js';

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

const SWEEP_CACHE = new Map<string, SensitivitySweepResult>();

function toSensitivityPoint(pct: number, sim: CounterfactualResult): SensitivityPoint {
  return {
    pct,
    resilienceIndex: sim.impactDelta.resilienceIndex,
    blackoutMinutesPrevented: sim.impactDelta.blackoutMinutesPrevented,
    vulnerablePersonHoursSaved: sim.impactDelta.vulnerablePersonHoursSaved,
    peakTransformerStressPct: sim.helios.summary.peakTransformerStressPct,
    co2AvoidedKg: sim.impactDelta.co2AvoidedKg
  };
}

/**
 * Evaluates marginal Resilience Index and blackout prevention across V2G and AI deferral levels.
 */
export function runSensitivitySweep(
  baseParameters: Partial<SimulationParameters> = {}
): SensitivitySweepResult {
  const params: SimulationParameters = {
    ...DEFAULT_SIMULATION_PARAMETERS,
    ...baseParameters
  };
  const cacheKey = JSON.stringify({
    ...params,
    manualTrippedSubstations: [...params.manualTrippedSubstations].sort()
  });
  const cached = SWEEP_CACHE.get(cacheKey);
  if (cached) return cached;

  const v2gCurve = [0, 20, 40, 60, 80, 100].map((pct) =>
    toSensitivityPoint(pct, runCounterfactualSimulation({ ...params, v2gParticipationPct: pct }))
  );

  const aiDeferralCurve = [0, 25, 50, 75, 95].map((pct) =>
    toSensitivityPoint(pct, runCounterfactualSimulation({ ...params, aiDeferralCapPct: pct }))
  );

  const result: SensitivitySweepResult = {
    scenarioId: params.scenarioId,
    v2gCurve,
    aiDeferralCurve
  };

  if (SWEEP_CACHE.size >= 24) {
    const oldest = SWEEP_CACHE.keys().next().value;
    if (oldest !== undefined) SWEEP_CACHE.delete(oldest);
  }
  SWEEP_CACHE.set(cacheKey, result);
  return result;
}

function parseAdvisorModifiers(
  query: string,
  baseParams: SimulationParameters
): Partial<SimulationParameters> {
  const normalized = query.toLowerCase();
  const patch: Partial<SimulationParameters> = {};

  if (normalized.includes('humid') || normalized.includes('monsoon')) {
    patch.humidityOffsetPct = Math.min(20, (baseParams.humidityOffsetPct ?? 0) + 12);
  }
  if (normalized.includes('heat') || normalized.includes('47') || normalized.includes('extreme')) {
    patch.ambientTempOffsetC = Math.min(6, Math.max(2, baseParams.ambientTempOffsetC + 2));
  }

  const tripped = [...baseParams.manualTrippedSubstations];
  for (const subId of ['SUB-NORTH', 'SUB-EAST', 'SUB-SOUTH', 'SUB-WEST']) {
    if (normalized.includes(subId.toLowerCase()) && !tripped.includes(subId)) {
      tripped.push(subId);
    }
  }
  if (tripped.length !== baseParams.manualTrippedSubstations.length) {
    patch.manualTrippedSubstations = tripped;
  }

  return patch;
}

function extractRootCauses(bestSim: CounterfactualResult): AdvisorRootCause[] {
  let topWard = bestSim.wards[0];
  let topWardBaseWbgt = -1;
  for (const w of bestSim.wards) {
    const wbgt = bestSim.baseline.wardPeaks[w.id]?.maxWbgtC ?? 0;
    if (wbgt > topWardBaseWbgt) {
      topWardBaseWbgt = wbgt;
      topWard = w;
    }
  }
  const topWardPeak = bestSim.baseline.wardPeaks[topWard.id];
  const topWardHeliosPeak = bestSim.helios.wardPeaks[topWard.id];

  let topSub = bestSim.substations[0];
  let topSubTemp = -1;
  for (const s of bestSim.substations) {
    const temp = bestSim.baseline.substationPeaks[s.id]?.peakOilTempC ?? 0;
    if (temp > topSubTemp) {
      topSubTemp = temp;
      topSub = s;
    }
  }
  const topSubPeak = bestSim.baseline.substationPeaks[topSub.id];

  return [
    {
      target: topWard.name,
      peakMetric: `${topWardPeak.maxWbgtC.toFixed(1)}°C -> ${topWardHeliosPeak.maxWbgtC.toFixed(1)}°C WBGT`,
      detail: `Baseline outage (${topWardPeak.blackoutMinutes} min) drives indoor WBGT into critical danger; HeliosMesh solar pre-cooling + equity shielding holds it safe.`
    },
    {
      target: topSub.id,
      peakMetric: `${(topSubPeak.peakLoadingRatio * 100).toFixed(0)}% load / ${topSubPeak.peakOilTempC.toFixed(1)}°C oil`,
      detail: `Highest thermal transformer bottleneck under ambient derating; shifting AI batch loads + V2G discharge avoids cascade lockouts.`
    },
    {
      target: 'City-Wide Co-Optimization',
      peakMetric: `${bestSim.impactDelta.residentsProtectedEstimate.toLocaleString()} residents protected`,
      detail: `Recommended policy achieves Resilience Index ${bestSim.impactDelta.resilienceIndex}/100, prevents ${bestSim.impactDelta.blackoutMinutesPrevented} critical outage min, and avoids ${bestSim.impactDelta.co2AvoidedKg.toLocaleString()} kg CO₂.`
    }
  ];
}

/**
 * Parses natural-language what-if queries, optimizes across candidate policies, and diagnoses bottlenecks.
 */
export function runPolicyAdvisor(
  query: string,
  baseParameters: Partial<SimulationParameters> = {}
): PolicyAdvisorResponse {
  const baseParams: SimulationParameters = {
    ...DEFAULT_SIMULATION_PARAMETERS,
    ...baseParameters
  };
  const candidatePatch = parseAdvisorModifiers(query, baseParams);
  const workingBase: SimulationParameters = { ...baseParams, ...candidatePatch };

  const candidatePolicies: Partial<SimulationParameters>[] = [
    {
      aiDeferralCapPct: 85,
      v2gParticipationPct: 90,
      v2gMinSocPct: 20,
      bessReservePct: 10,
      equityProtectionWeight: 1.0
    },
    {
      aiDeferralCapPct: 95,
      v2gParticipationPct: 100,
      v2gMinSocPct: 20,
      bessReservePct: 10,
      equityProtectionWeight: 1.0
    },
    {
      aiDeferralCapPct: 75,
      v2gParticipationPct: 80,
      v2gMinSocPct: 25,
      bessReservePct: 15,
      equityProtectionWeight: 0.9
    }
  ];

  let bestSim = runCounterfactualSimulation(workingBase);
  let bestPolicy: Partial<SimulationParameters> = candidatePatch;

  for (const cand of candidatePolicies) {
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

  const rootCauses = extractRootCauses(bestSim);
  const diagnosis =
    `Under "${bestSim.scenario.name}", passive grid operation exposes ${rootCauses[0].target} (${rootCauses[0].peakMetric}) while ${rootCauses[1].target} hits ${rootCauses[1].peakMetric}. ` +
    `Applying AI Deferral ${bestPolicy.aiDeferralCapPct ?? workingBase.aiDeferralCapPct}% + V2G ${bestPolicy.v2gParticipationPct ?? workingBase.v2gParticipationPct}% + Equity Priority reaches Resilience Index ${bestSim.impactDelta.resilienceIndex}/100 and saves ${bestSim.impactDelta.vulnerablePersonHoursSaved.toLocaleString()} vulnerable person-hours.`;

  return {
    query,
    diagnosis,
    rootCauses,
    recommendedParameters: bestPolicy,
    projectedResilienceIndex: bestSim.impactDelta.resilienceIndex,
    projectedBlackoutMinutesPrevented: bestSim.impactDelta.blackoutMinutesPrevented
  };
}

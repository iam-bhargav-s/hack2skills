import { SIMULATION_CONSTANTS, THERMAL_THRESHOLDS } from './constants.js';
import { computeWardRawDemandMW } from './grid.js';
import {
  evaluateSubstationOutages,
  resolveGridTransfersAndSubstations
} from './gridTransfersStep.js';
import { computeTickDispatch } from './optimizer.js';
import {
  CRISIS_SCENARIOS,
  DEFAULT_SIMULATION_PARAMETERS,
  SCENARIO_MAP,
  TRANSMISSION_LINES,
  URBAN_SUBSTATIONS,
  URBAN_WARDS
} from './scenarios.js';
import { buildImpactDelta, createAccumulators } from './simulatorHelpers.js';
import { stepWardsForTick } from './simulatorStep.js';
import {
  computeAmbientTempAtTick,
  computeSolarIrradianceFactor,
  computeWBGT,
  computeWetBulbTempC
} from './thermal.js';
import {
  CounterfactualResult,
  CrisisScenario,
  SimulationParameters,
  SimulationRunResult,
  SimulationSummary,
  SimulationTick
} from './types.js';

const simulationCache = new Map<string, CounterfactualResult>();

function buildCacheKey(params: SimulationParameters): string {
  const sortedManual = [...params.manualTrippedSubstations].sort();
  return JSON.stringify({ ...params, manualTrippedSubstations: sortedManual });
}

export function clearSimulationCache(): void {
  simulationCache.clear();
}

export function formatTickTime(tick: number): string {
  const totalMinutes = tick * 15;
  const hh = Math.floor(totalMinutes / 60)
    .toString()
    .padStart(2, '0');
  const mm = (totalMinutes % 60).toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function getScenarioById(scenarioId: string): CrisisScenario {
  return SCENARIO_MAP.get(scenarioId) ?? CRISIS_SCENARIOS[0];
}

/**
 * Runs a full 24-hour (96 x 15-min tick) simulation for either passive baseline or HeliosMesh mode.
 */
export function runSingleModeSimulation(
  scenario: CrisisScenario,
  parameters: SimulationParameters,
  mode: 'baseline' | 'helios'
): SimulationRunResult {
  const acc = createAccumulators(mode);
  const ticks: SimulationTick[] = [];

  for (let tick = 0; tick < SIMULATION_CONSTANTS.TOTAL_TICKS; tick++) {
    const timeLabel = formatTickTime(tick);
    const ambientTempC =
      computeAmbientTempAtTick(tick, scenario.minAmbientTempC, scenario.peakAmbientTempC) +
      parameters.ambientTempOffsetC;
    const rh = Math.max(
      10,
      Math.min(95, scenario.relativeHumidityPct + parameters.humidityOffsetPct)
    );
    const solarFactor = computeSolarIrradianceFactor(tick);
    const wetBulbTempC = computeWetBulbTempC(ambientTempC, rh);
    const outdoorWbgtC = computeWBGT(ambientTempC, rh, solarFactor);

    const { substationEffectiveCapMW, substationTripped, tripReasonMap } =
      evaluateSubstationOutages(
        tick,
        ambientTempC,
        scenario,
        parameters,
        acc.dynamicTrippedUntilTick
      );

    const rawDemandMW: Record<string, number> = {};
    const solarMW: Record<string, number> = {};
    const wardWbgtC: Record<string, number> = {};
    for (const w of URBAN_WARDS) {
      rawDemandMW[w.id] = computeWardRawDemandMW({
        ward: w,
        tick,
        ambientTempC,
        aiComputeSpikeMultiplier: scenario.aiComputeSpikeMultiplier
      });
      solarMW[w.id] = Number((w.solarCapacityMW * solarFactor).toFixed(2));
      wardWbgtC[w.id] = computeWBGT(
        acc.indoorTempC[w.id],
        rh * THERMAL_THRESHOLDS.INDOOR_RH_FACTOR,
        0
      );
    }

    const { decisions, dieselPeakerMW } = computeTickDispatch({
      tick,
      mode,
      ambientTempC,
      wards: URBAN_WARDS,
      substations: URBAN_SUBSTATIONS,
      rawDemandMW,
      solarMW,
      bessSoc: acc.bessSoc,
      v2gSoc: acc.v2gSoc,
      substationEffectiveCapMW,
      substationTransformerTempC: acc.transformerTempC,
      substationTripped,
      wardWbgtC,
      parameters,
      accumulatedDeferredMWh: acc.accumulatedDeferredMWh
    });

    const { substationTickStates, lineFlows, maxStressThisTick } =
      resolveGridTransfersAndSubstations({
        tick,
        timeLabel,
        mode,
        ambientTempC,
        rawDemandMW,
        solarMW,
        decisions,
        substationEffectiveCapMW,
        substationTripped,
        tripReasonMap,
        acc
      });

    const wardTotals = stepWardsForTick({
      tick,
      timeLabel,
      mode,
      ambientTempC,
      rh,
      solarFactor,
      rawDemandMW,
      solarMW,
      decisions,
      acc
    });

    acc.dieselPeakerMWh += dieselPeakerMW * SIMULATION_CONSTANTS.DT_HOURS;

    ticks.push({
      tick,
      timeLabel,
      ambientTempC: Number(ambientTempC.toFixed(2)),
      wetBulbTempC,
      wbgtC: outdoorWbgtC,
      totalDemandMW: Number(wardTotals.totalDemandMW.toFixed(2)),
      totalServedMW: Number(wardTotals.totalServedMW.toFixed(2)),
      totalSolarMW: Number(wardTotals.totalSolarMW.toFixed(2)),
      totalBessDischargeMW: Number(wardTotals.totalBessDischargeMW.toFixed(2)),
      totalV2gDischargeMW: Number(wardTotals.totalV2gDischargeMW.toFixed(2)),
      totalAiDeferredMW: Number(wardTotals.totalAiDeferredMW.toFixed(2)),
      totalCurtailedMW: Number(wardTotals.totalCurtailedMW.toFixed(2)),
      dieselPeakerMW,
      gridStressPct: maxStressThisTick,
      vulnerableResidentsAtRisk: wardTotals.vulnerableResidentsAtRisk,
      wards: wardTotals.wardTickStates,
      substations: substationTickStates,
      lines: lineFlows
    });
  }

  const equityScore =
    acc.equityWeightedDemandSum > 0
      ? Number(((acc.equityWeightedServedSum / acc.equityWeightedDemandSum) * 100).toFixed(1))
      : 100;

  const summary: SimulationSummary = {
    mode,
    blackoutWardMinutes: acc.blackoutWardMinutes,
    peakIndoorTempC: Number(acc.peakIndoorTempC.toFixed(2)),
    peakWbgtC: Number(acc.peakWbgtC.toFixed(2)),
    vulnerablePersonHoursAtRisk: Math.round(acc.vulnerablePersonHoursAtRisk),
    substationTripsCount: acc.substationTripsCount,
    peakTransformerStressPct: Number(acc.peakTransformerStressPct.toFixed(1)),
    totalEnergyServedMWh: Number(acc.totalEnergyServedMWh.toFixed(1)),
    cleanFlexibilityMWh: Number(acc.cleanFlexibilityMWh.toFixed(1)),
    dieselPeakerMWh: Number(acc.dieselPeakerMWh.toFixed(1)),
    co2EmissionsKg: Math.round(acc.dieselPeakerMWh * scenario.dieselPeakerEmissionKgPerMWh),
    equityScore
  };

  return {
    mode,
    ticks,
    summary,
    events: acc.events,
    wardPeaks: acc.wardPeaks,
    substationPeaks: acc.substationPeaks
  };
}

/**
 * Runs paired counterfactual simulations (Baseline vs. HeliosMesh) with bounded LRU caching.
 */
export function runCounterfactualSimulation(
  partialParams: Partial<SimulationParameters> = {}
): CounterfactualResult {
  const parameters: SimulationParameters = {
    ...DEFAULT_SIMULATION_PARAMETERS,
    ...partialParams
  };
  const key = buildCacheKey(parameters);
  const cached = simulationCache.get(key);
  if (cached) {
    simulationCache.delete(key);
    simulationCache.set(key, cached);
    return cached;
  }

  const scenario = getScenarioById(parameters.scenarioId);
  const baseline = runSingleModeSimulation(scenario, parameters, 'baseline');
  const helios = runSingleModeSimulation(scenario, parameters, 'helios');

  const result: CounterfactualResult = {
    scenario,
    parameters,
    substations: URBAN_SUBSTATIONS,
    lines: TRANSMISSION_LINES,
    wards: URBAN_WARDS,
    baseline,
    helios,
    impactDelta: buildImpactDelta(baseline, helios)
  };

  if (simulationCache.size >= SIMULATION_CONSTANTS.MAX_SIMULATION_CACHE_ENTRIES) {
    const oldestKey = simulationCache.keys().next().value;
    if (oldestKey !== undefined) simulationCache.delete(oldestKey);
  }
  simulationCache.set(key, result);
  return result;
}

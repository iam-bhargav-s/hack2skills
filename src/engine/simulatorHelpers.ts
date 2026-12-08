import { SIMULATION_CONSTANTS } from './constants.js';
import { URBAN_SUBSTATIONS, URBAN_WARDS } from './scenarios.js';
import type { MutableRunAccumulators } from './simulatorStep.js';
import {
  ImpactDelta,
  SimulationRunResult,
  SubstationPeakSummary,
  WardPeakSummary
} from './types.js';

export function createAccumulators(mode: 'baseline' | 'helios'): MutableRunAccumulators {
  const indoorTempC: Record<string, number> = {};
  const bessSoc: Record<string, number> = {};
  const v2gSoc: Record<string, number> = {};
  const accumulatedDeferredMWh: Record<string, number> = {};
  const wardPeaks: Record<string, WardPeakSummary> = {};

  for (const w of URBAN_WARDS) {
    indoorTempC[w.id] = SIMULATION_CONSTANTS.INITIAL_INDOOR_TEMP_C;
    bessSoc[w.id] =
      mode === 'helios'
        ? SIMULATION_CONSTANTS.HELIOS_INITIAL_BESS_SOC
        : SIMULATION_CONSTANTS.BASELINE_INITIAL_BESS_SOC;
    v2gSoc[w.id] = SIMULATION_CONSTANTS.INITIAL_V2G_SOC;
    accumulatedDeferredMWh[w.id] = 0;
    wardPeaks[w.id] = {
      maxIndoorTempC: SIMULATION_CONSTANTS.INITIAL_INDOOR_TEMP_C,
      maxWbgtC: 0,
      blackoutMinutes: 0
    };
  }

  const transformerTempC: Record<string, number> = {};
  const dynamicTrippedUntilTick: Record<string, number> = {};
  const overloadStreak: Record<string, number> = {};
  const wasTrippedPrevTick: Record<string, boolean> = {};
  const substationPeaks: Record<string, SubstationPeakSummary> = {};

  for (const s of URBAN_SUBSTATIONS) {
    transformerTempC[s.id] = s.baseAmbientC + 24;
    dynamicTrippedUntilTick[s.id] = -1;
    overloadStreak[s.id] = 0;
    wasTrippedPrevTick[s.id] = false;
    substationPeaks[s.id] = { peakLoadingRatio: 0, peakOilTempC: transformerTempC[s.id] };
  }

  return {
    indoorTempC,
    bessSoc,
    v2gSoc,
    accumulatedDeferredMWh,
    wardPeaks,
    transformerTempC,
    dynamicTrippedUntilTick,
    overloadStreak,
    wasTrippedPrevTick,
    substationPeaks,
    events: [],
    emittedFlags: new Set<string>(),
    blackoutWardMinutes: 0,
    peakIndoorTempC: 0,
    peakWbgtC: 0,
    vulnerablePersonHoursAtRisk: 0,
    substationTripsCount: 0,
    peakTransformerStressPct: 0,
    totalEnergyServedMWh: 0,
    cleanFlexibilityMWh: 0,
    dieselPeakerMWh: 0,
    equityWeightedServedSum: 0,
    equityWeightedDemandSum: 0
  };
}

export function buildImpactDelta(
  baseline: SimulationRunResult,
  helios: SimulationRunResult
): ImpactDelta {
  const blackoutMinutesPrevented = Math.max(
    0,
    baseline.summary.blackoutWardMinutes - helios.summary.blackoutWardMinutes
  );
  const vulnerablePersonHoursSaved = Math.max(
    0,
    baseline.summary.vulnerablePersonHoursAtRisk - helios.summary.vulnerablePersonHoursAtRisk
  );
  const residentsProtectedEstimate = Math.round(vulnerablePersonHoursSaved / 3.2);
  const peakTransformerStressReductionPct = Number(
    Math.max(
      0,
      baseline.summary.peakTransformerStressPct - helios.summary.peakTransformerStressPct
    ).toFixed(1)
  );
  const substationTripsPrevented = Math.max(
    0,
    baseline.summary.substationTripsCount - helios.summary.substationTripsCount
  );
  const co2AvoidedKg = Math.max(0, baseline.summary.co2EmissionsKg - helios.summary.co2EmissionsKg);
  const equityScoreGain = Number(
    Math.max(0, helios.summary.equityScore - baseline.summary.equityScore).toFixed(1)
  );

  const thermalSafetyScore = Math.max(
    0,
    Math.min(40, 40 - Math.max(0, helios.summary.peakWbgtC - 28) * 6)
  );
  const uptimeScore = Math.max(0, Math.min(35, 35 - (helios.summary.blackoutWardMinutes / 60) * 4));
  const equityComponent = Math.min(25, (helios.summary.equityScore / 100) * 25);

  return {
    blackoutMinutesPrevented,
    vulnerablePersonHoursSaved,
    residentsProtectedEstimate,
    peakTransformerStressReductionPct,
    substationTripsPrevented,
    co2AvoidedKg,
    equityScoreGain,
    resilienceIndex: Number((thermalSafetyScore + uptimeScore + equityComponent).toFixed(1))
  };
}

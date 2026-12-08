import { GRID_THRESHOLDS, SIMULATION_CONSTANTS, THERMAL_THRESHOLDS } from './constants.js';
import { WardDispatchDecision } from './optimizer.js';
import { URBAN_WARDS } from './scenarios.js';
import { computeHeatRiskScore, computeWBGT, stepIndoorTempC } from './thermal.js';
import {
  DispatchEvent,
  SubstationPeakSummary,
  UrbanWard,
  WardPeakSummary,
  WardTickState
} from './types.js';

export interface MutableRunAccumulators {
  indoorTempC: Record<string, number>;
  bessSoc: Record<string, number>;
  v2gSoc: Record<string, number>;
  accumulatedDeferredMWh: Record<string, number>;
  wardPeaks: Record<string, WardPeakSummary>;
  transformerTempC: Record<string, number>;
  dynamicTrippedUntilTick: Record<string, number>;
  overloadStreak: Record<string, number>;
  wasTrippedPrevTick: Record<string, boolean>;
  substationPeaks: Record<string, SubstationPeakSummary>;
  events: DispatchEvent[];
  emittedFlags: Set<string>;
  blackoutWardMinutes: number;
  peakIndoorTempC: number;
  peakWbgtC: number;
  vulnerablePersonHoursAtRisk: number;
  substationTripsCount: number;
  peakTransformerStressPct: number;
  totalEnergyServedMWh: number;
  cleanFlexibilityMWh: number;
  dieselPeakerMWh: number;
  equityWeightedServedSum: number;
  equityWeightedDemandSum: number;
}

function recordHeliosEvent(
  tick: number,
  timeLabel: string,
  w: UrbanWard,
  d: WardDispatchDecision,
  acc: MutableRunAccumulators
): void {
  if (d.aiDeferredMW >= 8 && !acc.emittedFlags.has(`ai-${w.id}`)) {
    acc.emittedFlags.add(`ai-${w.id}`);
    acc.events.push({
      tick,
      timeLabel,
      severity: 'action',
      category: 'ai_deferral',
      targetId: w.id,
      message: `Deferred ${d.aiDeferredMW.toFixed(1)} MW non-urgent AI batch compute in ${w.name} ahead of thermal peak.`
    });
  }
  if (d.v2gPowerMW >= 5 && !acc.emittedFlags.has(`v2g-${w.id}`)) {
    acc.emittedFlags.add(`v2g-${w.id}`);
    acc.events.push({
      tick,
      timeLabel,
      severity: 'action',
      category: 'v2g',
      targetId: w.id,
      message: `Mobilized ${d.v2gPowerMW.toFixed(1)} MW bidirectional EV V2G fleet reserve in ${w.name}.`
    });
  }
  if (d.mobileCoolingDispatched && !acc.emittedFlags.has(`cool-${w.id}`)) {
    acc.emittedFlags.add(`cool-${w.id}`);
    acc.events.push({
      tick,
      timeLabel,
      severity: 'info',
      category: 'cooling_dispatch',
      targetId: w.id,
      message: `Activated cooling shelter & mobile triage dispatch for ${w.vulnerableCount.toLocaleString()} vulnerable residents in ${w.name}.`
    });
  }
}

function updateWardStorageAndTemp(
  w: UrbanWard,
  d: WardDispatchDecision,
  serviceRatio: number,
  ambientTempC: number,
  solarFactor: number,
  acc: MutableRunAccumulators
): number {
  const dt = SIMULATION_CONSTANTS.DT_HOURS;
  if (w.bessCapacityMWh > 0) {
    acc.bessSoc[w.id] = Math.max(
      SIMULATION_CONSTANTS.MIN_BESS_SOC,
      Math.min(
        SIMULATION_CONSTANTS.MAX_SOC,
        acc.bessSoc[w.id] - (d.bessPowerMW * dt) / w.bessCapacityMWh
      )
    );
  }
  if (w.evV2gCapacityMWh > 0) {
    acc.v2gSoc[w.id] = Math.max(
      SIMULATION_CONSTANTS.MIN_V2G_SOC,
      Math.min(
        SIMULATION_CONSTANTS.MAX_SOC,
        acc.v2gSoc[w.id] - (d.v2gPowerMW * dt) / w.evV2gCapacityMWh
      )
    );
  }
  acc.accumulatedDeferredMWh[w.id] = Math.max(
    0,
    acc.accumulatedDeferredMWh[w.id] + d.aiDeferredMW * dt
  );

  const nextIndoorC = stepIndoorTempC({
    currentIndoorTempC: acc.indoorTempC[w.id],
    ambientTempC,
    thermalTimeConstantHrs: w.thermalTimeConstantHrs,
    solarFactor,
    solarGainFactorC: w.solarGainFactorC,
    hvacCoolingRateCPerHr: w.hvacCoolingRateCPerHr,
    hvacServiceRatio: Math.min(1.35, serviceRatio + d.preCoolingBoost),
    dtHours: dt
  });
  acc.indoorTempC[w.id] = nextIndoorC;
  return nextIndoorC;
}

function stepSingleWard(
  w: UrbanWard,
  ctx: {
    tick: number;
    timeLabel: string;
    mode: 'baseline' | 'helios';
    ambientTempC: number;
    rh: number;
    solarFactor: number;
    rawMW: number;
    solarMW: number;
    d: WardDispatchDecision;
    acc: MutableRunAccumulators;
  }
): { state: WardTickState; exposedResidents: number; effectiveDemandMW: number } {
  const { tick, timeLabel, mode, ambientTempC, rh, solarFactor, rawMW, solarMW, d, acc } = ctx;
  const dt = SIMULATION_CONSTANTS.DT_HOURS;
  const effectiveDemandMW = Math.max(0, rawMW - d.aiDeferredMW);
  const servedMW = Number(Math.max(0, effectiveDemandMW - d.curtailedMW).toFixed(2));
  const serviceRatio = effectiveDemandMW > 0 ? servedMW / effectiveDemandMW : 1;
  const blackoutActive =
    d.curtailedMW > GRID_THRESHOLDS.BLACKOUT_CURTAIL_MW_MIN &&
    serviceRatio < GRID_THRESHOLDS.BLACKOUT_SERVICE_RATIO_FLOOR;

  if (blackoutActive) {
    acc.wardPeaks[w.id].blackoutMinutes += 15;
    if (w.equityPriority >= 3) acc.blackoutWardMinutes += 15;
  }

  const nextIndoorC = updateWardStorageAndTemp(w, d, serviceRatio, ambientTempC, solarFactor, acc);

  const nextWbgtC = computeWBGT(nextIndoorC, rh * THERMAL_THRESHOLDS.INDOOR_RH_FACTOR, 0);
  const heatRiskScore = computeHeatRiskScore(
    nextWbgtC,
    w.vulnerableCount / Math.max(1, w.population)
  );
  if (nextIndoorC > acc.wardPeaks[w.id].maxIndoorTempC)
    acc.wardPeaks[w.id].maxIndoorTempC = nextIndoorC;
  if (nextWbgtC > acc.wardPeaks[w.id].maxWbgtC) acc.wardPeaks[w.id].maxWbgtC = nextWbgtC;
  if (nextIndoorC > acc.peakIndoorTempC) acc.peakIndoorTempC = nextIndoorC;
  if (nextWbgtC > acc.peakWbgtC) acc.peakWbgtC = nextWbgtC;

  let exposedResidents = 0;
  if (nextWbgtC >= THERMAL_THRESHOLDS.WBGT_DANGER_THRESHOLD_C) {
    const mitigation =
      mode === 'helios' && w.hasCoolingShelter
        ? Math.min(
            THERMAL_THRESHOLDS.SHELTER_MAX_MITIGATION,
            w.shelterCapacity / Math.max(1, w.vulnerableCount)
          )
        : 0;
    exposedResidents = Math.round(
      w.vulnerableCount *
        Math.min(
          1,
          (nextWbgtC - THERMAL_THRESHOLDS.WBGT_EXPOSURE_BASE_C) /
            THERMAL_THRESHOLDS.WBGT_EXPOSURE_SPAN_C
        ) *
        (1 - mitigation)
    );
    acc.vulnerablePersonHoursAtRisk += exposedResidents * dt;
  }

  if (mode === 'helios') recordHeliosEvent(tick, timeLabel, w, d, acc);

  return {
    exposedResidents,
    effectiveDemandMW,
    state: {
      wardId: w.id,
      indoorTempC: nextIndoorC,
      wbgtC: nextWbgtC,
      heatRiskScore,
      demandMW: rawMW,
      servedMW,
      curtailedMW: d.curtailedMW,
      solarMW,
      bessPowerMW: d.bessPowerMW,
      bessSoc: Number(acc.bessSoc[w.id].toFixed(3)),
      v2gPowerMW: d.v2gPowerMW,
      v2gSoc: Number(acc.v2gSoc[w.id].toFixed(3)),
      aiDeferredMW: d.aiDeferredMW,
      blackoutActive,
      mobileCoolingDispatched: d.mobileCoolingDispatched
    }
  };
}

export function stepWardsForTick(params: {
  tick: number;
  timeLabel: string;
  mode: 'baseline' | 'helios';
  ambientTempC: number;
  rh: number;
  solarFactor: number;
  rawDemandMW: Record<string, number>;
  solarMW: Record<string, number>;
  decisions: Record<string, WardDispatchDecision>;
  acc: MutableRunAccumulators;
}): {
  wardTickStates: Record<string, WardTickState>;
  totalDemandMW: number;
  totalServedMW: number;
  totalSolarMW: number;
  totalBessDischargeMW: number;
  totalV2gDischargeMW: number;
  totalAiDeferredMW: number;
  totalCurtailedMW: number;
  vulnerableResidentsAtRisk: number;
} {
  const {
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
  } = params;
  const dt = SIMULATION_CONSTANTS.DT_HOURS;
  const wardTickStates: Record<string, WardTickState> = {};
  let totalDemandMW = 0;
  let totalServedMW = 0;
  let totalSolarMW = 0;
  let totalBessDischargeMW = 0;
  let totalV2gDischargeMW = 0;
  let totalAiDeferredMW = 0;
  let totalCurtailedMW = 0;
  let vulnerableResidentsAtRisk = 0;

  for (const w of URBAN_WARDS) {
    const d = decisions[w.id];
    const { state, exposedResidents, effectiveDemandMW } = stepSingleWard(w, {
      tick,
      timeLabel,
      mode,
      ambientTempC,
      rh,
      solarFactor,
      rawMW: rawDemandMW[w.id],
      solarMW: solarMW[w.id],
      d,
      acc
    });
    wardTickStates[w.id] = state;
    vulnerableResidentsAtRisk += exposedResidents;
    totalDemandMW += rawDemandMW[w.id];
    totalServedMW += state.servedMW;
    totalSolarMW += solarMW[w.id];
    totalBessDischargeMW += Math.max(0, d.bessPowerMW);
    totalV2gDischargeMW += Math.max(0, d.v2gPowerMW);
    totalAiDeferredMW += Math.max(0, d.aiDeferredMW);
    totalCurtailedMW += d.curtailedMW;

    acc.totalEnergyServedMWh += state.servedMW * dt;
    acc.cleanFlexibilityMWh +=
      (solarMW[w.id] +
        Math.max(0, d.bessPowerMW) +
        Math.max(0, d.v2gPowerMW) +
        Math.max(0, d.aiDeferredMW)) *
      dt;
    acc.equityWeightedServedSum += state.servedMW * w.equityPriority;
    acc.equityWeightedDemandSum += effectiveDemandMW * w.equityPriority;
  }

  return {
    wardTickStates,
    totalDemandMW,
    totalServedMW,
    totalSolarMW,
    totalBessDischargeMW,
    totalV2gDischargeMW,
    totalAiDeferredMW,
    totalCurtailedMW,
    vulnerableResidentsAtRisk
  };
}

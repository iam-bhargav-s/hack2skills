import { GRID_THRESHOLDS, SIMULATION_CONSTANTS } from './constants.js';
import {
  computeEffectiveSubstationCapacityMW,
  computeThermalSafeLoadingRatio,
  solveTieLineTransfers,
  stepTransformerTempC
} from './grid.js';
import { TRANSMISSION_LINES } from './networkData.js';
import { WardDispatchDecision } from './optimizer.js';
import {
  URBAN_SUBSTATIONS,
  WARDS_BY_SUBSTATION,
  WARDS_BY_SUBSTATION_EQUITY_DESC
} from './scenarios.js';
import type { MutableRunAccumulators } from './simulatorStep.js';
import {
  CrisisScenario,
  LineTickState,
  SimulationParameters,
  Substation,
  SubstationTickState
} from './types.js';

export function evaluateSubstationOutages(
  tick: number,
  ambientTempC: number,
  scenario: CrisisScenario,
  parameters: SimulationParameters,
  dynamicTrippedUntilTick: Record<string, number>
): {
  substationEffectiveCapMW: Record<string, number>;
  substationTripped: Record<string, boolean>;
  tripReasonMap: Record<string, string | undefined>;
} {
  const substationEffectiveCapMW: Record<string, number> = {};
  const substationTripped: Record<string, boolean> = {};
  const tripReasonMap: Record<string, string | undefined> = {};

  for (const sub of URBAN_SUBSTATIONS) {
    substationEffectiveCapMW[sub.id] = computeEffectiveSubstationCapacityMW(sub, ambientTempC);
    const forced = scenario.forcedFaults.find(
      (f) => f.substationId === sub.id && tick >= f.startTick && tick <= f.endTick
    );
    if (forced) {
      substationTripped[sub.id] = true;
      tripReasonMap[sub.id] = forced.reason;
    } else if (parameters.manualTrippedSubstations.includes(sub.id)) {
      substationTripped[sub.id] = true;
      tripReasonMap[sub.id] = 'Manual operator fault injection';
    } else if (tick <= dynamicTrippedUntilTick[sub.id]) {
      substationTripped[sub.id] = true;
      tripReasonMap[sub.id] = 'Thermal overload protection lockout';
    } else {
      substationTripped[sub.id] = false;
    }
  }
  return { substationEffectiveCapMW, substationTripped, tripReasonMap };
}

function applyFlisrReroute(
  substationTripped: Record<string, boolean>,
  reroutedSupportMW: Record<string, number>,
  decisions: Record<string, WardDispatchDecision>
): void {
  for (const sub of URBAN_SUBSTATIONS) {
    let credit = reroutedSupportMW[sub.id] ?? 0;
    if (!substationTripped[sub.id] || credit <= 0.1) continue;
    for (const w of WARDS_BY_SUBSTATION_EQUITY_DESC.get(sub.id) ?? []) {
      if (credit <= 0.05) break;
      const d = decisions[w.id];
      if (d.curtailedMW > 0) {
        const restored = Math.min(d.curtailedMW, credit);
        d.curtailedMW = Number((d.curtailedMW - restored).toFixed(2));
        credit -= restored;
      }
    }
  }
}

function updateSingleSubstation(
  sub: Substation,
  ctx: {
    tick: number;
    timeLabel: string;
    ambientTempC: number;
    finalLoad: number;
    cap: number;
    isTripped: boolean;
    tripReason?: string;
    acc: MutableRunAccumulators;
  }
): { state: SubstationTickState; stressPct: number } {
  const { tick, timeLabel, ambientTempC, finalLoad, cap, isTripped, tripReason, acc } = ctx;
  const loadingRatio = cap > 0 ? finalLoad / cap : 0;
  const nextTemp = stepTransformerTempC({
    currentTempC: acc.transformerTempC[sub.id],
    ambientTempC,
    loadingRatio,
    tripped: isTripped,
    dtHours: SIMULATION_CONSTANTS.DT_HOURS
  });
  acc.transformerTempC[sub.id] = nextTemp;

  acc.overloadStreak[sub.id] =
    !isTripped && loadingRatio > GRID_THRESHOLDS.SUBSTATION_OVERLOAD_STREAK_RATIO
      ? acc.overloadStreak[sub.id] + 1
      : Math.max(0, acc.overloadStreak[sub.id] - 1);

  const severeOverload =
    loadingRatio >= GRID_THRESHOLDS.SUBSTATION_SEVERE_OVERLOAD_RATIO &&
    acc.overloadStreak[sub.id] >= GRID_THRESHOLDS.SUBSTATION_OVERLOAD_TRIP_TICKS;

  if (!isTripped && (nextTemp >= GRID_THRESHOLDS.TRANSFORMER_TRIP_TEMP_C || severeOverload)) {
    acc.dynamicTrippedUntilTick[sub.id] = tick + GRID_THRESHOLDS.PROTECTION_LOCKOUT_TICKS;
    acc.events.push({
      tick,
      timeLabel,
      severity: 'critical',
      category: 'cascade',
      targetId: sub.id,
      message: `${sub.name} tripped on thermal overload (${nextTemp.toFixed(1)}°C, ${(loadingRatio * 100).toFixed(0)}% rated).`
    });
  }

  if (isTripped && !acc.wasTrippedPrevTick[sub.id]) {
    acc.substationTripsCount += 1;
    if (tripReason) {
      acc.events.push({
        tick,
        timeLabel,
        severity: 'warning',
        category: 'cascade',
        targetId: sub.id,
        message: `${sub.name} offline: ${tripReason}.`
      });
    }
  }
  acc.wasTrippedPrevTick[sub.id] = isTripped;

  if (loadingRatio > acc.substationPeaks[sub.id].peakLoadingRatio) {
    acc.substationPeaks[sub.id].peakLoadingRatio = Number(loadingRatio.toFixed(3));
  }
  if (nextTemp > acc.substationPeaks[sub.id].peakOilTempC) {
    acc.substationPeaks[sub.id].peakOilTempC = nextTemp;
  }

  const stressPct = Number((loadingRatio * 100).toFixed(1));
  if (stressPct > acc.peakTransformerStressPct) acc.peakTransformerStressPct = stressPct;

  return {
    stressPct,
    state: {
      substationId: sub.id,
      loadMW: Number(finalLoad.toFixed(2)),
      effectiveCapacityMW: cap,
      loadingRatio: Number(loadingRatio.toFixed(3)),
      transformerTempC: nextTemp,
      tripped: isTripped,
      tripReason
    }
  };
}

export function resolveGridTransfersAndSubstations(params: {
  tick: number;
  timeLabel: string;
  mode: 'baseline' | 'helios';
  ambientTempC: number;
  rawDemandMW: Record<string, number>;
  solarMW: Record<string, number>;
  decisions: Record<string, WardDispatchDecision>;
  substationEffectiveCapMW: Record<string, number>;
  substationTripped: Record<string, boolean>;
  tripReasonMap: Record<string, string | undefined>;
  acc: MutableRunAccumulators;
}): {
  substationTickStates: Record<string, SubstationTickState>;
  lineFlows: LineTickState[];
  maxStressThisTick: number;
} {
  const {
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
  } = params;

  const tieInputLoadMW: Record<string, number> = {};
  const maxDonorLoadingRatio: Record<string, number> = {};
  for (const sub of URBAN_SUBSTATIONS) {
    let net = 0;
    let preCurtail = 0;
    for (const w of WARDS_BY_SUBSTATION.get(sub.id) ?? []) {
      const d = decisions[w.id];
      const pre = Math.max(
        0,
        rawDemandMW[w.id] - d.aiDeferredMW - solarMW[w.id] - d.bessPowerMW - d.v2gPowerMW
      );
      preCurtail += pre;
      net += Math.max(0, pre - d.curtailedMW);
    }
    tieInputLoadMW[sub.id] = Number(
      (mode === 'helios' && substationTripped[sub.id] ? preCurtail : net).toFixed(2)
    );
    maxDonorLoadingRatio[sub.id] =
      mode === 'helios'
        ? computeThermalSafeLoadingRatio(ambientTempC, acc.transformerTempC[sub.id])
        : GRID_THRESHOLDS.SAFE_DONOR_BASELINE_RATIO;
  }

  const { assistedLoadMW, reroutedSupportMW, lineFlows } = solveTieLineTransfers({
    substations: URBAN_SUBSTATIONS,
    lines: TRANSMISSION_LINES,
    netSubstationLoadMW: tieInputLoadMW,
    effectiveCapMW: substationEffectiveCapMW,
    tripped: substationTripped,
    maxDonorLoadingRatio,
    allowAutonomousFeederReroute: mode === 'helios'
  });

  if (mode === 'helios') {
    applyFlisrReroute(substationTripped, reroutedSupportMW, decisions);
  }

  const substationTickStates: Record<string, SubstationTickState> = {};
  let maxStressThisTick = 0;
  for (const sub of URBAN_SUBSTATIONS) {
    const isTripped = substationTripped[sub.id];
    const { state, stressPct } = updateSingleSubstation(sub, {
      tick,
      timeLabel,
      ambientTempC,
      finalLoad: isTripped ? 0 : Math.max(0, assistedLoadMW[sub.id]),
      cap: substationEffectiveCapMW[sub.id],
      isTripped,
      tripReason: tripReasonMap[sub.id],
      acc
    });
    if (stressPct > maxStressThisTick) maxStressThisTick = stressPct;
    substationTickStates[sub.id] = state;
  }

  return { substationTickStates, lineFlows, maxStressThisTick };
}

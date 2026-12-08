import { dispatchBaselineSubstation } from './baselineDispatch.js';
import { GRID_THRESHOLDS, SIMULATION_CONSTANTS, THERMAL_THRESHOLDS } from './constants.js';
import { computeThermalSafeLoadingRatio } from './grid.js';
import { WARDS_BY_SUBSTATION, WARDS_BY_SUBSTATION_EQUITY_ASC } from './scenarios.js';
import { SimulationParameters, Substation, UrbanWard } from './types.js';

export interface WardDispatchDecision {
  wardId: string;
  aiDeferredMW: number;
  bessPowerMW: number;
  v2gPowerMW: number;
  curtailedMW: number;
  preCoolingBoost: number;
  mobileCoolingDispatched: boolean;
}

export interface DispatchInput {
  tick: number;
  mode: 'baseline' | 'helios';
  ambientTempC: number;
  wards: UrbanWard[];
  substations: Substation[];
  rawDemandMW: Record<string, number>;
  solarMW: Record<string, number>;
  bessSoc: Record<string, number>;
  v2gSoc: Record<string, number>;
  substationEffectiveCapMW: Record<string, number>;
  substationTransformerTempC: Record<string, number>;
  substationTripped: Record<string, boolean>;
  wardWbgtC: Record<string, number>;
  parameters: SimulationParameters;
  accumulatedDeferredMWh: Record<string, number>;
}

const DT = SIMULATION_CONSTANTS.DT_HOURS;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Number(val.toFixed(2));
}

function getMinProtectedShare(w: UrbanWard): number {
  if (w.zoneType === 'hospital_hub') return GRID_THRESHOLDS.HOSPITAL_PROTECTED_SHARE;
  if (w.equityPriority === 5) return GRID_THRESHOLDS.P5_PROTECTED_SHARE;
  if (w.equityPriority === 4) return GRID_THRESHOLDS.P4_PROTECTED_SHARE;
  return GRID_THRESHOLDS.DEFAULT_PROTECTED_SHARE;
}

function applyMorningRecovery(
  subWards: readonly UrbanWard[],
  hour: number,
  headroomInit: number,
  v2gParticipation: number,
  input: DispatchInput,
  decisions: Record<string, WardDispatchDecision>
): void {
  const { bessSoc, v2gSoc, accumulatedDeferredMWh } = input;
  let headroom = headroomInit;

  for (const w of subWards) {
    if (headroom <= 0.5) break;
    if (hour >= 9.0 && hour <= 12.0 && w.equityPriority >= 4 && headroom > 1.5) {
      decisions[w.id].preCoolingBoost = 0.25;
      headroom -= 1.2;
    }
    if (accumulatedDeferredMWh[w.id] > 0.1) {
      const paybackMW = Math.min(
        headroom * 0.45,
        w.deferrableLoadMW * 0.45,
        accumulatedDeferredMWh[w.id] / DT
      );
      decisions[w.id].aiDeferredMW = round2(-paybackMW);
      headroom -= paybackMW;
    }
    if (bessSoc[w.id] < 0.96 && headroom > 0.5) {
      const chargeMW = Math.min(
        headroom * 0.5,
        w.bessMaxPowerMW * 0.7,
        ((0.96 - bessSoc[w.id]) * w.bessCapacityMWh) / DT
      );
      decisions[w.id].bessPowerMW = round2(-chargeMW);
      headroom -= chargeMW;
    }
    if (v2gSoc[w.id] < 0.9 && v2gParticipation > 0 && headroom > 0.5) {
      const capMW = ((0.9 - v2gSoc[w.id]) * w.evV2gCapacityMWh * v2gParticipation) / DT;
      const chargeMW = Math.min(headroom * 0.4, w.evV2gMaxPowerMW * v2gParticipation * 0.55, capMW);
      decisions[w.id].v2gPowerMW = round2(-chargeMW);
      headroom -= chargeMW;
    }
  }
}

function applyCleanFlexLayers(
  subWardsAsc: readonly UrbanWard[],
  neededInit: number,
  caps: { ai: number; bessFloor: number; v2gFloor: number; v2gShare: number },
  input: DispatchInput,
  decisions: Record<string, WardDispatchDecision>
): number {
  const { rawDemandMW, bessSoc, v2gSoc } = input;
  let needed = neededInit;

  for (const w of subWardsAsc) {
    if (needed <= 0.1) break;
    const deferMW = Math.min(needed, w.deferrableLoadMW * caps.ai, rawDemandMW[w.id] * 0.65);
    if (deferMW > 0.1) {
      decisions[w.id].aiDeferredMW = round2(deferMW);
      needed -= deferMW;
    }
  }
  for (const w of subWardsAsc) {
    if (needed <= 0.1) break;
    const avail = Math.max(0, bessSoc[w.id] - caps.bessFloor);
    const discharge = Math.min(needed, w.bessMaxPowerMW, (avail * w.bessCapacityMWh) / DT);
    if (discharge > 0.1) {
      decisions[w.id].bessPowerMW = round2(discharge);
      needed -= discharge;
    }
  }
  if (caps.v2gShare > 0) {
    for (const w of subWardsAsc) {
      if (needed <= 0.1) break;
      const avail = Math.max(0, v2gSoc[w.id] - caps.v2gFloor);
      const maxMW = (avail * w.evV2gCapacityMWh * caps.v2gShare) / DT;
      const discharge = Math.min(needed, w.evV2gMaxPowerMW * caps.v2gShare, maxMW);
      if (discharge > 0.1) {
        decisions[w.id].v2gPowerMW = round2(discharge);
        needed -= discharge;
      }
    }
  }

  return needed;
}

function applyEquityCurtailment(
  subWardsAsc: readonly UrbanWard[],
  isTripped: boolean,
  neededInit: number,
  equityWeight: number,
  input: DispatchInput,
  decisions: Record<string, WardDispatchDecision>
): void {
  const { rawDemandMW, solarMW } = input;
  let needed = neededInit;

  for (const w of subWardsAsc) {
    if (needed <= 0.1) break;
    const d = decisions[w.id];
    const remaining = Math.max(
      0,
      rawDemandMW[w.id] - d.aiDeferredMW - solarMW[w.id] - d.bessPowerMW - d.v2gPowerMW
    );
    const sheddableMW = Math.max(0, remaining * (1 - getMinProtectedShare(w) * equityWeight));
    const shedMW = Math.min(needed, sheddableMW);
    if (shedMW > 0.05) {
      d.curtailedMW = round2(shedMW);
      needed -= shedMW;
    }
  }

  if (isTripped || needed <= 0.2) return;
  for (const w of subWardsAsc) {
    if (needed <= 0.2) break;
    if (w.zoneType === 'hospital_hub') continue;
    const d = decisions[w.id];
    const remaining = Math.max(
      0,
      rawDemandMW[w.id] -
        d.aiDeferredMW -
        solarMW[w.id] -
        d.bessPowerMW -
        d.v2gPowerMW -
        d.curtailedMW
    );
    const extraShed = Math.min(needed, remaining);
    if (extraShed > 0.05) {
      d.curtailedMW = round2(d.curtailedMW + extraShed);
      needed -= extraShed;
    }
  }
}

function dispatchHeliosSubstation(
  sub: Substation,
  hour: number,
  caps: { ai: number; bessFloor: number; v2gFloor: number; v2gShare: number },
  input: DispatchInput,
  decisions: Record<string, WardDispatchDecision>
): number {
  const {
    ambientTempC,
    rawDemandMW,
    solarMW,
    substationEffectiveCapMW,
    substationTransformerTempC,
    substationTripped,
    parameters
  } = input;
  const subWardsAsc = WARDS_BY_SUBSTATION_EQUITY_ASC.get(sub.id) ?? [];
  const isTripped = substationTripped[sub.id];
  const cap = isTripped ? 0 : substationEffectiveCapMW[sub.id];
  const safeRatio = computeThermalSafeLoadingRatio(
    ambientTempC,
    substationTransformerTempC[sub.id] ?? 65
  );
  const safeTargetMW = isTripped ? 0 : cap * safeRatio;

  let subNetLoad = 0;
  for (const w of subWardsAsc) {
    subNetLoad += Math.max(0, rawDemandMW[w.id] - solarMW[w.id]);
  }

  const isRecoveryWindow = hour < 12.0 || hour >= 22.0;
  if (!isTripped && isRecoveryWindow && subNetLoad < cap * Math.min(0.74, safeRatio - 0.08)) {
    applyMorningRecovery(
      subWardsAsc,
      hour,
      cap * Math.min(0.78, safeRatio - 0.04) - subNetLoad,
      caps.v2gShare,
      input,
      decisions
    );
  }

  let peakerMW = 0;
  if (subNetLoad > safeTargetMW) {
    let needed = applyCleanFlexLayers(
      subWardsAsc,
      subNetLoad - safeTargetMW,
      caps,
      input,
      decisions
    );
    if (!isTripped && needed > 0.5) {
      peakerMW = Math.min(GRID_THRESHOLDS.EMERGENCY_PEAKER_CAP_MW, needed);
      needed -= peakerMW;
    }
    if (needed > 0.1) {
      applyEquityCurtailment(
        subWardsAsc,
        isTripped,
        needed,
        parameters.equityProtectionWeight,
        input,
        decisions
      );
    }
  }
  return peakerMW;
}

/**
 * Computes per-ward DER + AI deferral + equity curtailment decisions for one 15-min tick.
 */
export function computeTickDispatch(input: DispatchInput): {
  decisions: Record<string, WardDispatchDecision>;
  dieselPeakerMW: number;
} {
  const { tick, mode, wards, substations, wardWbgtC, parameters } = input;
  const hour = (tick * 15) / 60;
  const decisions: Record<string, WardDispatchDecision> = {};

  for (const w of wards) {
    const needsMobileCooling =
      mode === 'helios' &&
      wardWbgtC[w.id] >= THERMAL_THRESHOLDS.WBGT_MOBILE_DISPATCH_C &&
      w.vulnerableCount > THERMAL_THRESHOLDS.MOBILE_DISPATCH_MIN_VULNERABLE;
    decisions[w.id] = {
      wardId: w.id,
      aiDeferredMW: 0,
      bessPowerMW: 0,
      v2gPowerMW: 0,
      curtailedMW: 0,
      preCoolingBoost: 0,
      mobileCoolingDispatched: needsMobileCooling
    };
  }

  let dieselPeakerMW = 0;
  if (mode === 'baseline') {
    for (const sub of substations) {
      dieselPeakerMW += dispatchBaselineSubstation(
        sub,
        WARDS_BY_SUBSTATION.get(sub.id) ?? [],
        input,
        decisions
      );
    }
    return { decisions, dieselPeakerMW: round2(dieselPeakerMW) };
  }

  const caps = {
    ai: clamp(parameters.aiDeferralCapPct / 100, 0, 0.95),
    bessFloor: clamp(parameters.bessReservePct / 100, 0.05, 0.4),
    v2gFloor: clamp(parameters.v2gMinSocPct / 100, 0.15, 0.5),
    v2gShare: clamp(parameters.v2gParticipationPct / 100, 0, 1)
  };
  for (const sub of substations) {
    dieselPeakerMW += dispatchHeliosSubstation(sub, hour, caps, input, decisions);
  }
  return { decisions, dieselPeakerMW: round2(dieselPeakerMW) };
}

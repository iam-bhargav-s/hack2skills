import { computeThermalSafeLoadingRatio } from './grid.js';
import { WARDS_BY_SUBSTATION, WARDS_BY_SUBSTATION_EQUITY_ASC } from './scenarios.js';
import { SimulationParameters, Substation, UrbanWard } from './types.js';

export interface WardDispatchDecision {
  wardId: string;
  aiDeferredMW: number;
  bessPowerMW: number; // + discharge, - charge
  v2gPowerMW: number; // + discharge, - charge
  curtailedMW: number;
  preCoolingBoost: number; // 0..0.35 extra HVAC thermal mass pre-cooling during morning solar surplus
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

const DT_HOURS = 0.25;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Number(val.toFixed(2));
}

/**
 * Passive legacy grid dispatch: emergency local BESS on trip + pro-rata blackout shedding.
 */
function dispatchBaselineSubstation(
  sub: Substation,
  subWards: readonly UrbanWard[],
  input: DispatchInput,
  decisions: Record<string, WardDispatchDecision>
): number {
  const { rawDemandMW, solarMW, bessSoc, substationEffectiveCapMW, substationTripped } = input;
  const isTripped = substationTripped[sub.id];
  const cap = isTripped ? 0 : substationEffectiveCapMW[sub.id];

  let netLoad = 0;
  for (const w of subWards) {
    let bessDischarge = 0;
    if (isTripped && bessSoc[w.id] > 0.15) {
      const maxEnergyMW = ((bessSoc[w.id] - 0.15) * w.bessCapacityMWh) / DT_HOURS;
      bessDischarge = Math.min(
        w.bessMaxPowerMW * 0.45,
        maxEnergyMW,
        Math.max(0, rawDemandMW[w.id] - solarMW[w.id])
      );
    }
    decisions[w.id].bessPowerMW = round2(bessDischarge);
    netLoad += Math.max(0, rawDemandMW[w.id] - solarMW[w.id] - bessDischarge);
  }

  let dieselPeakerMW = 0;
  if (!isTripped && netLoad > cap) {
    dieselPeakerMW = Math.min(18, netLoad - cap);
    netLoad -= dieselPeakerMW;
  }

  const allowable = isTripped ? 0 : cap * 1.02;
  if (netLoad > allowable && netLoad > 0) {
    const deficit = netLoad - allowable;
    for (const w of subWards) {
      const wardNet = Math.max(
        0,
        rawDemandMW[w.id] - solarMW[w.id] - decisions[w.id].bessPowerMW
      );
      const share = wardNet / netLoad;
      decisions[w.id].curtailedMW = round2(Math.min(wardNet, deficit * share));
    }
  }

  return dieselPeakerMW;
}

/**
 * Charges BESS/V2G, pre-cools Priority 4-5 buildings, and recovers deferred AI batch loads
 * during low-stress morning solar or overnight windows.
 */
function applyMorningRecoveryAndPreCooling(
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
        accumulatedDeferredMWh[w.id] / DT_HOURS
      );
      decisions[w.id].aiDeferredMW = round2(-paybackMW);
      headroom -= paybackMW;
    }

    if (bessSoc[w.id] < 0.96 && headroom > 0.5) {
      const chargeLimit = ((0.96 - bessSoc[w.id]) * w.bessCapacityMWh) / DT_HOURS;
      const chargeMW = Math.min(headroom * 0.5, w.bessMaxPowerMW * 0.7, chargeLimit);
      decisions[w.id].bessPowerMW = round2(-chargeMW);
      headroom -= chargeMW;
    }

    if (v2gSoc[w.id] < 0.9 && v2gParticipation > 0 && headroom > 0.5) {
      const chargeLimit =
        ((0.9 - v2gSoc[w.id]) * w.evV2gCapacityMWh * v2gParticipation) / DT_HOURS;
      const chargeMW = Math.min(
        headroom * 0.4,
        w.evV2gMaxPowerMW * v2gParticipation * 0.55,
        chargeLimit
      );
      decisions[w.id].v2gPowerMW = round2(-chargeMW);
      headroom -= chargeMW;
    }
  }
}

/**
 * Executes clean peak-shaving layers: AI deferral -> BESS discharge -> EV V2G discharge.
 */
function applyCleanFlexLayers(
  subWardsAsc: readonly UrbanWard[],
  neededInit: number,
  aiDeferralCap: number,
  bessReserveFloor: number,
  v2gMinSoc: number,
  v2gParticipation: number,
  input: DispatchInput,
  decisions: Record<string, WardDispatchDecision>
): number {
  const { rawDemandMW, bessSoc, v2gSoc } = input;
  let needed = neededInit;

  // Layer A: AI Batch & Deferrable Compute Shifting
  for (const w of subWardsAsc) {
    if (needed <= 0.1) break;
    const maxDefer = Math.min(w.deferrableLoadMW * aiDeferralCap, rawDemandMW[w.id] * 0.65);
    const deferMW = Math.min(needed, maxDefer);
    if (deferMW > 0.1) {
      decisions[w.id].aiDeferredMW = round2(deferMW);
      needed -= deferMW;
    }
  }

  // Layer B: Community BESS Discharge
  if (needed > 0.1) {
    for (const w of subWardsAsc) {
      if (needed <= 0.1) break;
      const availSoc = Math.max(0, bessSoc[w.id] - bessReserveFloor);
      const maxBessMW = Math.min(w.bessMaxPowerMW, (availSoc * w.bessCapacityMWh) / DT_HOURS);
      const dischargeMW = Math.min(needed, maxBessMW);
      if (dischargeMW > 0.1) {
        decisions[w.id].bessPowerMW = round2(dischargeMW);
        needed -= dischargeMW;
      }
    }
  }

  // Layer C: Bidirectional EV V2G Fleet Discharge
  if (needed > 0.1 && v2gParticipation > 0) {
    for (const w of subWardsAsc) {
      if (needed <= 0.1) break;
      const availV2gSoc = Math.max(0, v2gSoc[w.id] - v2gMinSoc);
      const maxV2gMW = Math.min(
        w.evV2gMaxPowerMW * v2gParticipation,
        (availV2gSoc * w.evV2gCapacityMWh * v2gParticipation) / DT_HOURS
      );
      const dischargeMW = Math.min(needed, maxV2gMW);
      if (dischargeMW > 0.1) {
        decisions[w.id].v2gPowerMW = round2(dischargeMW);
        needed -= dischargeMW;
      }
    }
  }

  return needed;
}

/**
 * Shields Priority 5/4 critical wards and applies residual curtailment to protect transformer stability.
 */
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
    const minProtectedShare =
      w.zoneType === 'hospital_hub'
        ? 0.92
        : w.equityPriority === 5
          ? 0.72
          : w.equityPriority === 4
            ? 0.55
            : 0.15;
    const sheddableMW = Math.max(0, remaining * (1 - minProtectedShare * equityWeight));
    const shedMW = Math.min(needed, sheddableMW);
    if (shedMW > 0.05) {
      d.curtailedMW = round2(shedMW);
      needed -= shedMW;
    }
  }

  // Prevent catastrophic transformer trip on online substations by trimming residual non-hospital load
  if (!isTripped && needed > 0.2) {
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
}

/**
 * Computes per-ward DER + AI deferral + equity curtailment decisions for one 15-min tick.
 */
export function computeTickDispatch(input: DispatchInput): {
  decisions: Record<string, WardDispatchDecision>;
  dieselPeakerMW: number;
} {
  const {
    tick,
    mode,
    ambientTempC,
    wards,
    substations,
    rawDemandMW,
    solarMW,
    substationEffectiveCapMW,
    substationTransformerTempC,
    substationTripped,
    wardWbgtC,
    parameters
  } = input;

  const hour = (tick * 15) / 60;
  const decisions: Record<string, WardDispatchDecision> = {};

  for (const w of wards) {
    decisions[w.id] = {
      wardId: w.id,
      aiDeferredMW: 0,
      bessPowerMW: 0,
      v2gPowerMW: 0,
      curtailedMW: 0,
      preCoolingBoost: 0,
      mobileCoolingDispatched:
        mode === 'helios' && wardWbgtC[w.id] >= 29.0 && w.vulnerableCount > 1000
    };
  }

  let dieselPeakerMW = 0;

  if (mode === 'baseline') {
    for (const sub of substations) {
      const subWards = WARDS_BY_SUBSTATION.get(sub.id) ?? [];
      dieselPeakerMW += dispatchBaselineSubstation(sub, subWards, input, decisions);
    }
    return { decisions, dieselPeakerMW: round2(dieselPeakerMW) };
  }

  const bessReserveFloor = clamp(parameters.bessReservePct / 100, 0.05, 0.4);
  const v2gMinSoc = clamp(parameters.v2gMinSocPct / 100, 0.15, 0.5);
  const v2gParticipation = clamp(parameters.v2gParticipationPct / 100, 0, 1);
  const aiDeferralCap = clamp(parameters.aiDeferralCapPct / 100, 0, 0.95);
  const isRecoveryWindow = hour < 12.0 || hour >= 22.0;

  for (const sub of substations) {
    const subWardsAsc = WARDS_BY_SUBSTATION_EQUITY_ASC.get(sub.id) ?? [];
    const isTripped = substationTripped[sub.id];
    const cap = isTripped ? 0 : substationEffectiveCapMW[sub.id];
    const thermalSafeRatio = computeThermalSafeLoadingRatio(
      ambientTempC,
      substationTransformerTempC[sub.id] ?? 65
    );
    const safeTargetMW = isTripped ? 0 : cap * thermalSafeRatio;

    let subNetLoad = 0;
    for (const w of subWardsAsc) {
      subNetLoad += Math.max(0, rawDemandMW[w.id] - solarMW[w.id]);
    }

    if (!isTripped && subNetLoad < cap * Math.min(0.74, thermalSafeRatio - 0.08) && isRecoveryWindow) {
      const headroom = cap * Math.min(0.78, thermalSafeRatio - 0.04) - subNetLoad;
      applyMorningRecoveryAndPreCooling(
        subWardsAsc,
        hour,
        headroom,
        v2gParticipation,
        input,
        decisions
      );
    }

    if (subNetLoad > safeTargetMW) {
      let neededReliefMW = applyCleanFlexLayers(
        subWardsAsc,
        subNetLoad - safeTargetMW,
        aiDeferralCap,
        bessReserveFloor,
        v2gMinSoc,
        v2gParticipation,
        input,
        decisions
      );

      if (!isTripped && neededReliefMW > 0.5) {
        const emergencyPeaker = Math.min(8, neededReliefMW);
        dieselPeakerMW += emergencyPeaker;
        neededReliefMW -= emergencyPeaker;
      }

      if (neededReliefMW > 0.1) {
        applyEquityCurtailment(
          subWardsAsc,
          isTripped,
          neededReliefMW,
          parameters.equityProtectionWeight,
          input,
          decisions
        );
      }
    }
  }

  return { decisions, dieselPeakerMW: round2(dieselPeakerMW) };
}

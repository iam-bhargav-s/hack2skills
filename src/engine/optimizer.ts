import { computeThermalSafeLoadingRatio } from './grid.js';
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

/**
 * Computes per-ward DER + AI deferral + equity curtailment decisions for one 15-min tick.
 *
 * Baseline Mode:
 * - Passive solar self-consumption only; no AI load shifting, no coordinated V2G,
 *   reactive pro-rata load shedding when substation trips or exceeds 104% capacity.
 *
 * HeliosMesh Autonomous Mode:
 * - Coordinates 4 layers ahead of thermal transformer stress:
 *   1. AI Batch/Deferrable Compute Shifting (prioritizes peak 12:30-21:30 relief, recovers overnight)
 *   2. Community BESS morning solar pre-charge + peak/island discharge
 *   3. Bidirectional EV V2G fleet dispatch respecting driver min-SoC floor
 *   4. Equity-weighted residual load triage (protects Priority 5 Hospitals & Priority 4-5 Vulnerable Housing)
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
    bessSoc,
    v2gSoc,
    substationEffectiveCapMW,
    substationTransformerTempC,
    substationTripped,
    wardWbgtC,
    parameters,
    accumulatedDeferredMWh
  } = input;

  const dtHours = 0.25;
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
      mobileCoolingDispatched: mode === 'helios' && wardWbgtC[w.id] >= 29.0 && w.vulnerableCount > 1000
    };
  }

  let dieselPeakerMW = 0;

  if (mode === 'baseline') {
    // Passive BESS: only discharges blindly if its own substation tripped
    for (const sub of substations) {
      const subWards = wards.filter((w) => w.substationId === sub.id);
      const isTripped = substationTripped[sub.id];
      const cap = isTripped ? 0 : substationEffectiveCapMW[sub.id];

      let netLoad = 0;
      for (const w of subWards) {
        let bessDischarge = 0;
        if (isTripped && bessSoc[w.id] > 0.15) {
          const maxEnergyMW = ((bessSoc[w.id] - 0.15) * w.bessCapacityMWh) / dtHours;
          bessDischarge = Math.min(w.bessMaxPowerMW * 0.45, maxEnergyMW, Math.max(0, rawDemandMW[w.id] - solarMW[w.id]));
        }
        decisions[w.id].bessPowerMW = Number(bessDischarge.toFixed(2));
        netLoad += Math.max(0, rawDemandMW[w.id] - solarMW[w.id] - bessDischarge);
      }

      // Passive diesel peaker tries to cover up to 18 MW per substation if online and stressed
      if (!isTripped && netLoad > cap) {
        const peaker = Math.min(18, netLoad - cap);
        dieselPeakerMW += peaker;
        netLoad -= peaker;
      }

      // Uncoordinated pro-rata blackout shedding when overloaded or tripped
      const allowable = isTripped ? 0 : cap * 1.02;
      if (netLoad > allowable && netLoad > 0) {
        const deficit = netLoad - allowable;
        for (const w of subWards) {
          const wardNet = Math.max(0, rawDemandMW[w.id] - solarMW[w.id] - decisions[w.id].bessPowerMW);
          const share = wardNet / netLoad;
          decisions[w.id].curtailedMW = Number(Math.min(wardNet, deficit * share).toFixed(2));
        }
      }
    }

    return { decisions, dieselPeakerMW: Number(dieselPeakerMW.toFixed(2)) };
  }

  // ===== HELIOSMESH AUTONOMOUS CO-OPTIMIZATION =====
  const bessReserveFloor = Math.max(0.05, Math.min(0.4, parameters.bessReservePct / 100));
  const v2gMinSoc = Math.max(0.15, Math.min(0.5, parameters.v2gMinSocPct / 100));
  const v2gParticipation = Math.max(0, Math.min(1, parameters.v2gParticipationPct / 100));
  const aiDeferralCap = Math.max(0, Math.min(0.95, parameters.aiDeferralCapPct / 100));

  for (const sub of substations) {
    const subWards = wards.filter((w) => w.substationId === sub.id);
    const isTripped = substationTripped[sub.id];
    const cap = isTripped ? 0 : substationEffectiveCapMW[sub.id];
    // Dynamic thermal headroom guard: lowers safe MW ceiling as ambient & oil temperature climb
    const thermalSafeRatio = computeThermalSafeLoadingRatio(
      ambientTempC,
      substationTransformerTempC[sub.id] ?? 65
    );
    const safeTargetMW = isTripped ? 0 : cap * thermalSafeRatio;

    // 1. Check raw substation net load
    let subNetLoad = subWards.reduce(
      (acc, w) => acc + Math.max(0, rawDemandMW[w.id] - solarMW[w.id]),
      0
    );

    // Morning solar surplus window (07:30 - 12:30): pre-charge BESS & V2G, pre-cool vulnerable buildings, recover deferred AI work
    const isRecoveryWindow = hour < 12.0 || hour >= 22.0;

    if (!isTripped && subNetLoad < cap * Math.min(0.74, thermalSafeRatio - 0.08) && isRecoveryWindow) {
      let headroom = cap * Math.min(0.78, thermalSafeRatio - 0.04) - subNetLoad;
      for (const w of subWards) {
        if (headroom <= 0.5) break;
        // Solar thermal pre-cooling for high-priority residential/hospital thermal mass (09:00-12:00)
        if (hour >= 9.0 && hour <= 12.0 && w.equityPriority >= 4 && headroom > 1.5) {
          decisions[w.id].preCoolingBoost = 0.25;
          headroom -= 1.2;
        }
        // Recover deferred AI workload cleanly overnight/morning
        if (accumulatedDeferredMWh[w.id] > 0.1) {
          const paybackMW = Math.min(headroom * 0.45, w.deferrableLoadMW * 0.45, accumulatedDeferredMWh[w.id] / dtHours);
          decisions[w.id].aiDeferredMW = Number((-paybackMW).toFixed(2));
          headroom -= paybackMW;
        }
        // Charge community BESS up to 96%
        if (bessSoc[w.id] < 0.96 && headroom > 0.5) {
          const chargeLimit = ((0.96 - bessSoc[w.id]) * w.bessCapacityMWh) / dtHours;
          const chargeMW = Math.min(headroom * 0.5, w.bessMaxPowerMW * 0.7, chargeLimit);
          decisions[w.id].bessPowerMW = Number((-chargeMW).toFixed(2));
          headroom -= chargeMW;
        }
        // Top up EV V2G fleet up to 90%
        if (v2gSoc[w.id] < 0.90 && v2gParticipation > 0 && headroom > 0.5) {
          const chargeLimit = ((0.90 - v2gSoc[w.id]) * w.evV2gCapacityMWh * v2gParticipation) / dtHours;
          const chargeMW = Math.min(headroom * 0.4, w.evV2gMaxPowerMW * v2gParticipation * 0.55, chargeLimit);
          decisions[w.id].v2gPowerMW = Number((-chargeMW).toFixed(2));
          headroom -= chargeMW;
        }
      }
    }

    // 2. Peak-Shaving / Islanding Relief when subNetLoad > safeTargetMW
    if (subNetLoad > safeTargetMW) {
      let neededReliefMW = subNetLoad - safeTargetMW;

      // Layer A: AI Compute & Deferrable Batch Shifting
      const sortedForDeferral = [...subWards].sort((a, b) => a.equityPriority - b.equityPriority);
      for (const w of sortedForDeferral) {
        if (neededReliefMW <= 0.1) break;
        const maxDefer = Math.min(w.deferrableLoadMW * aiDeferralCap, rawDemandMW[w.id] * 0.65);
        const deferMW = Math.min(neededReliefMW, maxDefer);
        if (deferMW > 0.1) {
          decisions[w.id].aiDeferredMW = Number(deferMW.toFixed(2));
          neededReliefMW -= deferMW;
        }
      }

      // Layer B: Community BESS Autonomous Discharge
      if (neededReliefMW > 0.1) {
        for (const w of subWards) {
          if (neededReliefMW <= 0.1) break;
          const availSoc = Math.max(0, bessSoc[w.id] - bessReserveFloor);
          const maxBessMW = Math.min(w.bessMaxPowerMW, (availSoc * w.bessCapacityMWh) / dtHours);
          const dischargeMW = Math.min(neededReliefMW, maxBessMW);
          if (dischargeMW > 0.1) {
            decisions[w.id].bessPowerMW = Number(dischargeMW.toFixed(2));
            neededReliefMW -= dischargeMW;
          }
        }
      }

      // Layer C: Bidirectional EV V2G Fleet Discharge (respects min-SoC floor)
      if (neededReliefMW > 0.1 && v2gParticipation > 0) {
        for (const w of subWards) {
          if (neededReliefMW <= 0.1) break;
          const availV2gSoc = Math.max(0, v2gSoc[w.id] - v2gMinSoc);
          const maxV2gMW = Math.min(
            w.evV2gMaxPowerMW * v2gParticipation,
            (availV2gSoc * w.evV2gCapacityMWh * v2gParticipation) / dtHours
          );
          const dischargeMW = Math.min(neededReliefMW, maxV2gMW);
          if (dischargeMW > 0.1) {
            decisions[w.id].v2gPowerMW = Number(dischargeMW.toFixed(2));
            neededReliefMW -= dischargeMW;
          }
        }
      }

      // Layer D: Emergency clean reserve / minimal peaker only when tripped or extreme deficit
      if (!isTripped && neededReliefMW > 0.5) {
        const emergencyPeaker = Math.min(8, neededReliefMW);
        dieselPeakerMW += emergencyPeaker;
        neededReliefMW -= emergencyPeaker;
      }

      // Layer E: Equity-Weighted Residual Curtailment (protect Priority 5 & 4 human-life wards!)
      if (neededReliefMW > 0.1) {
        const equitySorted = [...subWards].sort((a, b) => {
          // Lower equityPriority sheds first; if weight is low, blend with load size
          const scoreA = a.equityPriority * parameters.equityProtectionWeight;
          const scoreB = b.equityPriority * parameters.equityProtectionWeight;
          return scoreA - scoreB;
        });

        for (const w of equitySorted) {
          if (neededReliefMW <= 0.1) break;
          const wardNetRemaining = Math.max(
            0,
            rawDemandMW[w.id] -
              decisions[w.id].aiDeferredMW -
              solarMW[w.id] -
              decisions[w.id].bessPowerMW -
              decisions[w.id].v2gPowerMW
          );
          // Protect critical clinical life-safety floor on hospitals (at least 92% served even in N-2 islanding)
          const minProtectedShare =
            w.zoneType === 'hospital_hub'
              ? 0.92
              : w.equityPriority === 5
                ? 0.72
                : w.equityPriority === 4
                  ? 0.55
                  : 0.15;
          const sheddableMW = Math.max(0, wardNetRemaining * (1 - minProtectedShare * parameters.equityProtectionWeight));
          const shedMW = Math.min(neededReliefMW, sheddableMW);
          if (shedMW > 0.05) {
            decisions[w.id].curtailedMW = Number(shedMW.toFixed(2));
            neededReliefMW -= shedMW;
          }
        }

        // Second pass for online substations: prevent catastrophic transformer thermal trip by trimming remaining non-hospital loads
        if (!isTripped && neededReliefMW > 0.2) {
          for (const w of equitySorted) {
            if (neededReliefMW <= 0.2) break;
            if (w.zoneType === 'hospital_hub') continue;
            const d = decisions[w.id];
            const remaining = Math.max(
              0,
              rawDemandMW[w.id] - d.aiDeferredMW - solarMW[w.id] - d.bessPowerMW - d.v2gPowerMW - d.curtailedMW
            );
            const extraShed = Math.min(neededReliefMW, remaining);
            if (extraShed > 0.05) {
              d.curtailedMW = Number((d.curtailedMW + extraShed).toFixed(2));
              neededReliefMW -= extraShed;
            }
          }
        }
      }
    }
  }

  return { decisions, dieselPeakerMW: Number(dieselPeakerMW.toFixed(2)) };
}

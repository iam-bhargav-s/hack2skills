import { GRID_THRESHOLDS, SIMULATION_CONSTANTS } from './constants.js';
import type { DispatchInput, WardDispatchDecision } from './optimizer.js';
import { Substation, UrbanWard } from './types.js';

function round2(val: number): number {
  return Number(val.toFixed(2));
}

/**
 * Passive legacy grid dispatch: emergency local BESS on trip + pro-rata blackout shedding.
 */
export function dispatchBaselineSubstation(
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
      const maxEnergyMW =
        ((bessSoc[w.id] - 0.15) * w.bessCapacityMWh) / SIMULATION_CONSTANTS.DT_HOURS;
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
    dieselPeakerMW = Math.min(GRID_THRESHOLDS.BASELINE_PEAKER_CAP_MW, netLoad - cap);
    netLoad -= dieselPeakerMW;
  }

  const allowable = isTripped ? 0 : cap * 1.02;
  if (netLoad > allowable && netLoad > 0) {
    const deficit = netLoad - allowable;
    for (const w of subWards) {
      const wardNet = Math.max(0, rawDemandMW[w.id] - solarMW[w.id] - decisions[w.id].bessPowerMW);
      decisions[w.id].curtailedMW = round2(Math.min(wardNet, deficit * (wardNet / netLoad)));
    }
  }

  return dieselPeakerMW;
}

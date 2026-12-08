import { Substation, TransmissionLine, UrbanWard } from './types.js';

/**
 * Computes normalized base diurnal demand multiplier (0..1.35) for a ward at tick (0..95).
 */
export function computeWardDiurnalFactor(ward: UrbanWard, tick: number): number {
  const hour = (tick * 15) / 60;

  switch (ward.zoneType) {
    case 'ai_datacenter': {
      // High continuous load with afternoon inference surge
      const wave = 0.9 + 0.25 * Math.sin(((hour - 9) / 24) * Math.PI * 2);
      return Number(Math.max(0.78, wave).toFixed(3));
    }
    case 'commercial_cbd': {
      // Peaks 09:00 - 18:30
      if (hour >= 8 && hour <= 19) {
        return Number((0.92 + 0.24 * Math.sin(((hour - 8) / 11) * Math.PI)).toFixed(3));
      }
      return 0.48;
    }
    case 'hospital_hub': {
      // Steady 24/7 critical clinical load with daytime clinic bump
      return Number((0.88 + 0.14 * Math.max(0, Math.sin(((hour - 7) / 14) * Math.PI))).toFixed(3));
    }
    case 'elderly_residential':
    case 'dense_housing': {
      // Morning bump + steep afternoon/evening residential cooling peak
      const morning = 0.15 * Math.exp(-Math.pow((hour - 8.5) / 2.2, 2));
      const evening = 0.42 * Math.exp(-Math.pow((hour - 18.5) / 3.8, 2));
      return Number((0.62 + morning + evening).toFixed(3));
    }
    case 'industrial_transit': {
      // Fleet charging overnight + daytime transit power
      const transit = 0.28 * Math.sin(((hour - 6) / 15) * Math.PI);
      const nightDepot = hour < 5 || hour > 22 ? 0.22 : 0;
      return Number(Math.max(0.6, 0.72 + Math.max(0, transit) + nightDepot).toFixed(3));
    }
  }
}

/**
 * Computes raw electrical demand (MW) for a ward at a given ambient temperature & AI spike.
 */
export function computeWardRawDemandMW(params: {
  ward: UrbanWard;
  tick: number;
  ambientTempC: number;
  aiComputeSpikeMultiplier: number;
}): number {
  const { ward, tick, ambientTempC, aiComputeSpikeMultiplier } = params;
  const diurnal = computeWardDiurnalFactor(ward, tick);
  const coolingDeltaC = Math.max(0, ambientTempC - 24.5);
  const hvacMW = coolingDeltaC * ward.hvacSensitivityMWPerC;

  let baseMW = ward.baseLoadMW * diurnal;
  if (ward.zoneType === 'ai_datacenter') {
    const hour = (tick * 15) / 60;
    const spikeActive = hour >= 12.5 && hour <= 21.0;
    const mult = spikeActive ? aiComputeSpikeMultiplier : 1 + (aiComputeSpikeMultiplier - 1) * 0.35;
    baseMW *= mult;
  }

  return Number((baseMW + hvacMW).toFixed(2));
}

/**
 * IEEE C57.91 inspired ambient temperature derating for substation transformer capacity.
 * Above 30C ambient, oil-immersed transformers lose ~0.75% continuous thermal rating per 1C.
 */
export function computeEffectiveSubstationCapacityMW(
  substation: Substation,
  ambientTempC: number
): number {
  const excessC = Math.max(0, ambientTempC - 30);
  const derateFactor = Math.max(0.74, 1 - excessC * 0.0075);
  return Number((substation.capacityMW * derateFactor).toFixed(2));
}

/**
 * Steps transformer hot-spot oil/winding temperature (C) over 0.25h.
 */
export function stepTransformerTempC(params: {
  currentTempC: number;
  ambientTempC: number;
  loadingRatio: number;
  tripped: boolean;
  dtHours: number;
}): number {
  const { currentTempC, ambientTempC, loadingRatio, tripped, dtHours } = params;
  if (tripped) {
    // Cool toward ambient when offline
    const cooled = currentTempC + ((ambientTempC + 2 - currentTempC) / 1.4) * dtHours;
    return Number(cooled.toFixed(2));
  }

  // Steady-state top-oil + winding rise proportional to I^2 (loadingRatio^1.85)
  const targetTempC = ambientTempC + 16 + 52 * Math.pow(Math.max(0, loadingRatio), 1.85);
  const tauHrs = 1.15;
  const nextTemp = currentTempC + ((targetTempC - currentTempC) / tauHrs) * dtHours;
  return Number(nextTemp.toFixed(2));
}

/**
 * Computes maximum safe transformer loading ratio that keeps steady-state hot-spot oil
 * safely below 101C given current ambient and transformer oil temperature.
 */
export function computeThermalSafeLoadingRatio(
  ambientTempC: number,
  currentTransformerTempC: number
): number {
  // Solve ambient + 16 + 52 * r^1.85 <= 101 -> r^1.85 <= (85 - ambient) / 52
  const thermalBudget = Math.max(8, 84 - ambientTempC);
  const steadySafeRatio = Math.pow(thermalBudget / 52, 1 / 1.85);
  const hotSpotMarginBoost = currentTransformerTempC > 94 ? 0.06 : 0;
  return Number(Math.max(0.68, Math.min(0.92, steadySafeRatio - hotSpotMarginBoost)).toFixed(3));
}

/**
 * Solves tie-line assistance between online substations:
 * Healthy substations with spare headroom export power across adjacent transmission lines
 * to relieve overloaded or islanded neighbor substations up to line capacity.
 */
export function solveTieLineTransfers(params: {
  substations: Substation[];
  lines: TransmissionLine[];
  netSubstationLoadMW: Record<string, number>;
  effectiveCapMW: Record<string, number>;
  tripped: Record<string, boolean>;
  maxDonorLoadingRatio?: Record<string, number>;
  allowAutonomousFeederReroute?: boolean;
}): {
  assistedLoadMW: Record<string, number>;
  reroutedSupportMW: Record<string, number>;
  lineFlows: { id: string; from: string; to: string; flowMW: number; loadingRatio: number }[];
} {
  const {
    substations,
    lines,
    netSubstationLoadMW,
    effectiveCapMW,
    tripped,
    maxDonorLoadingRatio,
    allowAutonomousFeederReroute = false
  } = params;

  const surplus: Record<string, number> = {};
  const deficit: Record<string, number> = {};
  const assistedLoadMW: Record<string, number> = { ...netSubstationLoadMW };
  const reroutedSupportMW: Record<string, number> = {};

  for (const sub of substations) {
    reroutedSupportMW[sub.id] = 0;
    const safeDonorRatio = maxDonorLoadingRatio?.[sub.id] ?? 0.96;
    if (tripped[sub.id]) {
      surplus[sub.id] = 0;
      deficit[sub.id] = allowAutonomousFeederReroute ? netSubstationLoadMW[sub.id] : 0;
    } else {
      const cap = effectiveCapMW[sub.id];
      const load = netSubstationLoadMW[sub.id];
      surplus[sub.id] = Math.max(0, cap * safeDonorRatio - load);
      deficit[sub.id] = Math.max(0, load - cap * safeDonorRatio);
    }
  }

  const lineFlows = lines.map((line) => {
    let flowMW = 0;
    const fromCanExport =
      !tripped[line.from] && (!tripped[line.to] || allowAutonomousFeederReroute);
    const toCanExport = !tripped[line.to] && (!tripped[line.from] || allowAutonomousFeederReroute);

    if (fromCanExport && deficit[line.to] > 0 && surplus[line.from] > 0) {
      const transfer = Math.min(line.capacityMW, deficit[line.to], surplus[line.from]);
      flowMW = transfer;
      surplus[line.from] -= transfer;
      deficit[line.to] -= transfer;
      assistedLoadMW[line.to] -= transfer;
      assistedLoadMW[line.from] += transfer;
      if (tripped[line.to]) reroutedSupportMW[line.to] += transfer;
    } else if (toCanExport && deficit[line.from] > 0 && surplus[line.to] > 0) {
      const transfer = Math.min(line.capacityMW, deficit[line.from], surplus[line.to]);
      flowMW = -transfer;
      surplus[line.to] -= transfer;
      deficit[line.from] -= transfer;
      assistedLoadMW[line.from] -= transfer;
      assistedLoadMW[line.to] += transfer;
      if (tripped[line.from]) reroutedSupportMW[line.from] += transfer;
    }

    return {
      id: line.id,
      from: line.from,
      to: line.to,
      flowMW: Number(flowMW.toFixed(2)),
      loadingRatio: Number((Math.abs(flowMW) / line.capacityMW).toFixed(3))
    };
  });

  return { assistedLoadMW, reroutedSupportMW, lineFlows };
}

import {
  computeEffectiveSubstationCapacityMW,
  computeThermalSafeLoadingRatio,
  computeWardRawDemandMW,
  solveTieLineTransfers,
  stepTransformerTempC
} from './grid.js';
import { computeTickDispatch } from './optimizer.js';
import {
  CRISIS_SCENARIOS,
  DEFAULT_SIMULATION_PARAMETERS,
  TRANSMISSION_LINES,
  URBAN_SUBSTATIONS,
  URBAN_WARDS
} from './scenarios.js';
import {
  computeAmbientTempAtTick,
  computeHeatRiskScore,
  computeSolarIrradianceFactor,
  computeWBGT,
  computeWetBulbTempC,
  stepIndoorTempC
} from './thermal.js';
import {
  CounterfactualResult,
  CrisisScenario,
  DispatchEvent,
  ImpactDelta,
  SimulationParameters,
  SimulationRunResult,
  SimulationSummary,
  SimulationTick,
  SubstationTickState,
  WardTickState
} from './types.js';

const TOTAL_TICKS = 96; // 24 hours x 15-minute intervals
const DT_HOURS = 0.25;

export function formatTickTime(tick: number): string {
  const totalMinutes = tick * 15;
  const hh = Math.floor(totalMinutes / 60)
    .toString()
    .padStart(2, '0');
  const mm = (totalMinutes % 60).toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function getScenarioById(scenarioId: string): CrisisScenario {
  return CRISIS_SCENARIOS.find((s) => s.id === scenarioId) ?? CRISIS_SCENARIOS[0];
}

export function runSingleModeSimulation(
  scenario: CrisisScenario,
  parameters: SimulationParameters,
  mode: 'baseline' | 'helios'
): SimulationRunResult {
  const wards = URBAN_WARDS;
  const substations = URBAN_SUBSTATIONS;
  const lines = TRANSMISSION_LINES;

  // Dynamic state containers across 96 ticks
  const indoorTempC: Record<string, number> = {};
  const bessSoc: Record<string, number> = {};
  const v2gSoc: Record<string, number> = {};
  const accumulatedDeferredMWh: Record<string, number> = {};

  for (const w of wards) {
    indoorTempC[w.id] = 24.5;
    bessSoc[w.id] = mode === 'helios' ? 0.62 : 0.45;
    v2gSoc[w.id] = 0.72;
    accumulatedDeferredMWh[w.id] = 0;
  }

  const transformerTempC: Record<string, number> = {};
  const dynamicTrippedUntilTick: Record<string, number> = {};
  const overloadStreak: Record<string, number> = {};
  const wasTrippedPrevTick: Record<string, boolean> = {};
  for (const s of substations) {
    transformerTempC[s.id] = s.baseAmbientC + 24;
    dynamicTrippedUntilTick[s.id] = -1;
    overloadStreak[s.id] = 0;
    wasTrippedPrevTick[s.id] = false;
  }

  const ticks: SimulationTick[] = [];
  const events: DispatchEvent[] = [];
  const emittedFlags = new Set<string>();

  let blackoutWardMinutes = 0;
  let peakIndoorTempC = 0;
  let peakWbgtC = 0;
  let vulnerablePersonHoursAtRisk = 0;
  let substationTripsCount = 0;
  let peakTransformerStressPct = 0;
  let totalEnergyServedMWh = 0;
  let cleanFlexibilityMWh = 0;
  let dieselPeakerMWh = 0;
  let equityWeightedServedSum = 0;
  let equityWeightedDemandSum = 0;

  for (let tick = 0; tick < TOTAL_TICKS; tick++) {
    const timeLabel = formatTickTime(tick);
    const ambientTempC =
      computeAmbientTempAtTick(tick, scenario.minAmbientTempC, scenario.peakAmbientTempC) +
      parameters.ambientTempOffsetC;
    const rh = Math.max(10, Math.min(95, scenario.relativeHumidityPct + parameters.humidityOffsetPct));
    const solarFactor = computeSolarIrradianceFactor(tick);
    const wetBulbTempC = computeWetBulbTempC(ambientTempC, rh);
    const outdoorWbgtC = computeWBGT(ambientTempC, rh, solarFactor);

    // 1. Evaluate substation forced / manual / thermal cascade trips
    const substationEffectiveCapMW: Record<string, number> = {};
    const substationTripped: Record<string, boolean> = {};
    const tripReasonMap: Record<string, string | undefined> = {};

    for (const sub of substations) {
      substationEffectiveCapMW[sub.id] = computeEffectiveSubstationCapacityMW(sub, ambientTempC);
      const forcedFault = scenario.forcedFaults.find(
        (f) => f.substationId === sub.id && tick >= f.startTick && tick <= f.endTick
      );
      const isManual = parameters.manualTrippedSubstations.includes(sub.id);
      const isCascadeTripped = tick <= dynamicTrippedUntilTick[sub.id];

      if (forcedFault) {
        substationTripped[sub.id] = true;
        tripReasonMap[sub.id] = forcedFault.reason;
      } else if (isManual) {
        substationTripped[sub.id] = true;
        tripReasonMap[sub.id] = 'Manual operator fault injection';
      } else if (isCascadeTripped) {
        substationTripped[sub.id] = true;
        tripReasonMap[sub.id] = 'Thermal overload protection lockout';
      } else {
        substationTripped[sub.id] = false;
      }
    }

    // 2. Compute raw ward demand, solar generation & current indoor WBGT
    const rawDemandMW: Record<string, number> = {};
    const solarMW: Record<string, number> = {};
    const wardWbgtC: Record<string, number> = {};

    for (const w of wards) {
      rawDemandMW[w.id] = computeWardRawDemandMW({
        ward: w,
        tick,
        ambientTempC,
        aiComputeSpikeMultiplier: scenario.aiComputeSpikeMultiplier
      });
      solarMW[w.id] = Number((w.solarCapacityMW * solarFactor).toFixed(2));
      wardWbgtC[w.id] = computeWBGT(indoorTempC[w.id], rh * 0.88, 0);
    }

    // 3. Dispatch optimizer step
    const { decisions, dieselPeakerMW } = computeTickDispatch({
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
      substationTransformerTempC: transformerTempC,
      substationTripped,
      wardWbgtC,
      parameters,
      accumulatedDeferredMWh
    });

    // 4. Aggregate net substation loads after local dispatch & curtailment
    const netSubstationLoadMW: Record<string, number> = {};
    const preCurtailLoadMW: Record<string, number> = {};
    for (const sub of substations) {
      const subWards = wards.filter((w) => w.substationId === sub.id);
      let net = 0;
      let preCurtail = 0;
      for (const w of subWards) {
        const d = decisions[w.id];
        const pre = Math.max(0, rawDemandMW[w.id] - d.aiDeferredMW - solarMW[w.id] - d.bessPowerMW - d.v2gPowerMW);
        preCurtail += pre;
        net += Math.max(0, pre - d.curtailedMW);
      }
      preCurtailLoadMW[sub.id] = Number(preCurtail.toFixed(2));
      netSubstationLoadMW[sub.id] = Number(Math.max(0, net).toFixed(2));
    }

    // 5. Solve tie-line power transfers across meshed grid (with autonomous FLISR reroute in Helios mode)
    const tieInputLoadMW: Record<string, number> = { ...netSubstationLoadMW };
    if (mode === 'helios') {
      for (const sub of substations) {
        if (substationTripped[sub.id]) {
          tieInputLoadMW[sub.id] = preCurtailLoadMW[sub.id];
        }
      }
    }

    const maxDonorLoadingRatio: Record<string, number> = {};
    for (const sub of substations) {
      maxDonorLoadingRatio[sub.id] =
        mode === 'helios'
          ? computeThermalSafeLoadingRatio(ambientTempC, transformerTempC[sub.id])
          : 0.96;
    }

    const { assistedLoadMW, reroutedSupportMW, lineFlows } = solveTieLineTransfers({
      substations,
      lines,
      netSubstationLoadMW: tieInputLoadMW,
      effectiveCapMW: substationEffectiveCapMW,
      tripped: substationTripped,
      maxDonorLoadingRatio,
      allowAutonomousFeederReroute: mode === 'helios'
    });

    // If HeliosMesh FLISR reroutes tie-line support to an offline substation's wards, reduce their residual curtailment proportionally
    if (mode === 'helios') {
      for (const sub of substations) {
        const extraSupport = reroutedSupportMW[sub.id] ?? 0;
        if (substationTripped[sub.id] && extraSupport > 0.1) {
          let remainingCredit = extraSupport;
          const subWards = wards
            .filter((w) => w.substationId === sub.id)
            .sort((a, b) => b.equityPriority - a.equityPriority);
          for (const w of subWards) {
            if (remainingCredit <= 0.05) break;
            const d = decisions[w.id];
            if (d.curtailedMW > 0) {
              const restored = Math.min(d.curtailedMW, remainingCredit);
              d.curtailedMW = Number((d.curtailedMW - restored).toFixed(2));
              remainingCredit -= restored;
            }
          }
        }
      }
    }

    // 6. Update substation transformer thermal temperatures & check for thermal trip
    const substationTickStates: Record<string, SubstationTickState> = {};
    let maxStressThisTick = 0;

    for (const sub of substations) {
      const isTripped = substationTripped[sub.id];
      const cap = substationEffectiveCapMW[sub.id];
      const finalLoad = isTripped ? 0 : Math.max(0, assistedLoadMW[sub.id]);
      const loadingRatio = cap > 0 ? finalLoad / cap : 0;

      const nextTemp = stepTransformerTempC({
        currentTempC: transformerTempC[sub.id],
        ambientTempC,
        loadingRatio,
        tripped: isTripped,
        dtHours: DT_HOURS
      });
      transformerTempC[sub.id] = nextTemp;

      if (!isTripped && loadingRatio > 1.09) {
        overloadStreak[sub.id] += 1;
      } else {
        overloadStreak[sub.id] = Math.max(0, overloadStreak[sub.id] - 1);
      }

      // Thermal protection trip if hot-spot exceeds 106C or sustained severe overload (>1.12 for 3 ticks)
      if (!isTripped && (nextTemp >= 106 || (loadingRatio >= 1.12 && overloadStreak[sub.id] >= 3))) {
        dynamicTrippedUntilTick[sub.id] = tick + 6; // 90-min protection lockout
        events.push({
          tick,
          timeLabel,
          severity: 'critical',
          category: 'cascade',
          targetId: sub.id,
          message: `${sub.name} tripped on thermal overload (${nextTemp.toFixed(1)}°C, ${(loadingRatio * 100).toFixed(0)}% rated).`
        });
      }

      if (isTripped && !wasTrippedPrevTick[sub.id]) {
        substationTripsCount += 1;
        if (tripReasonMap[sub.id]) {
          events.push({
            tick,
            timeLabel,
            severity: 'warning',
            category: 'cascade',
            targetId: sub.id,
            message: `${sub.name} offline: ${tripReasonMap[sub.id]}.`
          });
        }
      }
      wasTrippedPrevTick[sub.id] = isTripped;

      const stressPct = Number((loadingRatio * 100).toFixed(1));
      if (stressPct > maxStressThisTick) maxStressThisTick = stressPct;
      if (stressPct > peakTransformerStressPct) peakTransformerStressPct = stressPct;

      substationTickStates[sub.id] = {
        substationId: sub.id,
        loadMW: Number(finalLoad.toFixed(2)),
        effectiveCapacityMW: cap,
        loadingRatio: Number(loadingRatio.toFixed(3)),
        transformerTempC: nextTemp,
        tripped: isTripped,
        tripReason: tripReasonMap[sub.id]
      };
    }

    // 7. Update ward SoC, indoor thermodynamics, heat-risk & KPIs
    const wardTickStates: Record<string, WardTickState> = {};
    let totalDemandMW = 0;
    let totalServedMW = 0;
    let totalSolarMW = 0;
    let totalBessDischargeMW = 0;
    let totalV2gDischargeMW = 0;
    let totalAiDeferredMW = 0;
    let totalCurtailedMW = 0;
    let vulnerableResidentsAtRisk = 0;

    for (const w of wards) {
      const d = decisions[w.id];
      const rawMW = rawDemandMW[w.id];
      const effectiveDemandMW = Math.max(0, rawMW - d.aiDeferredMW);
      const servedMW = Number(Math.max(0, effectiveDemandMW - d.curtailedMW).toFixed(2));
      const serviceRatio = effectiveDemandMW > 0 ? servedMW / effectiveDemandMW : 1;
      const blackoutActive = d.curtailedMW > 1.0 && serviceRatio < 0.88;

      // Count residential & critical civic blackout minutes (priority >= 3) separately from voluntary commercial/AI curtailment
      if (blackoutActive && w.equityPriority >= 3) {
        blackoutWardMinutes += 15;
      }

      // Update BESS and V2G SoC
      if (w.bessCapacityMWh > 0) {
        bessSoc[w.id] = Math.max(
          0.02,
          Math.min(0.98, bessSoc[w.id] - (d.bessPowerMW * DT_HOURS) / w.bessCapacityMWh)
        );
      }
      if (w.evV2gCapacityMWh > 0) {
        v2gSoc[w.id] = Math.max(
          0.05,
          Math.min(0.98, v2gSoc[w.id] - (d.v2gPowerMW * DT_HOURS) / w.evV2gCapacityMWh)
        );
      }
      accumulatedDeferredMWh[w.id] = Math.max(0, accumulatedDeferredMWh[w.id] + d.aiDeferredMW * DT_HOURS);

      // Step 1R1C building thermal dynamics (including morning solar thermal-mass pre-cooling in Helios mode)
      const nextIndoorC = stepIndoorTempC({
        currentIndoorTempC: indoorTempC[w.id],
        ambientTempC,
        thermalTimeConstantHrs: w.thermalTimeConstantHrs,
        solarFactor,
        solarGainFactorC: w.solarGainFactorC,
        hvacCoolingRateCPerHr: w.hvacCoolingRateCPerHr,
        hvacServiceRatio: Math.min(1.35, serviceRatio + d.preCoolingBoost),
        dtHours: DT_HOURS
      });
      indoorTempC[w.id] = nextIndoorC;

      const nextWbgtC = computeWBGT(nextIndoorC, rh * 0.88, 0);
      const vulnerableRatio = w.vulnerableCount / Math.max(1, w.population);
      const heatRiskScore = computeHeatRiskScore(nextWbgtC, vulnerableRatio);

      if (nextIndoorC > peakIndoorTempC) peakIndoorTempC = nextIndoorC;
      if (nextWbgtC > peakWbgtC) peakWbgtC = nextWbgtC;

      // Vulnerable residents exposed when indoor WBGT crosses 29.2C (and mitigated by mobile cooling shelters in Helios)
      if (nextWbgtC >= 29.2) {
        const shelterMitigation =
          mode === 'helios' && w.hasCoolingShelter
            ? Math.min(0.68, w.shelterCapacity / Math.max(1, w.vulnerableCount))
            : 0;
        const exposed = Math.round(w.vulnerableCount * Math.min(1, (nextWbgtC - 28.5) / 4.2) * (1 - shelterMitigation));
        vulnerableResidentsAtRisk += exposed;
        vulnerablePersonHoursAtRisk += exposed * DT_HOURS;
      }

      // Notable autonomous action logs (deduplicated per phase)
      if (mode === 'helios') {
        if (d.aiDeferredMW >= 8 && !emittedFlags.has(`ai-${w.id}`)) {
          emittedFlags.add(`ai-${w.id}`);
          events.push({
            tick,
            timeLabel,
            severity: 'action',
            category: 'ai_deferral',
            targetId: w.id,
            message: `Deferred ${d.aiDeferredMW.toFixed(1)} MW non-urgent AI batch compute in ${w.name} ahead of thermal peak.`
          });
        }
        if (d.v2gPowerMW >= 5 && !emittedFlags.has(`v2g-${w.id}`)) {
          emittedFlags.add(`v2g-${w.id}`);
          events.push({
            tick,
            timeLabel,
            severity: 'action',
            category: 'v2g',
            targetId: w.id,
            message: `Mobilized ${d.v2gPowerMW.toFixed(1)} MW bidirectional EV V2G fleet reserve in ${w.name}.`
          });
        }
        if (d.mobileCoolingDispatched && !emittedFlags.has(`cool-${w.id}`)) {
          emittedFlags.add(`cool-${w.id}`);
          events.push({
            tick,
            timeLabel,
            severity: 'info',
            category: 'cooling_dispatch',
            targetId: w.id,
            message: `Activated cooling shelter & mobile triage dispatch for ${w.vulnerableCount.toLocaleString()} vulnerable residents in ${w.name}.`
          });
        }
      }

      totalDemandMW += rawMW;
      totalServedMW += servedMW;
      totalSolarMW += solarMW[w.id];
      totalBessDischargeMW += Math.max(0, d.bessPowerMW);
      totalV2gDischargeMW += Math.max(0, d.v2gPowerMW);
      totalAiDeferredMW += Math.max(0, d.aiDeferredMW);
      totalCurtailedMW += d.curtailedMW;

      totalEnergyServedMWh += servedMW * DT_HOURS;
      cleanFlexibilityMWh +=
        (solarMW[w.id] + Math.max(0, d.bessPowerMW) + Math.max(0, d.v2gPowerMW) + Math.max(0, d.aiDeferredMW)) *
        DT_HOURS;

      equityWeightedServedSum += servedMW * w.equityPriority;
      equityWeightedDemandSum += effectiveDemandMW * w.equityPriority;

      wardTickStates[w.id] = {
        wardId: w.id,
        indoorTempC: nextIndoorC,
        wbgtC: nextWbgtC,
        heatRiskScore,
        demandMW: rawMW,
        servedMW,
        curtailedMW: d.curtailedMW,
        solarMW: solarMW[w.id],
        bessPowerMW: d.bessPowerMW,
        bessSoc: Number(bessSoc[w.id].toFixed(3)),
        v2gPowerMW: d.v2gPowerMW,
        v2gSoc: Number(v2gSoc[w.id].toFixed(3)),
        aiDeferredMW: d.aiDeferredMW,
        blackoutActive,
        mobileCoolingDispatched: d.mobileCoolingDispatched
      };
    }

    dieselPeakerMWh += dieselPeakerMW * DT_HOURS;

    ticks.push({
      tick,
      timeLabel,
      ambientTempC: Number(ambientTempC.toFixed(2)),
      wetBulbTempC,
      wbgtC: outdoorWbgtC,
      totalDemandMW: Number(totalDemandMW.toFixed(2)),
      totalServedMW: Number(totalServedMW.toFixed(2)),
      totalSolarMW: Number(totalSolarMW.toFixed(2)),
      totalBessDischargeMW: Number(totalBessDischargeMW.toFixed(2)),
      totalV2gDischargeMW: Number(totalV2gDischargeMW.toFixed(2)),
      totalAiDeferredMW: Number(totalAiDeferredMW.toFixed(2)),
      totalCurtailedMW: Number(totalCurtailedMW.toFixed(2)),
      dieselPeakerMW,
      gridStressPct: maxStressThisTick,
      vulnerableResidentsAtRisk,
      wards: wardTickStates,
      substations: substationTickStates,
      lines: lineFlows
    });
  }

  const equityScore =
    equityWeightedDemandSum > 0
      ? Number(((equityWeightedServedSum / equityWeightedDemandSum) * 100).toFixed(1))
      : 100;

  const summary: SimulationSummary = {
    mode,
    blackoutWardMinutes,
    peakIndoorTempC: Number(peakIndoorTempC.toFixed(2)),
    peakWbgtC: Number(peakWbgtC.toFixed(2)),
    vulnerablePersonHoursAtRisk: Math.round(vulnerablePersonHoursAtRisk),
    substationTripsCount,
    peakTransformerStressPct: Number(peakTransformerStressPct.toFixed(1)),
    totalEnergyServedMWh: Number(totalEnergyServedMWh.toFixed(1)),
    cleanFlexibilityMWh: Number(cleanFlexibilityMWh.toFixed(1)),
    dieselPeakerMWh: Number(dieselPeakerMWh.toFixed(1)),
    co2EmissionsKg: Math.round(dieselPeakerMWh * scenario.dieselPeakerEmissionKgPerMWh),
    equityScore
  };

  return { mode, ticks, summary, events };
}

export function runCounterfactualSimulation(
  partialParams: Partial<SimulationParameters> = {}
): CounterfactualResult {
  const parameters: SimulationParameters = {
    ...DEFAULT_SIMULATION_PARAMETERS,
    ...partialParams
  };
  const scenario = getScenarioById(parameters.scenarioId);

  const baseline = runSingleModeSimulation(scenario, parameters, 'baseline');
  const helios = runSingleModeSimulation(scenario, parameters, 'helios');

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

  // Composite 0..100 Resilience Index weighing human thermal safety, grid uptime, and equity
  const thermalSafetyScore = Math.max(0, Math.min(40, 40 - Math.max(0, helios.summary.peakWbgtC - 28) * 6));
  const uptimeScore = Math.max(0, Math.min(35, 35 - (helios.summary.blackoutWardMinutes / 60) * 4));
  const equityComponent = Math.min(25, (helios.summary.equityScore / 100) * 25);
  const resilienceIndex = Number((thermalSafetyScore + uptimeScore + equityComponent).toFixed(1));

  const impactDelta: ImpactDelta = {
    blackoutMinutesPrevented,
    vulnerablePersonHoursSaved,
    residentsProtectedEstimate,
    peakTransformerStressReductionPct,
    substationTripsPrevented,
    co2AvoidedKg,
    equityScoreGain,
    resilienceIndex
  };

  return {
    scenario,
    parameters,
    substations: URBAN_SUBSTATIONS,
    lines: TRANSMISSION_LINES,
    wards: URBAN_WARDS,
    baseline,
    helios,
    impactDelta
  };
}

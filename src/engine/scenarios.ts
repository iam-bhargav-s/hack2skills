import { TRANSMISSION_LINES, URBAN_SUBSTATIONS, URBAN_WARDS } from './networkData.js';
import { CrisisScenario, SimulationParameters, UrbanWard } from './types.js';

export { TRANSMISSION_LINES, URBAN_SUBSTATIONS, URBAN_WARDS };

export const CRISIS_SCENARIOS: CrisisScenario[] = [
  {
    id: 'heat-dome-ai-2030',
    name: '2030 Wet-Bulb Heat Dome + AI Inference Spike',
    year: 2030,
    tagline: '45.5°C dry-bulb, 62% humidity & synchronous hyperscale AI peak',
    description:
      'A multi-day atmospheric heat dome pushes urban wet-bulb temperatures near lethal thresholds while afternoon AI inference & chiller loads drive substations past thermal limits.',
    minAmbientTempC: 31.5,
    peakAmbientTempC: 45.5,
    relativeHumidityPct: 62,
    aiComputeSpikeMultiplier: 1.65,
    forcedFaults: [
      {
        substationId: 'SUB-EAST',
        startTick: 58,
        endTick: 72,
        reason: 'Transformer bushing thermal trip under 45°C ambient derating'
      }
    ],
    dieselPeakerEmissionKgPerMWh: 780
  },
  {
    id: 'monsoon-humidity-blackout',
    name: '2029 Extreme Humidity & N-2 Substation Cascade',
    year: 2029,
    tagline: '39.8°C at 78% RH (WBGT > 34°C) + double substation fault',
    description:
      'Coastal tropical humidity pushes indoor WBGT into critical human-mortality territory while consecutive substation faults threaten a city-wide cascading blackout.',
    minAmbientTempC: 30.2,
    peakAmbientTempC: 39.8,
    relativeHumidityPct: 78,
    aiComputeSpikeMultiplier: 1.35,
    forcedFaults: [
      {
        substationId: 'SUB-NORTH',
        startTick: 52,
        endTick: 66,
        reason: 'Cooling pump failure on North transformer bank'
      },
      {
        substationId: 'SUB-EAST',
        startTick: 60,
        endTick: 74,
        reason: 'Tie-line surge & feeder breaker lockout'
      }
    ],
    dieselPeakerEmissionKgPerMWh: 810
  },
  {
    id: 'ai-grid-oscillation-2031',
    name: '2031 Autonomous AI Cluster Surge + Evening Solar Cliff',
    year: 2031,
    tagline: '1.95x AI compute ramp coinciding with sunset solar duck-curve cliff',
    description:
      'Synchronized foundation-model training checkpoints trigger a steep 17:00–21:00 ramp just as solar PV drops off and residential evening cooling peaks.',
    minAmbientTempC: 29.8,
    peakAmbientTempC: 43.6,
    relativeHumidityPct: 64,
    aiComputeSpikeMultiplier: 1.95,
    forcedFaults: [],
    dieselPeakerEmissionKgPerMWh: 760
  },
  {
    id: 'hospital-microgrid-island',
    name: '2030 Urban Storm Aftermath & Medical Islanding',
    year: 2030,
    tagline: 'Post-storm heatwave with South Medical Hub isolated from tie-lines',
    description:
      'Extreme heat follows severe grid damage at the South substation, forcing hospitals and senior estates to survive via autonomous solar, BESS, and EV V2G islanding.',
    minAmbientTempC: 30.8,
    peakAmbientTempC: 44.0,
    relativeHumidityPct: 68,
    aiComputeSpikeMultiplier: 1.4,
    forcedFaults: [
      {
        substationId: 'SUB-SOUTH',
        startTick: 44,
        endTick: 76,
        reason: 'Primary feeder isolation during post-storm heatwave'
      }
    ],
    dieselPeakerEmissionKgPerMWh: 795
  }
];

export const DEFAULT_SIMULATION_PARAMETERS: SimulationParameters = {
  scenarioId: 'heat-dome-ai-2030',
  ambientTempOffsetC: 0,
  humidityOffsetPct: 0,
  aiDeferralCapPct: 75,
  v2gParticipationPct: 80,
  bessReservePct: 15,
  v2gMinSocPct: 25,
  equityProtectionWeight: 0.9,
  manualTrippedSubstations: []
};

/** Pre-indexed ward lists per substation to avoid O(W) filtering/sorting inside simulation ticks. */
export const WARDS_BY_SUBSTATION: ReadonlyMap<string, readonly UrbanWard[]> = new Map(
  URBAN_SUBSTATIONS.map((sub) => [sub.id, URBAN_WARDS.filter((w) => w.substationId === sub.id)])
);

export const WARDS_BY_SUBSTATION_EQUITY_ASC: ReadonlyMap<string, readonly UrbanWard[]> = new Map(
  URBAN_SUBSTATIONS.map((sub) => [
    sub.id,
    URBAN_WARDS.filter((w) => w.substationId === sub.id).sort(
      (a, b) => a.equityPriority - b.equityPriority
    )
  ])
);

export const WARDS_BY_SUBSTATION_EQUITY_DESC: ReadonlyMap<string, readonly UrbanWard[]> = new Map(
  URBAN_SUBSTATIONS.map((sub) => [
    sub.id,
    URBAN_WARDS.filter((w) => w.substationId === sub.id).sort(
      (a, b) => b.equityPriority - a.equityPriority
    )
  ])
);

export const SCENARIO_MAP: ReadonlyMap<string, CrisisScenario> = new Map(
  CRISIS_SCENARIOS.map((s) => [s.id, s])
);

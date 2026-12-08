import { CrisisScenario, SimulationParameters, Substation, TransmissionLine, UrbanWard } from './types.js';

export const URBAN_SUBSTATIONS: Substation[] = [
  {
    id: 'SUB-NORTH',
    name: 'North AI & Civic Substation',
    x: 30,
    y: 24,
    capacityMW: 145,
    baseAmbientC: 32,
    connectedWards: ['ai-cluster-north', 'commercial-cbd']
  },
  {
    id: 'SUB-EAST',
    name: 'East Heritage & Senior Substation',
    x: 74,
    y: 28,
    capacityMW: 102,
    baseAmbientC: 33,
    connectedWards: ['elderly-east', 'dense-east']
  },
  {
    id: 'SUB-SOUTH',
    name: 'South Medical & Microgrid Hub',
    x: 68,
    y: 74,
    capacityMW: 122,
    baseAmbientC: 32,
    connectedWards: ['hospital-central', 'dense-south']
  },
  {
    id: 'SUB-WEST',
    name: 'West Transit & Edge Hub',
    x: 26,
    y: 72,
    capacityMW: 128,
    baseAmbientC: 31,
    connectedWards: ['ai-edge-west', 'transit-west']
  }
];

export const TRANSMISSION_LINES: TransmissionLine[] = [
  { id: 'L-NE', from: 'SUB-NORTH', to: 'SUB-EAST', capacityMW: 48 },
  { id: 'L-ES', from: 'SUB-EAST', to: 'SUB-SOUTH', capacityMW: 42 },
  { id: 'L-SW', from: 'SUB-SOUTH', to: 'SUB-WEST', capacityMW: 45 },
  { id: 'L-WN', from: 'SUB-WEST', to: 'SUB-NORTH', capacityMW: 50 },
  { id: 'L-NS', from: 'SUB-NORTH', to: 'SUB-SOUTH', capacityMW: 36 }
];

export const URBAN_WARDS: UrbanWard[] = [
  {
    id: 'elderly-east',
    name: 'Eastgate Senior Estates',
    zoneType: 'elderly_residential',
    substationId: 'SUB-EAST',
    x: 84,
    y: 18,
    population: 48000,
    vulnerableCount: 19200,
    equityPriority: 5,
    baseLoadMW: 26,
    hvacSensitivityMWPerC: 1.55,
    deferrableLoadMW: 2.5,
    solarCapacityMW: 11,
    bessCapacityMWh: 26,
    bessMaxPowerMW: 12,
    evV2gCount: 900,
    evV2gCapacityMWh: 18,
    evV2gMaxPowerMW: 8,
    thermalTimeConstantHrs: 2.3, // Older poorly insulated brick towers
    solarGainFactorC: 5.2,
    hvacCoolingRateCPerHr: 3.1,
    hasCoolingShelter: true,
    shelterCapacity: 6500
  },
  {
    id: 'dense-east',
    name: 'Riverbend High-Density Ward',
    zoneType: 'dense_housing',
    substationId: 'SUB-EAST',
    x: 82,
    y: 42,
    population: 74000,
    vulnerableCount: 15800,
    equityPriority: 4,
    baseLoadMW: 32,
    hvacSensitivityMWPerC: 1.85,
    deferrableLoadMW: 4.5,
    solarCapacityMW: 14,
    bessCapacityMWh: 28,
    bessMaxPowerMW: 13,
    evV2gCount: 1400,
    evV2gCapacityMWh: 24,
    evV2gMaxPowerMW: 11,
    thermalTimeConstantHrs: 2.6,
    solarGainFactorC: 4.8,
    hvacCoolingRateCPerHr: 2.9,
    hasCoolingShelter: true,
    shelterCapacity: 8000
  },
  {
    id: 'hospital-central',
    name: 'Metro General & Trauma Campus',
    zoneType: 'hospital_hub',
    substationId: 'SUB-SOUTH',
    x: 56,
    y: 82,
    population: 18000,
    vulnerableCount: 9400,
    equityPriority: 5,
    baseLoadMW: 36,
    hvacSensitivityMWPerC: 1.15,
    deferrableLoadMW: 1.5,
    solarCapacityMW: 16,
    bessCapacityMWh: 44,
    bessMaxPowerMW: 18,
    evV2gCount: 750,
    evV2gCapacityMWh: 16,
    evV2gMaxPowerMW: 9,
    thermalTimeConstantHrs: 4.2,
    solarGainFactorC: 2.6,
    hvacCoolingRateCPerHr: 3.6,
    hasCoolingShelter: true,
    shelterCapacity: 4200
  },
  {
    id: 'dense-south',
    name: 'Southside Commons',
    zoneType: 'dense_housing',
    substationId: 'SUB-SOUTH',
    x: 80,
    y: 80,
    population: 62000,
    vulnerableCount: 11900,
    equityPriority: 4,
    baseLoadMW: 28,
    hvacSensitivityMWPerC: 1.45,
    deferrableLoadMW: 5,
    solarCapacityMW: 18,
    bessCapacityMWh: 30,
    bessMaxPowerMW: 14,
    evV2gCount: 1800,
    evV2gCapacityMWh: 32,
    evV2gMaxPowerMW: 14,
    thermalTimeConstantHrs: 2.9,
    solarGainFactorC: 4.3,
    hvacCoolingRateCPerHr: 2.9,
    hasCoolingShelter: true,
    shelterCapacity: 7000
  },
  {
    id: 'ai-cluster-north',
    name: 'Hyperion AI Inference Campus',
    zoneType: 'ai_datacenter',
    substationId: 'SUB-NORTH',
    x: 18,
    y: 16,
    population: 3200,
    vulnerableCount: 120,
    equityPriority: 1,
    baseLoadMW: 56,
    hvacSensitivityMWPerC: 1.25,
    deferrableLoadMW: 36, // Large batch training & async evals
    solarCapacityMW: 22,
    bessCapacityMWh: 46,
    bessMaxPowerMW: 22,
    evV2gCount: 1100,
    evV2gCapacityMWh: 20,
    evV2gMaxPowerMW: 10,
    thermalTimeConstantHrs: 4.5,
    solarGainFactorC: 2.2,
    hvacCoolingRateCPerHr: 3.4,
    hasCoolingShelter: false,
    shelterCapacity: 0
  },
  {
    id: 'commercial-cbd',
    name: 'Midtown Financial Core',
    zoneType: 'commercial_cbd',
    substationId: 'SUB-NORTH',
    x: 42,
    y: 34,
    population: 34000,
    vulnerableCount: 2100,
    equityPriority: 2,
    baseLoadMW: 36,
    hvacSensitivityMWPerC: 1.35,
    deferrableLoadMW: 12,
    solarCapacityMW: 16,
    bessCapacityMWh: 28,
    bessMaxPowerMW: 14,
    evV2gCount: 2600,
    evV2gCapacityMWh: 46,
    evV2gMaxPowerMW: 20,
    thermalTimeConstantHrs: 3.6,
    solarGainFactorC: 3.8,
    hvacCoolingRateCPerHr: 3.2,
    hasCoolingShelter: true,
    shelterCapacity: 4000
  },
  {
    id: 'ai-edge-west',
    name: 'Westport Edge Compute & Lab',
    zoneType: 'ai_datacenter',
    substationId: 'SUB-WEST',
    x: 14,
    y: 62,
    population: 6800,
    vulnerableCount: 380,
    equityPriority: 2,
    baseLoadMW: 42,
    hvacSensitivityMWPerC: 1.1,
    deferrableLoadMW: 25,
    solarCapacityMW: 19,
    bessCapacityMWh: 36,
    bessMaxPowerMW: 17,
    evV2gCount: 1250,
    evV2gCapacityMWh: 24,
    evV2gMaxPowerMW: 11,
    thermalTimeConstantHrs: 4.0,
    solarGainFactorC: 2.5,
    hvacCoolingRateCPerHr: 3.3,
    hasCoolingShelter: false,
    shelterCapacity: 0
  },
  {
    id: 'transit-west',
    name: 'Westgate EV Depot & Workforce Ward',
    zoneType: 'industrial_transit',
    substationId: 'SUB-WEST',
    x: 34,
    y: 84,
    population: 41000,
    vulnerableCount: 6800,
    equityPriority: 3,
    baseLoadMW: 30,
    hvacSensitivityMWPerC: 1.25,
    deferrableLoadMW: 11,
    solarCapacityMW: 24,
    bessCapacityMWh: 42,
    bessMaxPowerMW: 20,
    evV2gCount: 3400,
    evV2gCapacityMWh: 72,
    evV2gMaxPowerMW: 30,
    thermalTimeConstantHrs: 3.2,
    solarGainFactorC: 3.7,
    hvacCoolingRateCPerHr: 2.9,
    hasCoolingShelter: true,
    shelterCapacity: 5000
  }
];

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
  URBAN_SUBSTATIONS.map((sub) => [
    sub.id,
    URBAN_WARDS.filter((w) => w.substationId === sub.id)
  ])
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

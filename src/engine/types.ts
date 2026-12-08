export type ZoneType =
  | 'hospital_hub'
  | 'elderly_residential'
  | 'dense_housing'
  | 'ai_datacenter'
  | 'commercial_cbd'
  | 'industrial_transit';

export interface Substation {
  id: string;
  name: string;
  x: number; // Normalized 0..100 canvas coordinate
  y: number;
  capacityMW: number;
  baseAmbientC: number;
  connectedWards: string[];
}

export interface TransmissionLine {
  id: string;
  from: string;
  to: string;
  capacityMW: number;
}

export interface UrbanWard {
  id: string;
  name: string;
  zoneType: ZoneType;
  substationId: string;
  x: number;
  y: number;
  population: number;
  vulnerableCount: number;
  equityPriority: 1 | 2 | 3 | 4 | 5; // 5 = highest human-life priority
  baseLoadMW: number;
  hvacSensitivityMWPerC: number;
  deferrableLoadMW: number;
  solarCapacityMW: number;
  bessCapacityMWh: number;
  bessMaxPowerMW: number;
  evV2gCount: number;
  evV2gCapacityMWh: number;
  evV2gMaxPowerMW: number;
  thermalTimeConstantHrs: number; // R * C building inertia
  solarGainFactorC: number; // Peak solar radiative indoor gain
  hvacCoolingRateCPerHr: number; // Cooling rate at 100% HVAC power
  hasCoolingShelter: boolean;
  shelterCapacity: number;
}

export interface ForcedFault {
  substationId: string;
  startTick: number;
  endTick: number;
  reason: string;
}

export interface CrisisScenario {
  id: string;
  name: string;
  year: number;
  tagline: string;
  description: string;
  minAmbientTempC: number;
  peakAmbientTempC: number;
  relativeHumidityPct: number;
  aiComputeSpikeMultiplier: number;
  forcedFaults: ForcedFault[];
  dieselPeakerEmissionKgPerMWh: number;
}

export interface SimulationParameters {
  scenarioId: string;
  ambientTempOffsetC: number;
  humidityOffsetPct: number;
  aiDeferralCapPct: number;
  v2gParticipationPct: number;
  bessReservePct: number;
  v2gMinSocPct: number;
  equityProtectionWeight: number;
  manualTrippedSubstations: string[];
}

export interface WardTickState {
  wardId: string;
  indoorTempC: number;
  wbgtC: number;
  heatRiskScore: number; // 0..100
  demandMW: number;
  servedMW: number;
  curtailedMW: number;
  solarMW: number;
  bessPowerMW: number; // + discharging, - charging
  bessSoc: number; // 0..1
  v2gPowerMW: number; // + discharging, - charging
  v2gSoc: number; // 0..1
  aiDeferredMW: number;
  blackoutActive: boolean;
  mobileCoolingDispatched: boolean;
}

export interface SubstationTickState {
  substationId: string;
  loadMW: number;
  effectiveCapacityMW: number;
  loadingRatio: number;
  transformerTempC: number;
  tripped: boolean;
  tripReason?: string;
}

export interface LineTickState {
  id: string;
  from: string;
  to: string;
  flowMW: number;
  loadingRatio: number;
}

export type DispatchCategory =
  | 'ai_deferral'
  | 'v2g'
  | 'bess'
  | 'cascade'
  | 'equity_triage'
  | 'cooling_dispatch';

export type EventSeverity = 'info' | 'action' | 'warning' | 'critical';

export interface DispatchEvent {
  tick: number;
  timeLabel: string;
  severity: EventSeverity;
  category: DispatchCategory;
  targetId: string;
  message: string;
}

export interface SimulationTick {
  tick: number;
  timeLabel: string;
  ambientTempC: number;
  wetBulbTempC: number;
  wbgtC: number;
  totalDemandMW: number;
  totalServedMW: number;
  totalSolarMW: number;
  totalBessDischargeMW: number;
  totalV2gDischargeMW: number;
  totalAiDeferredMW: number;
  totalCurtailedMW: number;
  dieselPeakerMW: number;
  gridStressPct: number;
  vulnerableResidentsAtRisk: number;
  wards: Record<string, WardTickState>;
  substations: Record<string, SubstationTickState>;
  lines: LineTickState[];
}

export interface SimulationSummary {
  mode: 'baseline' | 'helios';
  blackoutWardMinutes: number;
  peakIndoorTempC: number;
  peakWbgtC: number;
  vulnerablePersonHoursAtRisk: number;
  substationTripsCount: number;
  peakTransformerStressPct: number;
  totalEnergyServedMWh: number;
  cleanFlexibilityMWh: number;
  dieselPeakerMWh: number;
  co2EmissionsKg: number;
  equityScore: number;
}

export interface WardPeakSummary {
  maxIndoorTempC: number;
  maxWbgtC: number;
  blackoutMinutes: number;
}

export interface SubstationPeakSummary {
  peakLoadingRatio: number;
  peakOilTempC: number;
}

export interface SimulationRunResult {
  mode: 'baseline' | 'helios';
  ticks: SimulationTick[];
  summary: SimulationSummary;
  events: DispatchEvent[];
  wardPeaks: Record<string, WardPeakSummary>;
  substationPeaks: Record<string, SubstationPeakSummary>;
}

export interface ImpactDelta {
  blackoutMinutesPrevented: number;
  vulnerablePersonHoursSaved: number;
  residentsProtectedEstimate: number;
  peakTransformerStressReductionPct: number;
  substationTripsPrevented: number;
  co2AvoidedKg: number;
  equityScoreGain: number;
  resilienceIndex: number;
}

export interface CounterfactualResult {
  scenario: CrisisScenario;
  parameters: SimulationParameters;
  substations: Substation[];
  lines: TransmissionLine[];
  wards: UrbanWard[];
  baseline: SimulationRunResult;
  helios: SimulationRunResult;
  impactDelta: ImpactDelta;
}

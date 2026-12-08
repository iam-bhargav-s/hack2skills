/**
 * Psychrometric Wet-Bulb Temperature (Stull 2011 empirical formula).
 * Accurate across 5%-99% RH and -20C to 50C.
 */
export function computeWetBulbTempC(dryBulbC: number, relativeHumidityPct: number): number {
  const rh = Math.max(5, Math.min(99, relativeHumidityPct));
  const tw =
    dryBulbC * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(dryBulbC + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
    4.686035;
  return Number(tw.toFixed(2));
}

/**
 * Simplified Wet-Bulb Globe Temperature (WBGT) for indoor/shaded vs outdoor solar-exposed conditions.
 * Indoor WBGT ≈ 0.7 * Tw + 0.3 * Ta (ISO 7243 shaded approximation).
 * Outdoor WBGT adds radiant globe delta proportional to solar irradiance factor (0..1).
 */
export function computeWBGT(
  dryBulbC: number,
  relativeHumidityPct: number,
  solarExposure = 0
): number {
  const tw = computeWetBulbTempC(dryBulbC, relativeHumidityPct);
  const globeDelta = 3.8 * Math.max(0, Math.min(1, solarExposure));
  const wbgt = 0.7 * tw + 0.2 * (dryBulbC + globeDelta) + 0.1 * dryBulbC;
  return Number(wbgt.toFixed(2));
}

/**
 * Diurnal temperature curve across 96 x 15-minute ticks (00:00 to 23:45).
 * Minimum around 05:00 (tick 20), peak around 15:30 (tick 62).
 */
export function computeAmbientTempAtTick(
  tick: number,
  minTempC: number,
  peakTempC: number
): number {
  const hour = (tick * 15) / 60;
  // Asymmetric diurnal wave peaking at 15.5h
  const phase = ((hour - 5.0) / 24) * Math.PI * 2;
  const normalized = (1 - Math.cos(phase - 0.35)) / 2;
  return Number((minTempC + (peakTempC - minTempC) * normalized).toFixed(2));
}

/**
 * Solar PV normalized output curve (0..1) peaking at 12:30.
 */
export function computeSolarIrradianceFactor(tick: number): number {
  const hour = (tick * 15) / 60;
  if (hour < 6 || hour > 18.5) return 0;
  const x = (hour - 6) / 12.5;
  return Number(Math.pow(Math.sin(x * Math.PI), 1.35).toFixed(4));
}

/**
 * 1R1C building indoor thermal update over dtHours (0.25h per tick).
 * dT_in/dt = (T_out - T_in)/tau + solarGain/tau - hvacFraction * coolingRate
 */
export function stepIndoorTempC(params: {
  currentIndoorTempC: number;
  ambientTempC: number;
  thermalTimeConstantHrs: number;
  solarFactor: number;
  solarGainFactorC: number;
  hvacCoolingRateCPerHr: number;
  hvacServiceRatio: number;
  dtHours: number;
}): number {
  const {
    currentIndoorTempC,
    ambientTempC,
    thermalTimeConstantHrs,
    solarFactor,
    solarGainFactorC,
    hvacCoolingRateCPerHr,
    hvacServiceRatio,
    dtHours
  } = params;

  const effectiveEnvelopeTemp = ambientTempC + solarFactor * solarGainFactorC;
  const passiveDrift =
    (effectiveEnvelopeTemp - currentIndoorTempC) / Math.max(0.8, thermalTimeConstantHrs);
  // Thermostat targets 24C: full HVAC power matches heat gain + pulls toward 24C setpoint
  const setpointError = Math.max(0, currentIndoorTempC - 23.5);
  const fullCoolingCapacity = hvacCoolingRateCPerHr * 2.4 + Math.min(4.5, setpointError * 1.15);
  const activeCooling = fullCoolingCapacity * Math.max(0, Math.min(1.35, hvacServiceRatio));
  const nextTemp = currentIndoorTempC + (passiveDrift - activeCooling) * dtHours;

  return Number(Math.max(22.0, Math.min(52, nextTemp)).toFixed(2));
}

/**
 * Maps indoor WBGT (C) to physiological heat-risk score (0..100).
 * Critical threshold: WBGT >= 28C (stress), >= 31C (severe heatstroke danger), >= 33C (lethal limit).
 */
export function computeHeatRiskScore(indoorWbgtC: number, vulnerableRatio: number): number {
  if (indoorWbgtC <= 25.5) {
    return Number(Math.max(0, (indoorWbgtC - 21) * 3.5).toFixed(1));
  }
  const baseSeverity =
    indoorWbgtC <= 28.5
      ? 16 + ((indoorWbgtC - 25.5) / 3.0) * 26
      : indoorWbgtC <= 31.5
        ? 42 + ((indoorWbgtC - 28.5) / 3.0) * 33
        : 75 + Math.min(25, ((indoorWbgtC - 31.5) / 2.5) * 25);

  const vulnerabilityAmplifier = 1 + Math.min(0.25, vulnerableRatio * 0.45);
  return Number(Math.min(100, baseSeverity * vulnerabilityAmplifier).toFixed(1));
}

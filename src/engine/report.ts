import { CounterfactualResult } from './types.js';

export function generateResilienceMarkdownReport(result: CounterfactualResult): string {
  const { scenario, parameters, baseline, helios, impactDelta } = result;

  return `# HeliosMesh Urban Socio-Thermal Resilience Report

**Scenario:** ${scenario.name} (${scenario.year})  
**Conditions:** ${scenario.minAmbientTempC}°C – ${scenario.peakAmbientTempC}°C (+${parameters.ambientTempOffsetC}°C offset), ${scenario.relativeHumidityPct + parameters.humidityOffsetPct}% RH, AI Compute Peak ×${scenario.aiComputeSpikeMultiplier}  
**Dispatch Policy:** AI Deferral Cap ${parameters.aiDeferralCapPct}% · V2G Participation ${parameters.v2gParticipationPct}% (Min SoC ${parameters.v2gMinSocPct}%) · BESS Reserve ${parameters.bessReservePct}% · Equity Weight ${parameters.equityProtectionWeight}

## Counterfactual Impact Summary (HeliosMesh vs. Passive Legacy Grid)

| Metric | Passive Legacy Grid | HeliosMesh Autonomous | Net Impact Delta |
| :--- | ---: | ---: | ---: |
| **Blackout Ward-Minutes** | ${baseline.summary.blackoutWardMinutes} min | ${helios.summary.blackoutWardMinutes} min | **-${impactDelta.blackoutMinutesPrevented} min prevented** |
| **Vulnerable Person-Hours at Risk** | ${baseline.summary.vulnerablePersonHoursAtRisk.toLocaleString()} hrs | ${helios.summary.vulnerablePersonHoursAtRisk.toLocaleString()} hrs | **-${impactDelta.vulnerablePersonHoursSaved.toLocaleString()} hrs saved** |
| **Estimated High-Risk Residents Protected** | — | — | **~${impactDelta.residentsProtectedEstimate.toLocaleString()} residents** |
| **Peak Indoor Temperature** | ${baseline.summary.peakIndoorTempC}°C | ${helios.summary.peakIndoorTempC}°C | **${(helios.summary.peakIndoorTempC - baseline.summary.peakIndoorTempC).toFixed(2)}°C** |
| **Peak Indoor WBGT** | ${baseline.summary.peakWbgtC}°C | ${helios.summary.peakWbgtC}°C | **${(helios.summary.peakWbgtC - baseline.summary.peakWbgtC).toFixed(2)}°C** |
| **Peak Substation Thermal Stress** | ${baseline.summary.peakTransformerStressPct}% | ${helios.summary.peakTransformerStressPct}% | **-${impactDelta.peakTransformerStressReductionPct}%** |
| **Substation Cascade Trips** | ${baseline.summary.substationTripsCount} | ${helios.summary.substationTripsCount} | **-${impactDelta.substationTripsPrevented} prevented** |
| **Equity-Weighted Service Score** | ${baseline.summary.equityScore}% | ${helios.summary.equityScore}% | **+${impactDelta.equityScoreGain} pts** |
| **Diesel Peaker CO₂ Emissions** | ${baseline.summary.co2EmissionsKg.toLocaleString()} kg | ${helios.summary.co2EmissionsKg.toLocaleString()} kg | **-${impactDelta.co2AvoidedKg.toLocaleString()} kg avoided** |
| **Composite Urban Resilience Index** | — | **${impactDelta.resilienceIndex} / 100** | — |

## Key Autonomous Interventions Log (Top 10)

${helios.events
  .slice(0, 10)
  .map((e) => `- **[${e.timeLabel}] (${e.category.toUpperCase()})** ${e.message}`)
  .join('\n')}
`;
}

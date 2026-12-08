import {
  PolicyAdvisorResponse,
  SensitivitySweepResult,
  runPolicyAdvisor,
  runSensitivitySweep
} from '../engine/copilot.js';
import { generateResilienceMarkdownReport } from '../engine/report.js';
import { runCounterfactualSimulation } from '../engine/simulator.js';
import { CounterfactualResult, SimulationParameters } from '../engine/types.js';

async function postJsonWithLocalFallback<T>(
  endpoint: string,
  payload: unknown,
  localFallback: () => T
): Promise<T> {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.includes('application/json')) {
      return (await res.json()) as T;
    }
  } catch {
    // Fall back to in-browser engine on static-only hosts (e.g., Netlify/Pages)
  }
  return localFallback();
}

export function simulateCounterfactualApi(
  parameters: SimulationParameters
): Promise<CounterfactualResult> {
  return postJsonWithLocalFallback('/api/simulate', parameters, () =>
    runCounterfactualSimulation(parameters)
  );
}

export function exportReportApi(
  parameters: SimulationParameters
): Promise<{ markdown: string; scenarioId: string }> {
  return postJsonWithLocalFallback('/api/report', parameters, () => {
    const result = runCounterfactualSimulation(parameters);
    return {
      scenarioId: result.scenario.id,
      markdown: generateResilienceMarkdownReport(result)
    };
  });
}

export function runSweepApi(
  parameters: SimulationParameters
): Promise<SensitivitySweepResult> {
  return postJsonWithLocalFallback('/api/sweep', parameters, () =>
    runSensitivitySweep(parameters)
  );
}

export function runAdvisorApi(
  query: string,
  parameters: SimulationParameters
): Promise<PolicyAdvisorResponse> {
  return postJsonWithLocalFallback('/api/advisor', { query, parameters }, () =>
    runPolicyAdvisor(query, parameters)
  );
}

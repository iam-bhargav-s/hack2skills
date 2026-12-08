import type { PolicyAdvisorResponse, SensitivitySweepResult } from '../engine/copilot.js';
import type { CounterfactualResult, SimulationParameters } from '../engine/types.js';

async function postJsonWithLazyFallback<T>(
  endpoint: string,
  payload: unknown,
  loadFallback: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.includes('application/json')) {
      return (await res.json()) as T;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall back to lazy-loaded in-browser kernel only on static-only hosts
  }
  return loadFallback();
}

export function simulateCounterfactualApi(
  parameters: SimulationParameters,
  signal?: AbortSignal
): Promise<CounterfactualResult> {
  return postJsonWithLazyFallback(
    '/api/simulate',
    parameters,
    async () => {
      const { runCounterfactualSimulation } = await import('../engine/simulator.js');
      return runCounterfactualSimulation(parameters);
    },
    signal
  );
}

export function exportReportApi(
  parameters: SimulationParameters,
  signal?: AbortSignal
): Promise<{ markdown: string; scenarioId: string }> {
  return postJsonWithLazyFallback(
    '/api/report',
    parameters,
    async () => {
      const [{ runCounterfactualSimulation }, { generateResilienceMarkdownReport }] =
        await Promise.all([import('../engine/simulator.js'), import('../engine/report.js')]);
      const result = runCounterfactualSimulation(parameters);
      return {
        scenarioId: result.scenario.id,
        markdown: generateResilienceMarkdownReport(result)
      };
    },
    signal
  );
}

export function runSweepApi(
  parameters: SimulationParameters,
  signal?: AbortSignal
): Promise<SensitivitySweepResult> {
  return postJsonWithLazyFallback(
    '/api/sweep',
    parameters,
    async () => {
      const { runSensitivitySweep } = await import('../engine/copilot.js');
      return runSensitivitySweep(parameters);
    },
    signal
  );
}

export function runAdvisorApi(
  query: string,
  parameters: SimulationParameters,
  signal?: AbortSignal
): Promise<PolicyAdvisorResponse> {
  return postJsonWithLazyFallback(
    '/api/advisor',
    { query, parameters },
    async () => {
      const { runPolicyAdvisor } = await import('../engine/copilot.js');
      return runPolicyAdvisor(query, parameters);
    },
    signal
  );
}

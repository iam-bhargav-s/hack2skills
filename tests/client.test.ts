import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  exportReportApi,
  runAdvisorApi,
  runSweepApi,
  simulateCounterfactualApi
} from '../src/client/apiClient.js';
import { DEFAULT_SIMULATION_PARAMETERS } from '../src/engine/scenarios.js';

describe('HeliosMesh Client API & Static-Host Fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses remote JSON response when backend API is available', async () => {
    const fakePayload = { ok: true, mocked: true };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(fakePayload), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      )
    );

    const res = await simulateCounterfactualApi(DEFAULT_SIMULATION_PARAMETERS);
    expect(res).toEqual(fakePayload);
  });

  it('falls back seamlessly to local engine when static host returns HTML', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' }
        })
      )
    );

    const sim = await simulateCounterfactualApi(DEFAULT_SIMULATION_PARAMETERS);
    expect(sim.scenario.id).toBe('heat-dome-ai-2030');
    expect(sim.impactDelta.residentsProtectedEstimate).toBeGreaterThan(0);

    const report = await exportReportApi(DEFAULT_SIMULATION_PARAMETERS);
    expect(report.markdown).toContain('HeliosMesh Urban Socio-Thermal Resilience Report');

    const sweep = await runSweepApi(DEFAULT_SIMULATION_PARAMETERS);
    expect(sweep.v2gCurve).toHaveLength(6);

    const advice = await runAdvisorApi('Optimize life safety', DEFAULT_SIMULATION_PARAMETERS);
    expect(advice.rootCauses).toHaveLength(3);
  });
});

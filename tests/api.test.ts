import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';

let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let baseUrl = '';

beforeAll(async () => {
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('HeliosMesh Express API', () => {
  it('GET /api/health returns ok status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { status: string; service: string };
    expect(data.status).toBe('ok');
    expect(data.service).toContain('HeliosMesh');
  });

  it('GET /api/topology returns substations, lines, wards, and scenarios', async () => {
    const res = await fetch(`${baseUrl}/api/topology`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      substations: unknown[];
      lines: unknown[];
      wards: unknown[];
      scenarios: unknown[];
    };
    expect(data.substations.length).toBe(4);
    expect(data.lines.length).toBe(5);
    expect(data.wards.length).toBe(8);
    expect(data.scenarios.length).toBe(4);
  });

  it('POST /api/simulate computes counterfactual results with sanitized inputs', async () => {
    const res = await fetch(`${baseUrl}/api/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenarioId: 'monsoon-humidity-blackout',
        ambientTempOffsetC: 1.5,
        v2gParticipationPct: 90
      })
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      scenario: { id: string };
      impactDelta: { blackoutMinutesPrevented: number; resilienceIndex: number };
    };
    expect(data.scenario.id).toBe('monsoon-humidity-blackout');
    expect(data.impactDelta.resilienceIndex).toBeGreaterThan(0);
  });

  it('POST /api/report returns downloadable markdown brief', async () => {
    const res = await fetch(`${baseUrl}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: 'ai-grid-oscillation-2031' })
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { markdown: string; resilienceIndex: number };
    expect(data.markdown).toContain('2031 Autonomous AI Cluster Surge');
    expect(data.resilienceIndex).toBeGreaterThan(50);
  });

  it('POST /api/sweep returns V2G and AI deferral sensitivity curves', async () => {
    const res = await fetch(`${baseUrl}/api/sweep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: 'heat-dome-ai-2030' })
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { v2gCurve: unknown[]; aiDeferralCurve: unknown[] };
    expect(data.v2gCurve).toHaveLength(6);
    expect(data.aiDeferralCurve).toHaveLength(5);
  });

  it('POST /api/advisor diagnoses bottlenecks and recommends policy overrides', async () => {
    const res = await fetch(`${baseUrl}/api/advisor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'Optimize policy if SUB-NORTH fails under extreme heat',
        parameters: { scenarioId: 'heat-dome-ai-2030' }
      })
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      diagnosis: string;
      rootCauses: unknown[];
      recommendedParameters: { manualTrippedSubstations?: string[] };
    };
    expect(data.diagnosis).toContain('Resilience Index');
    expect(data.rootCauses).toHaveLength(3);
    expect(data.recommendedParameters.manualTrippedSubstations).toContain('SUB-NORTH');
  });
});

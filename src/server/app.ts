import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPolicyAdvisor, runSensitivitySweep } from '../engine/copilot.js';
import { generateResilienceMarkdownReport } from '../engine/report.js';
import {
  CRISIS_SCENARIOS,
  DEFAULT_SIMULATION_PARAMETERS,
  TRANSMISSION_LINES,
  URBAN_SUBSTATIONS,
  URBAN_WARDS
} from '../engine/scenarios.js';
import { runCounterfactualSimulation } from '../engine/simulator.js';
import { SimulationParameters } from '../engine/types.js';

function sanitizeParameters(body: unknown): Partial<SimulationParameters> {
  if (!body || typeof body !== 'object') return {};
  const raw = body as Record<string, unknown>;
  const out: Partial<SimulationParameters> = {};

  if (typeof raw.scenarioId === 'string') out.scenarioId = raw.scenarioId;
  if (typeof raw.ambientTempOffsetC === 'number' && Number.isFinite(raw.ambientTempOffsetC)) {
    out.ambientTempOffsetC = Math.max(-6, Math.min(8, raw.ambientTempOffsetC));
  }
  if (typeof raw.humidityOffsetPct === 'number' && Number.isFinite(raw.humidityOffsetPct)) {
    out.humidityOffsetPct = Math.max(-25, Math.min(25, raw.humidityOffsetPct));
  }
  if (typeof raw.aiDeferralCapPct === 'number' && Number.isFinite(raw.aiDeferralCapPct)) {
    out.aiDeferralCapPct = Math.max(0, Math.min(95, raw.aiDeferralCapPct));
  }
  if (typeof raw.v2gParticipationPct === 'number' && Number.isFinite(raw.v2gParticipationPct)) {
    out.v2gParticipationPct = Math.max(0, Math.min(100, raw.v2gParticipationPct));
  }
  if (typeof raw.bessReservePct === 'number' && Number.isFinite(raw.bessReservePct)) {
    out.bessReservePct = Math.max(5, Math.min(40, raw.bessReservePct));
  }
  if (typeof raw.v2gMinSocPct === 'number' && Number.isFinite(raw.v2gMinSocPct)) {
    out.v2gMinSocPct = Math.max(15, Math.min(50, raw.v2gMinSocPct));
  }
  if (typeof raw.equityProtectionWeight === 'number' && Number.isFinite(raw.equityProtectionWeight)) {
    out.equityProtectionWeight = Math.max(0, Math.min(1, raw.equityProtectionWeight));
  }
  if (Array.isArray(raw.manualTrippedSubstations)) {
    out.manualTrippedSubstations = raw.manualTrippedSubstations.filter(
      (id): id is string => typeof id === 'string'
    );
  }

  return out;
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'HeliosMesh Urban Resilience Engine',
      version: '1.0.0'
    });
  });

  app.get('/api/topology', (_req, res) => {
    res.json({
      substations: URBAN_SUBSTATIONS,
      lines: TRANSMISSION_LINES,
      wards: URBAN_WARDS,
      scenarios: CRISIS_SCENARIOS,
      defaultParameters: DEFAULT_SIMULATION_PARAMETERS
    });
  });

  app.get('/api/scenarios', (_req, res) => {
    res.json({ scenarios: CRISIS_SCENARIOS });
  });

  app.post('/api/simulate', (req, res) => {
    const params = sanitizeParameters(req.body);
    const result = runCounterfactualSimulation(params);
    res.json(result);
  });

  app.post('/api/report', (req, res) => {
    const params = sanitizeParameters(req.body);
    const result = runCounterfactualSimulation(params);
    const markdown = generateResilienceMarkdownReport(result);
    res.json({
      scenarioId: result.scenario.id,
      resilienceIndex: result.impactDelta.resilienceIndex,
      markdown,
      summary: {
        baseline: result.baseline.summary,
        helios: result.helios.summary,
        impactDelta: result.impactDelta
      }
    });
  });

  app.post('/api/sweep', (req, res) => {
    const params = sanitizeParameters(req.body);
    const sweep = runSensitivitySweep(params);
    res.json(sweep);
  });

  app.post('/api/advisor', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const query = typeof body.query === 'string' && body.query.trim().length > 0
      ? body.query.trim().slice(0, 300)
      : 'Optimize policy for maximum life-safety resilience';
    const params = sanitizeParameters(body.parameters ?? body);
    const advice = runPolicyAdvisor(query, params);
    res.json(advice);
  });

  // Serve built Vite static client in production when present
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistDir = path.resolve(__dirname, '../../client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return app;
}

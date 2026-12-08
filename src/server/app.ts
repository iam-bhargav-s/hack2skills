import compression from 'compression';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPolicyAdvisor, runSensitivitySweep } from '../engine/copilot.js';
import { generateResilienceMarkdownReport } from '../engine/report.js';
import {
  CRISIS_SCENARIOS,
  DEFAULT_SIMULATION_PARAMETERS,
  SCENARIO_MAP,
  TRANSMISSION_LINES,
  URBAN_SUBSTATIONS,
  URBAN_WARDS
} from '../engine/scenarios.js';
import { runCounterfactualSimulation } from '../engine/simulator.js';
import { SimulationParameters } from '../engine/types.js';

type NumericParamKey = Exclude<
  keyof SimulationParameters,
  'scenarioId' | 'manualTrippedSubstations'
>;

const NUMERIC_BOUNDS: Readonly<Record<NumericParamKey, readonly [number, number]>> = {
  ambientTempOffsetC: [-6, 8],
  humidityOffsetPct: [-25, 25],
  aiDeferralCapPct: [0, 95],
  v2gParticipationPct: [0, 100],
  bessReservePct: [5, 40],
  v2gMinSocPct: [15, 50],
  equityProtectionWeight: [0, 1]
};

const VALID_SUBSTATION_IDS = new Set(URBAN_SUBSTATIONS.map((s) => s.id));

/**
 * Validates and clamps untrusted request parameters to physically safe bounds.
 */
export function sanitizeParameters(body: unknown): Partial<SimulationParameters> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  const raw = body as Record<string, unknown>;
  const out: Partial<SimulationParameters> = {};

  if (typeof raw.scenarioId === 'string' && SCENARIO_MAP.has(raw.scenarioId)) {
    out.scenarioId = raw.scenarioId;
  }

  for (const [key, [min, max]] of Object.entries(NUMERIC_BOUNDS) as [
    NumericParamKey,
    readonly [number, number]
  ][]) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = Math.max(min, Math.min(max, val));
    }
  }

  if (Array.isArray(raw.manualTrippedSubstations)) {
    out.manualTrippedSubstations = raw.manualTrippedSubstations.filter(
      (id): id is string => typeof id === 'string' && VALID_SUBSTATION_IDS.has(id)
    );
  }

  return out;
}

function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());
  app.use(securityHeaders);
  app.use(express.json({ limit: '100kb' }));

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
    res.json(runCounterfactualSimulation(params));
  });

  app.post('/api/report', (req, res) => {
    const params = sanitizeParameters(req.body);
    const result = runCounterfactualSimulation(params);
    res.json({
      scenarioId: result.scenario.id,
      resilienceIndex: result.impactDelta.resilienceIndex,
      markdown: generateResilienceMarkdownReport(result),
      summary: {
        baseline: result.baseline.summary,
        helios: result.helios.summary,
        impactDelta: result.impactDelta
      }
    });
  });

  app.post('/api/sweep', (req, res) => {
    const params = sanitizeParameters(req.body);
    res.json(runSensitivitySweep(params));
  });

  app.post('/api/advisor', (req, res) => {
    const body = (
      req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}
    ) as Record<string, unknown>;
    const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
    const cleanQuery =
      rawQuery.length > 0
        ? rawQuery.replace(/[<>]/g, '').slice(0, 300)
        : 'Optimize policy for maximum life-safety resilience';
    const params = sanitizeParameters(body.parameters ?? body);
    res.json(runPolicyAdvisor(cleanQuery, params));
  });

  // Return clean JSON 400 on malformed JSON bodies without exposing stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request body' });
      return;
    }
    next(err);
  });

  // Serve built Vite static client in production when present
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistDir = path.resolve(__dirname, '../client');
  if (fs.existsSync(clientDistDir)) {
    app.use(
      '/assets',
      express.static(path.join(clientDistDir, 'assets'), { maxAge: '1y', immutable: true })
    );
    app.use(express.static(clientDistDir, { index: false }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return app;
}

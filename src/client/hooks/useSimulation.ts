import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SIMULATION_PARAMETERS } from '../../engine/scenarios.js';
import { CounterfactualResult, SimulationParameters } from '../../engine/types.js';
import { exportReportApi, simulateCounterfactualApi } from '../apiClient.ts';

/**
 * Manages simulation parameters, debounced counterfactual execution with AbortController,
 * 24-hour timeline playback, and Markdown brief export.
 */
export function useSimulation() {
  const [parameters, setParameters] = useState<SimulationParameters>(DEFAULT_SIMULATION_PARAMETERS);
  const [result, setResult] = useState<CounterfactualResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [currentTickIdx, setCurrentTickIdx] = useState<number>(62);
  const [playing, setPlaying] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  const runSimulation = useCallback(async (params: SimulationParameters, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await simulateCounterfactualApi(params, signal);
      setResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Simulation request failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void runSimulation(parameters, controller.signal);
    }, 80);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [parameters, runSimulation]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setCurrentTickIdx((prev) => (prev >= 95 ? 0 : prev + 1));
    }, 260);
    return () => clearInterval(id);
  }, [playing]);

  const toggleSubstationFault = useCallback((substationId: string) => {
    setParameters((prev) => {
      const exists = prev.manualTrippedSubstations.includes(substationId);
      return {
        ...prev,
        manualTrippedSubstations: exists
          ? prev.manualTrippedSubstations.filter((id) => id !== substationId)
          : [...prev.manualTrippedSubstations, substationId]
      };
    });
  }, []);

  const exportReport = useCallback(async () => {
    setExporting(true);
    try {
      const data = await exportReportApi(parameters);
      const blob = new Blob([data.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `heliosmesh-resilience-${data.scenarioId}.md`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }, [parameters]);

  const startCrisisPeakReplay = useCallback(() => {
    setCurrentTickIdx(44);
    setPlaying(true);
  }, []);

  return {
    parameters,
    setParameters,
    result,
    loading,
    error,
    currentTickIdx,
    setCurrentTickIdx,
    playing,
    setPlaying,
    exporting,
    toggleSubstationFault,
    exportReport,
    startCrisisPeakReplay
  };
}

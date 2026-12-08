import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/client/App.tsx';
import { CounterfactualLab } from '../src/client/components/CounterfactualLab.tsx';
import { ErrorBoundary } from '../src/client/components/ErrorBoundary.tsx';
import { FutureImpactView } from '../src/client/components/FutureImpactView.tsx';
import { PolicyControls } from '../src/client/components/PolicyControls.tsx';
import { runCounterfactualSimulation } from '../src/engine/simulator.js';

describe('HeliosMesh React UI & Accessibility Flow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders App landmarks, KPI cards, playback, node inspector, and mode toggling', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('HeliosMesh');

    await waitFor(() => {
      expect(screen.getByTestId('kpi-resilience')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('mode-baseline'));
    expect(screen.getByTestId('kpi-resilience')).toHaveTextContent('Passive Grid Equity Score');

    await user.click(screen.getByTestId('mode-helios'));
    expect(screen.getByTestId('kpi-resilience')).toHaveTextContent('Urban Resilience Index');

    await user.click(screen.getByRole('button', { name: /2031 AI Surge/i }));
    expect(screen.getByText(/Autonomous AI Cluster Surge/i)).toBeInTheDocument();

    // Exercise playback controls, scrubber, keyboard canvas nav, and substation fault injection
    await user.click(screen.getByRole('button', { name: /Play 24h/i }));
    await user.click(screen.getByRole('button', { name: /Pause/i }));
    await user.click(screen.getByRole('button', { name: /Peak Demo/i }));
    await user.click(screen.getByRole('button', { name: /Pause/i }));

    const scrubber = screen.getByLabelText(/24-hour simulation timeline scrubber/i);
    fireEvent.change(scrubber, { target: { value: '12' } });

    const nodeSelect = screen.getByLabelText(/Select city ward or substation to inspect/i);
    await user.selectOptions(nodeSelect, 'substation:SUB-NORTH');
    expect(screen.getByText(/Transformer Loading/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Inject Fault/i }));

    const canvas = screen.getByLabelText(/Interactive city power and thermal topology map/i);
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    fireEvent.keyDown(canvas, { key: 'ArrowLeft' });
    fireEvent.keyDown(canvas, { key: 'f' });
  });

  it('switches across Impact Comparison, Policy & AI Copilot, and 2030 Mission tabs', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('kpi-resilience')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Impact Comparison/i }));
    await waitFor(() => {
      expect(screen.getByText(/Paired Counterfactual Impact Proof/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Policy & AI Copilot/i }));
    await waitFor(() => {
      expect(screen.getByText(/Autonomous Grid Policy Copilot/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /2030 Mission & Scale/i }));
    await waitFor(() => {
      expect(screen.getByText(/5-Year Global Scale Impact Simulator/i)).toBeInTheDocument();
    });
  });

  it('renders CounterfactualLab sorting, export, and FutureImpactView scalability sliders', async () => {
    const user = userEvent.setup();
    const result = runCounterfactualSimulation({ scenarioId: 'heat-dome-ai-2030' });
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(<CounterfactualLab result={result} onExportReport={onExport} exporting={false} />);
    await user.click(screen.getByRole('button', { name: /Sort by Baseline WBGT/i }));
    await user.click(screen.getByRole('button', { name: /Sort by Equity Priority/i }));
    await user.click(screen.getByRole('button', { name: /Download Markdown Resilience Brief/i }));
    expect(onExport).toHaveBeenCalledTimes(1);

    render(<FutureImpactView result={result} />);
    const citiesSlider = screen.getByLabelText(/Deploying Municipalities/i);
    const daysSlider = screen.getByLabelText(/Severe Heat-Peak Days/i);
    fireEvent.change(citiesSlider, { target: { value: '80' } });
    fireEvent.change(daysSlider, { target: { value: '25' } });
    expect(screen.getByText(/80 cities/i)).toBeInTheDocument();
    expect(screen.getByText(/25 days\/yr/i)).toBeInTheDocument();
  });

  it('renders PolicyControls sliders, sensitivity sweep tables, copilot presets, and fault toggles', async () => {
    const user = userEvent.setup();
    const result = runCounterfactualSimulation({ scenarioId: 'heat-dome-ai-2030' });
    const onChange = vi.fn();

    render(
      <PolicyControls
        parameters={result.parameters}
        substations={result.substations}
        onChange={onChange}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Apply Recommended Policy/i })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText(/EV V2G Participation Sweep/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Apply Recommended Policy/i }));
    await user.click(screen.getByRole('button', { name: /What if humidity rises/i }));
    await user.click(screen.getByRole('button', { name: /Reset Defaults/i }));

    const queryInput = screen.getByLabelText(/Ask a grid what-if question/i);
    await user.clear(queryInput);
    await user.type(queryInput, 'Extreme heat stress');
    await user.click(screen.getByRole('button', { name: /Run Diagnostic & Optimize/i }));

    const heatSlider = screen.getByLabelText(/Ambient Heat Anomaly Offset/i);
    fireEvent.change(heatSlider, { target: { value: '3' } });

    await user.click(screen.getByRole('button', { name: /SUB-NORTH/i }));
    expect(onChange).toHaveBeenCalled();
  });

  it('catches rendering errors gracefully in ErrorBoundary and recovers on Reload', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;
    const MaybeBroken = () => {
      if (shouldThrow) throw new Error('Test boom');
      return <div>Recovered studio</div>;
    };
    render(
      <ErrorBoundary>
        <MaybeBroken />
      </ErrorBoundary>
    );
    expect(screen.getByText(/Simulation Studio Recovery/i)).toBeInTheDocument();
    expect(screen.getByText(/Test boom/i)).toBeInTheDocument();

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: /Reload Studio/i }));
    expect(screen.getByText(/Recovered studio/i)).toBeInTheDocument();
    consoleSpy.mockRestore();
  });
});

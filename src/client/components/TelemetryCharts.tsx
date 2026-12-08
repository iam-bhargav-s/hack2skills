import React from 'react';
import { SimulationTick } from '../../engine/types.js';

interface TelemetryChartsProps {
  baselineTicks: SimulationTick[];
  heliosTicks: SimulationTick[];
  activeTicks: SimulationTick[];
  currentTick: number;
  mode: 'baseline' | 'helios';
}

function buildPolyline(
  values: number[],
  width: number,
  height: number,
  padX: number,
  padY: number,
  minVal: number,
  maxVal: number
): string {
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const span = Math.max(0.001, maxVal - minVal);
  return values
    .map((v, idx) => {
      const x = padX + (idx / Math.max(1, values.length - 1)) * innerW;
      const y = padY + innerH - ((v - minVal) / span) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const TelemetryCharts: React.FC<TelemetryChartsProps> = ({
  baselineTicks,
  heliosTicks,
  activeTicks,
  currentTick,
  mode
}) => {
  const w = 520;
  const h = 190;
  const padX = 42;
  const padY = 18;

  // Chart 1: Demand vs Served vs Clean Flexibility
  const demandSeries = activeTicks.map((t) => t.totalDemandMW);
  const servedSeries = activeTicks.map((t) => t.totalServedMW);
  const flexSeries = activeTicks.map(
    (t) => t.totalSolarMW + t.totalBessDischargeMW + t.totalV2gDischargeMW + t.totalAiDeferredMW
  );
  const maxMW = Math.max(380, ...demandSeries) * 1.08;

  // Chart 2: Peak Ward Indoor WBGT (Baseline vs Helios)
  const peakBaseWbgt = baselineTicks.map((t) =>
    Math.max(...Object.values(t.wards).map((ward) => ward.wbgtC))
  );
  const peakHeliosWbgt = heliosTicks.map((t) =>
    Math.max(...Object.values(t.wards).map((ward) => ward.wbgtC))
  );
  const minWbgt = 19;
  const maxWbgt = Math.max(36, ...peakBaseWbgt, ...peakHeliosWbgt) + 1;

  const cursorX = padX + (currentTick / 95) * (w - padX * 2);
  const dangerY = padY + (h - padY * 2) - ((29.2 - minWbgt) / (maxWbgt - minWbgt)) * (h - padY * 2);

  return (
    <div className="charts-grid">
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">24h Grid Load &amp; Clean Flexibility ({mode === 'helios' ? 'HeliosMesh' : 'Baseline'})</div>
            <div className="panel-subtitle">Raw Demand vs. Served MW vs. Solar + BESS + V2G + AI Shift</div>
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }}>
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padY + (h - padY * 2) * (1 - frac);
            return (
              <g key={frac}>
                <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#1d2b42" strokeWidth="1" />
                <text x={6} y={y + 4} fill="#647999" fontSize="10">
                  {Math.round(maxMW * frac)}
                </text>
              </g>
            );
          })}
          <polyline
            fill="none"
            stroke="#94a3b8"
            strokeWidth="2"
            strokeDasharray="4 3"
            points={buildPolyline(demandSeries, w, h, padX, padY, 0, maxMW)}
          />
          <polyline
            fill="none"
            stroke={mode === 'helios' ? '#10b981' : '#ff5247'}
            strokeWidth="2.4"
            points={buildPolyline(servedSeries, w, h, padX, padY, 0, maxMW)}
          />
          <polyline
            fill="none"
            stroke="#00e5ff"
            strokeWidth="2.2"
            points={buildPolyline(flexSeries, w, h, padX, padY, 0, maxMW)}
          />
          <line x1={cursorX} y1={padY} x2={cursorX} y2={h - padY} stroke="#ffffff" strokeOpacity="0.65" strokeDasharray="3 3" />
          <text x={padX} y={h - 3} fill="#647999" fontSize="10">00:00</text>
          <text x={w / 2 - 12} y={h - 3} fill="#647999" fontSize="10">12:00</text>
          <text x={w - padX - 24} y={h - 3} fill="#647999" fontSize="10">23:45</text>
        </svg>
        <div className="canvas-legend" style={{ borderTop: 'none', padding: '0 4px', background: 'transparent' }}>
          <span className="legend-item"><span className="dot" style={{ background: '#94a3b8' }} /> Raw Demand MW</span>
          <span className="legend-item"><span className="dot" style={{ background: mode === 'helios' ? '#10b981' : '#ff5247' }} /> Served MW</span>
          <span className="legend-item"><span className="dot" style={{ background: '#00e5ff' }} /> Clean Flex (Solar+BESS+V2G+AI)</span>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">Peak Ward Indoor WBGT Trajectory (Baseline vs. HeliosMesh)</div>
            <div className="panel-subtitle">Counterfactual indoor heat-stroke lethality comparison across 24h</div>
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }}>
          {[22, 26, 30, 34].map((temp) => {
            if (temp > maxWbgt) return null;
            const y = padY + (h - padY * 2) - ((temp - minWbgt) / (maxWbgt - minWbgt)) * (h - padY * 2);
            return (
              <g key={temp}>
                <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#1d2b42" strokeWidth="1" />
                <text x={6} y={y + 4} fill="#647999" fontSize="10">
                  {temp}°C
                </text>
              </g>
            );
          })}
          <line
            x1={padX}
            y1={dangerY}
            x2={w - padX}
            y2={dangerY}
            stroke="#f59e0b"
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />
          <text x={w - padX - 115} y={dangerY - 4} fill="#fbbf24" fontSize="9.5">
            29.2°C Danger Threshold
          </text>
          <polyline
            fill="none"
            stroke="#ff5247"
            strokeWidth="2.4"
            points={buildPolyline(peakBaseWbgt, w, h, padX, padY, minWbgt, maxWbgt)}
          />
          <polyline
            fill="none"
            stroke="#00e5ff"
            strokeWidth="2.6"
            points={buildPolyline(peakHeliosWbgt, w, h, padX, padY, minWbgt, maxWbgt)}
          />
          <line x1={cursorX} y1={padY} x2={cursorX} y2={h - padY} stroke="#ffffff" strokeOpacity="0.65" strokeDasharray="3 3" />
          <text x={padX} y={h - 3} fill="#647999" fontSize="10">00:00</text>
          <text x={w / 2 - 12} y={h - 3} fill="#647999" fontSize="10">12:00</text>
          <text x={w - padX - 24} y={h - 3} fill="#647999" fontSize="10">23:45</text>
        </svg>
        <div className="canvas-legend" style={{ borderTop: 'none', padding: '0 4px', background: 'transparent' }}>
          <span className="legend-item"><span className="dot" style={{ background: '#ff5247' }} /> Passive Legacy Grid Peak WBGT</span>
          <span className="legend-item"><span className="dot" style={{ background: '#00e5ff' }} /> HeliosMesh Peak WBGT</span>
        </div>
      </div>
    </div>
  );
};

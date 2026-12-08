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
  const w = 540;
  const h = 210;
  const padX = 46;
  const padY = 20;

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
  const minWbgt = 16;
  const maxWbgt = Math.max(36, ...peakBaseWbgt, ...peakHeliosWbgt) + 1.5;

  const cursorX = padX + (currentTick / 95) * (w - padX * 2);
  const dangerY = padY + (h - padY * 2) - ((29.2 - minWbgt) / (maxWbgt - minWbgt)) * (h - padY * 2);

  return (
    <div className="charts-grid">
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              24h City Power Balance ({mode === 'helios' ? 'HeliosMesh Active' : 'Passive Grid'})
            </div>
            <div className="panel-subtitle">
              Total demand vs. served load and clean flexibility dispatched (Solar + BESS + V2G + AI Shift)
            </div>
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="24-hour power balance chart">
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padY + (h - padY * 2) * (1 - frac);
            return (
              <g key={frac}>
                <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#1d2b42" strokeWidth="1" />
                <text x={6} y={y + 4} fill="#6b80a1" fontSize="10.5">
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
            strokeWidth="2.5"
            points={buildPolyline(servedSeries, w, h, padX, padY, 0, maxMW)}
          />
          <polyline
            fill="none"
            stroke="#00e5ff"
            strokeWidth="2.2"
            points={buildPolyline(flexSeries, w, h, padX, padY, 0, maxMW)}
          />
          <line x1={cursorX} y1={padY} x2={cursorX} y2={h - padY} stroke="#ffffff" strokeOpacity="0.6" strokeDasharray="3 3" />
          <text x={padX} y={h - 4} fill="#6b80a1" fontSize="10.5">00:00</text>
          <text x={w / 2 - 14} y={h - 4} fill="#6b80a1" fontSize="10.5">12:00</text>
          <text x={w - padX - 28} y={h - 4} fill="#6b80a1" fontSize="10.5">23:45</text>
        </svg>
        <div className="canvas-legend" style={{ borderTop: 'none', padding: '0 4px', background: 'transparent' }}>
          <span className="legend-item"><span className="dot" style={{ background: '#94a3b8' }} /> Raw Demand (MW)</span>
          <span className="legend-item"><span className="dot" style={{ background: mode === 'helios' ? '#10b981' : '#ff5247' }} /> Served Power (MW)</span>
          <span className="legend-item"><span className="dot" style={{ background: '#00e5ff' }} /> Clean Flex Stack (MW)</span>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">Indoor Heat-Stroke Danger (Peak Ward WBGT)</div>
            <div className="panel-subtitle">
              Compares worst-case indoor Wet-Bulb Globe Temp across 24h (safe zone &lt; 29.2°C)
            </div>
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Indoor WBGT comparison chart">
          {/* Danger zone tint above 29.2C */}
          <rect
            x={padX}
            y={padY}
            width={w - padX * 2}
            height={Math.max(0, dangerY - padY)}
            fill="rgba(255, 82, 71, 0.08)"
          />
          {[18, 22, 26, 30, 34].map((temp) => {
            if (temp > maxWbgt) return null;
            const y = padY + (h - padY * 2) - ((temp - minWbgt) / (maxWbgt - minWbgt)) * (h - padY * 2);
            return (
              <g key={temp}>
                <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#1d2b42" strokeWidth="1" />
                <text x={6} y={y + 4} fill="#6b80a1" fontSize="10.5">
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
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
          <text x={padX + 8} y={dangerY - 6} fill="#fbbf24" fontSize="10" fontWeight="600">
            29.2°C Critical Heat Danger Threshold
          </text>
          <polyline
            fill="none"
            stroke="#ff5247"
            strokeWidth="2.5"
            points={buildPolyline(peakBaseWbgt, w, h, padX, padY, minWbgt, maxWbgt)}
          />
          <polyline
            fill="none"
            stroke="#00e5ff"
            strokeWidth="2.6"
            points={buildPolyline(peakHeliosWbgt, w, h, padX, padY, minWbgt, maxWbgt)}
          />
          <line x1={cursorX} y1={padY} x2={cursorX} y2={h - padY} stroke="#ffffff" strokeOpacity="0.6" strokeDasharray="3 3" />
          <text x={padX} y={h - 4} fill="#6b80a1" fontSize="10.5">00:00</text>
          <text x={w / 2 - 14} y={h - 4} fill="#6b80a1" fontSize="10.5">12:00</text>
          <text x={w - padX - 28} y={h - 4} fill="#6b80a1" fontSize="10.5">23:45</text>
        </svg>
        <div className="canvas-legend" style={{ borderTop: 'none', padding: '0 4px', background: 'transparent' }}>
          <span className="legend-item"><span className="dot" style={{ background: '#ff5247' }} /> Passive Legacy Grid (Danger Spike)</span>
          <span className="legend-item"><span className="dot" style={{ background: '#00e5ff' }} /> HeliosMesh Autonomous (Protected)</span>
        </div>
      </div>
    </div>
  );
};

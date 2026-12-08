import React, { memo, useMemo } from 'react';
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

export const TelemetryCharts: React.FC<TelemetryChartsProps> = memo(
  ({ baselineTicks, heliosTicks, activeTicks, currentTick, mode }) => {
    const w = 540;
    const h = 210;
    const padX = 46;
    const padY = 20;

    const { demandPoints, servedPoints, flexPoints, maxMW, sampleRows } = useMemo(() => {
      const demandSeries = activeTicks.map((t) => t.totalDemandMW);
      const servedSeries = activeTicks.map((t) => t.totalServedMW);
      const flexSeries = activeTicks.map(
        (t) => t.totalSolarMW + t.totalBessDischargeMW + t.totalV2gDischargeMW + t.totalAiDeferredMW
      );
      const peak = Math.max(380, ...demandSeries) * 1.08;
      const rows = [24, 48, 62, 76].map((idx) => {
        const active = activeTicks[idx] ?? activeTicks[0];
        const base = baselineTicks[idx] ?? baselineTicks[0];
        const helios = heliosTicks[idx] ?? heliosTicks[0];
        return {
          timeLabel: active.timeLabel,
          demandMW: active.totalDemandMW,
          servedMW: active.totalServedMW,
          basePeakWbgt: Math.max(...Object.values(base.wards).map((ward) => ward.wbgtC)),
          heliosPeakWbgt: Math.max(...Object.values(helios.wards).map((ward) => ward.wbgtC))
        };
      });
      return {
        demandPoints: buildPolyline(demandSeries, w, h, padX, padY, 0, peak),
        servedPoints: buildPolyline(servedSeries, w, h, padX, padY, 0, peak),
        flexPoints: buildPolyline(flexSeries, w, h, padX, padY, 0, peak),
        maxMW: peak,
        sampleRows: rows
      };
    }, [activeTicks, baselineTicks, heliosTicks]);

    const minWbgt = 16;
    const { baseWbgtPoints, heliosWbgtPoints, maxWbgt } = useMemo(() => {
      const peakBaseWbgt = baselineTicks.map((t) =>
        Math.max(...Object.values(t.wards).map((ward) => ward.wbgtC))
      );
      const peakHeliosWbgt = heliosTicks.map((t) =>
        Math.max(...Object.values(t.wards).map((ward) => ward.wbgtC))
      );
      const peak = Math.max(36, ...peakBaseWbgt, ...peakHeliosWbgt) + 1.5;
      return {
        baseWbgtPoints: buildPolyline(peakBaseWbgt, w, h, padX, padY, minWbgt, peak),
        heliosWbgtPoints: buildPolyline(peakHeliosWbgt, w, h, padX, padY, minWbgt, peak),
        maxWbgt: peak
      };
    }, [baselineTicks, heliosTicks]);

    const cursorX = padX + (currentTick / 95) * (w - padX * 2);
    const dangerY =
      padY + (h - padY * 2) - ((29.2 - minWbgt) / (maxWbgt - minWbgt)) * (h - padY * 2);

    return (
      <div className="stack-md">
        <div className="charts-grid">
          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">
                  24h City Power Balance ({mode === 'helios' ? 'HeliosMesh Active' : 'Passive Grid'}
                  )
                </h2>
                <div className="panel-subtitle">
                  Total demand vs. served load and clean flexibility dispatched (Solar + BESS + V2G
                  + AI Shift)
                </div>
              </div>
            </div>
            <svg
              viewBox={`0 0 ${w} ${h}`}
              style={{ width: '100%', height: 'auto' }}
              role="img"
              aria-label="24-hour power balance chart"
            >
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const y = padY + (h - padY * 2) * (1 - frac);
                return (
                  <g key={frac}>
                    <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#1d2b42" strokeWidth="1" />
                    <text x={6} y={y + 4} fill="#8ca3c4" fontSize="10.5">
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
                points={demandPoints}
              />
              <polyline
                fill="none"
                stroke={mode === 'helios' ? '#10b981' : '#ff5d52'}
                strokeWidth="2.5"
                points={servedPoints}
              />
              <polyline fill="none" stroke="#00e5ff" strokeWidth="2.2" points={flexPoints} />
              <line
                x1={cursorX}
                y1={padY}
                x2={cursorX}
                y2={h - padY}
                stroke="#ffffff"
                strokeOpacity="0.6"
                strokeDasharray="3 3"
              />
              <text x={padX} y={h - 4} fill="#8ca3c4" fontSize="10.5">
                00:00
              </text>
              <text x={w / 2 - 14} y={h - 4} fill="#8ca3c4" fontSize="10.5">
                12:00
              </text>
              <text x={w - padX - 28} y={h - 4} fill="#8ca3c4" fontSize="10.5">
                23:45
              </text>
            </svg>
            <div className="chart-legend">
              <span className="legend-item">
                <span className="dot" style={{ background: '#94a3b8' }} /> Raw Demand (MW)
              </span>
              <span className="legend-item">
                <span
                  className="dot"
                  style={{ background: mode === 'helios' ? '#10b981' : '#ff5d52' }}
                />{' '}
                Served Power (MW)
              </span>
              <span className="legend-item">
                <span className="dot" style={{ background: '#00e5ff' }} /> Clean Flex Stack (MW)
              </span>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Indoor Heat-Stroke Danger (Peak Ward WBGT)</h2>
                <div className="panel-subtitle">
                  Compares worst-case indoor Wet-Bulb Globe Temp across 24h (safe zone &lt; 29.2°C)
                </div>
              </div>
            </div>
            <svg
              viewBox={`0 0 ${w} ${h}`}
              style={{ width: '100%', height: 'auto' }}
              role="img"
              aria-label="Indoor WBGT comparison chart"
            >
              <rect
                x={padX}
                y={padY}
                width={w - padX * 2}
                height={Math.max(0, dangerY - padY)}
                fill="rgba(255, 93, 82, 0.08)"
              />
              {[18, 22, 26, 30, 34].map((temp) => {
                if (temp > maxWbgt) return null;
                const y =
                  padY + (h - padY * 2) - ((temp - minWbgt) / (maxWbgt - minWbgt)) * (h - padY * 2);
                return (
                  <g key={temp}>
                    <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#1d2b42" strokeWidth="1" />
                    <text x={6} y={y + 4} fill="#8ca3c4" fontSize="10.5">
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
              <polyline fill="none" stroke="#ff5d52" strokeWidth="2.5" points={baseWbgtPoints} />
              <polyline fill="none" stroke="#00e5ff" strokeWidth="2.6" points={heliosWbgtPoints} />
              <line
                x1={cursorX}
                y1={padY}
                x2={cursorX}
                y2={h - padY}
                stroke="#ffffff"
                strokeOpacity="0.6"
                strokeDasharray="3 3"
              />
              <text x={padX} y={h - 4} fill="#8ca3c4" fontSize="10.5">
                00:00
              </text>
              <text x={w / 2 - 14} y={h - 4} fill="#8ca3c4" fontSize="10.5">
                12:00
              </text>
              <text x={w - padX - 28} y={h - 4} fill="#8ca3c4" fontSize="10.5">
                23:45
              </text>
            </svg>
            <div className="chart-legend">
              <span className="legend-item">
                <span className="dot" style={{ background: '#ff5d52' }} /> Passive Legacy Grid
                (Danger Spike)
              </span>
              <span className="legend-item">
                <span className="dot" style={{ background: '#00e5ff' }} /> HeliosMesh Autonomous
                (Protected)
              </span>
            </div>
          </div>
        </div>

        {/* Accessible Text/Table Alternative for Screen Readers */}
        <details className="panel" style={{ padding: '12px 18px' }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
            Accessible Telemetry Data Table (24h Key Checkpoints)
          </summary>
          <table className="data-table" style={{ marginTop: 10 }}>
            <thead>
              <tr>
                <th>Time</th>
                <th>Raw Demand</th>
                <th>Served Power</th>
                <th>Baseline Peak WBGT</th>
                <th>Helios Peak WBGT</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {sampleRows.map((row) => (
                <tr key={row.timeLabel}>
                  <td>{row.timeLabel}</td>
                  <td>{row.demandMW.toFixed(1)} MW</td>
                  <td>{row.servedMW.toFixed(1)} MW</td>
                  <td className={row.basePeakWbgt >= 29.2 ? 'c-crimson' : ''}>
                    {row.basePeakWbgt.toFixed(1)}°C
                  </td>
                  <td className="c-cyan">{row.heliosPeakWbgt.toFixed(1)}°C</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    );
  }
);
TelemetryCharts.displayName = 'TelemetryCharts';

import React, { useEffect, useRef } from 'react';
import {
  SimulationTick,
  Substation,
  TransmissionLine,
  UrbanWard
} from '../../engine/types.js';

interface CityTwinCanvasProps {
  substations: Substation[];
  lines: TransmissionLine[];
  wards: UrbanWard[];
  tickState: SimulationTick;
  selectedId: string;
  mode: 'baseline' | 'helios';
  onSelectNode: (id: string, kind: 'ward' | 'substation') => void;
  onToggleSubstationFault: (substationId: string) => void;
}

export const CityTwinCanvas: React.FC<CityTwinCanvasProps> = ({
  substations,
  lines,
  wards,
  tickState,
  selectedId,
  mode,
  onSelectNode,
  onToggleSubstationFault
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(0);

  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        rafId = requestAnimationFrame(render);
        return;
      }

      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;

      const toX = (nx: number) => (nx / 100) * (w - 80) + 40;
      const toY = (ny: number) => (ny / 100) * (h - 70) + 35;

      // 1. Background & tactical radar grid
      ctx.fillStyle = '#060a11';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(38, 58, 90, 0.25)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 30; gy < h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Subtle sector watermarks for instant orientation
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.font = '700 10px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('NORTH · AI & FINANCIAL CORE', 18, h - 14);
      ctx.textAlign = 'right';
      ctx.fillText('EAST · SENIOR & DENSE HOUSING', w - 18, 22);
      ctx.fillText('SOUTH · MEDICAL & COMMUNITY HUB', w - 18, h - 14);

      phaseRef.current = (phaseRef.current + 0.014) % 1;
      const phase = phaseRef.current;

      const subMap = new Map(substations.map((s) => [s.id, s]));

      // 2. Feeder lines from substations to wards
      for (const ward of wards) {
        const sub = subMap.get(ward.substationId);
        if (!sub) continue;
        const wardState = tickState.wards[ward.id];
        const subState = tickState.substations[sub.id];
        const sx = toX(sub.x);
        const sy = toY(sub.y);
        const wx = toX(ward.x);
        const wy = toY(ward.y);

        const isBlackout = wardState?.blackoutActive;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(wx, wy);
        ctx.strokeStyle = isBlackout
          ? 'rgba(255, 82, 71, 0.45)'
          : subState?.tripped
            ? 'rgba(245, 158, 11, 0.45)'
            : 'rgba(100, 145, 200, 0.28)';
        ctx.lineWidth = isBlackout ? 2 : 1.5;
        if (isBlackout) ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3. High-voltage transmission tie-lines + animated power-flow particles
      for (const lineState of tickState.lines) {
        const fromSub = subMap.get(lineState.from);
        const toSub = subMap.get(lineState.to);
        if (!fromSub || !toSub) continue;

        const x1 = toX(fromSub.x);
        const y1 = toY(fromSub.y);
        const x2 = toX(toSub.x);
        const y2 = toY(toSub.y);

        const stressed = lineState.loadingRatio > 0.78;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = stressed
          ? 'rgba(245, 158, 11, 0.75)'
          : Math.abs(lineState.flowMW) > 0.5
            ? 'rgba(0, 229, 255, 0.55)'
            : 'rgba(56, 84, 124, 0.5)';
        ctx.lineWidth = Math.abs(lineState.flowMW) > 0.5 ? 3 : 2;
        ctx.stroke();

        // Animated flow packets along active tie-lines
        if (Math.abs(lineState.flowMW) > 0.4) {
          const dir = lineState.flowMW >= 0 ? 1 : -1;
          for (let i = 0; i < 3; i++) {
            const rawT = (phase + i / 3) % 1;
            const t = dir > 0 ? rawT : 1 - rawT;
            const px = x1 + (x2 - x1) * t;
            const py = y1 + (y2 - y1) * t;
            ctx.beginPath();
            ctx.arc(px, py, 3.3, 0, Math.PI * 2);
            ctx.fillStyle = stressed ? '#fbbf24' : '#00e5ff';
            ctx.fill();
          }

          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          ctx.fillStyle = 'rgba(7, 11, 18, 0.85)';
          ctx.fillRect(mx - 22, my - 9, 44, 16);
          ctx.fillStyle = stressed ? '#fbbf24' : '#80f1ff';
          ctx.font = '600 10px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${Math.abs(lineState.flowMW).toFixed(0)} MW`, mx, my + 2.5);
        }
      }

      // 4. Urban Wards (with thermal WBGT halo & DER indicators)
      for (const ward of wards) {
        const st = tickState.wards[ward.id];
        if (!st) continue;
        const cx = toX(ward.x);
        const cy = toY(ward.y);
        const isSelected = selectedId === ward.id;

        // Thermal danger aura
        const riskNorm = Math.min(1, Math.max(0, st.heatRiskScore / 100));
        const haloRadius = 24 + riskNorm * 26;
        const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, haloRadius);
        if (st.blackoutActive || st.wbgtC >= 30.5) {
          grad.addColorStop(0, 'rgba(255, 82, 71, 0.55)');
          grad.addColorStop(1, 'rgba(255, 82, 71, 0)');
        } else if (st.wbgtC >= 28.0) {
          grad.addColorStop(0, 'rgba(245, 158, 11, 0.42)');
          grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        } else {
          grad.addColorStop(0, 'rgba(16, 185, 129, 0.34)');
          grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
        ctx.fill();

        // Mobile cooling shelter ring in Helios mode
        if (st.mobileCoolingDispatched) {
          ctx.beginPath();
          ctx.arc(cx, cy, 22 + Math.sin(phase * Math.PI * 2) * 2.5, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(0, 229, 255, 0.7)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Ward circle node
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.fillStyle = st.blackoutActive ? '#2c1114' : '#101a2a';
        ctx.fill();
        ctx.lineWidth = isSelected ? 3 : 2;
        ctx.strokeStyle = st.blackoutActive
          ? '#ff5247'
          : isSelected
            ? '#ffffff'
            : st.wbgtC >= 29.2
              ? '#f59e0b'
              : mode === 'helios'
                ? '#10b981'
                : '#64748b';
        ctx.stroke();

        // Priority badge
        ctx.fillStyle = ward.equityPriority >= 4 ? '#10b981' : '#94a3b8';
        ctx.font = '700 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`P${ward.equityPriority}`, cx, cy - 2);
        ctx.fillStyle = st.wbgtC >= 29.2 ? '#ff8e86' : '#e2e8f0';
        ctx.font = '600 9.5px Inter, sans-serif';
        ctx.fillText(`${st.indoorTempC.toFixed(1)}°`, cx, cy + 9);

        // Label below ward
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 10.5px Inter, sans-serif';
        ctx.fillText(ward.name.split(' ').slice(0, 2).join(' '), cx, cy + 28);

        // Active DER badge (V2G / AI Defer)
        if (st.v2gPowerMW > 0.5 || st.aiDeferredMW > 1) {
          const tag = st.aiDeferredMW > 1 ? `AI -${st.aiDeferredMW.toFixed(0)}MW` : `V2G +${st.v2gPowerMW.toFixed(0)}MW`;
          ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
          ctx.fillRect(cx - 28, cy - 34, 56, 14);
          ctx.fillStyle = '#00e5ff';
          ctx.font = '600 9px Inter, sans-serif';
          ctx.fillText(tag, cx, cy - 24);
        }
      }

      // 5. Substations (clickable diamonds with thermal loading arc)
      for (const sub of substations) {
        const st = tickState.substations[sub.id];
        if (!st) continue;
        const sx = toX(sub.x);
        const sy = toY(sub.y);
        const isSelected = selectedId === sub.id;

        // Stress ring
        const ratio = Math.min(1.25, st.loadingRatio);
        ctx.beginPath();
        ctx.arc(sx, sy, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, ratio));
        ctx.strokeStyle = st.tripped
          ? '#ff5247'
          : ratio > 1.0
            ? '#ff5247'
            : ratio > 0.85
              ? '#f59e0b'
              : '#00e5ff';
        ctx.lineWidth = 3.5;
        ctx.stroke();

        // Diamond substation core
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = st.tripped ? '#451216' : '#0d192b';
        ctx.fillRect(-13, -13, 26, 26);
        ctx.lineWidth = isSelected ? 2.5 : 1.75;
        ctx.strokeStyle = st.tripped ? '#ff5247' : isSelected ? '#ffffff' : '#00e5ff';
        ctx.strokeRect(-13, -13, 26, 26);
        ctx.restore();

        ctx.fillStyle = st.tripped ? '#ff8b83' : '#e0f7ff';
        ctx.font = '700 9.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.tripped ? 'TRIP' : `${(st.loadingRatio * 100).toFixed(0)}%`, sx, sy + 3.5);

        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10.5px Inter, sans-serif';
        ctx.fillText(sub.id, sx, sy + 36);
      }

      // 6. Top-left HUD overlay inside canvas
      ctx.fillStyle = 'rgba(13, 20, 32, 0.85)';
      ctx.fillRect(12, 12, 238, 44);
      ctx.strokeStyle = 'rgba(46, 69, 105, 0.8)';
      ctx.lineWidth = 1;
      ctx.strokeRect(12, 12, 238, 44);
      ctx.fillStyle = mode === 'helios' ? '#00e5ff' : '#ff7b72';
      ctx.font = '700 11px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        mode === 'helios' ? 'HELIOSMESH AUTONOMOUS ACTIVE' : 'PASSIVE LEGACY GRID (BASELINE)',
        22,
        29
      );
      ctx.fillStyle = '#98abc7';
      ctx.font = '500 10.5px Inter, sans-serif';
      ctx.fillText(
        `Tick ${tickState.timeLabel} · Ambient ${tickState.ambientTempC.toFixed(1)}°C · WBGT ${tickState.wbgtC.toFixed(1)}°C`,
        22,
        45
      );

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [substations, lines, wards, tickState, selectedId, mode]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const w = rect.width;
    const h = rect.height;

    const toX = (nx: number) => (nx / 100) * (w - 80) + 40;
    const toY = (ny: number) => (ny / 100) * (h - 70) + 35;

    for (const sub of substations) {
      const dx = cx - toX(sub.x);
      const dy = cy - toY(sub.y);
      if (Math.hypot(dx, dy) <= 24) {
        onSelectNode(sub.id, 'substation');
        if (e.shiftKey) {
          onToggleSubstationFault(sub.id);
        }
        return;
      }
    }

    for (const ward of wards) {
      const dx = cx - toX(ward.x);
      const dy = cy - toY(ward.y);
      if (Math.hypot(dx, dy) <= 22) {
        onSelectNode(ward.id, 'ward');
        return;
      }
    }
  };

  return (
    <div className="canvas-wrap">
      <canvas
        ref={canvasRef}
        className="twin-canvas"
        onClick={handleCanvasClick}
        title="Click any Ward or Substation to inspect live telemetry (Shift+Click substation to inject/clear fault)"
      />
      <div className="canvas-legend">
        <span className="legend-item">
          <span className="dot" style={{ background: '#10b981' }} /> Safe Indoor WBGT (&lt;28°C)
        </span>
        <span className="legend-item">
          <span className="dot" style={{ background: '#f59e0b' }} /> Elevated Heat Stress
        </span>
        <span className="legend-item">
          <span className="dot" style={{ background: '#ff5247' }} /> Critical / Blackout Risk
        </span>
        <span className="legend-item">
          <span className="dot" style={{ background: '#00e5ff' }} /> Active Tie-Line / V2G / AI Shift
        </span>
      </div>
    </div>
  );
};

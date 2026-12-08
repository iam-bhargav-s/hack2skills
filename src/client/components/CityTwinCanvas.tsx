import React, { memo, useEffect, useMemo, useRef } from 'react';
import { SimulationTick, Substation, UrbanWard } from '../../engine/types.js';
import {
  CanvasProjection,
  drawGridAndSectors,
  drawHudOverlay,
  drawSubstationNode,
  drawTieLinesAndFeeders,
  drawWardNode
} from './canvasDraw.ts';

interface CityTwinCanvasProps {
  substations: Substation[];
  wards: UrbanWard[];
  tickState: SimulationTick;
  selectedId: string;
  mode: 'baseline' | 'helios';
  onSelectNode: (id: string, kind: 'ward' | 'substation') => void;
  onToggleSubstationFault: (substationId: string) => void;
}

export const CityTwinCanvas: React.FC<CityTwinCanvasProps> = memo(
  ({ substations, wards, tickState, selectedId, mode, onSelectNode, onToggleSubstationFault }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const sizeRef = useRef<{ width: number; height: number }>({ width: 720, height: 460 });
    const phaseRef = useRef(0);

    const subMap = useMemo(() => new Map(substations.map((s) => [s.id, s])), [substations]);
    const allNodes = useMemo(
      () => [
        ...wards.map((w) => ({ id: w.id, kind: 'ward' as const })),
        ...substations.map((s) => ({ id: s.id, kind: 'substation' as const }))
      ],
      [wards, substations]
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const updateSize = () => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          sizeRef.current = { width: rect.width, height: rect.height };
        }
      };
      updateSize();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(updateSize);
      observer.observe(canvas);
      return () => observer.disconnect();
    }, []);

    useEffect(() => {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      let rafId = 0;
      let lastDrawMs = 0;

      const drawFrame = (timestamp: number) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        if (!prefersReducedMotion && timestamp - lastDrawMs < 33) {
          rafId = requestAnimationFrame(drawFrame);
          return;
        }
        lastDrawMs = timestamp;

        const dpr = window.devicePixelRatio || 1;
        const { width: w, height: h } = sizeRef.current;
        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.save();
        ctx.scale(dpr, dpr);
        if (!prefersReducedMotion) {
          phaseRef.current = (phaseRef.current + 0.024) % 1;
        }
        const phase = phaseRef.current;
        const proj: CanvasProjection = {
          w,
          h,
          toX: (nx) => (nx / 100) * (w - 80) + 40,
          toY: (ny) => (ny / 100) * (h - 70) + 35
        };

        drawGridAndSectors(ctx, w, h);
        drawTieLinesAndFeeders(ctx, proj, wards, subMap, tickState, phase);
        for (const ward of wards) {
          drawWardNode(ctx, proj, ward, tickState, selectedId, mode, phase);
        }
        for (const sub of substations) {
          drawSubstationNode(ctx, proj, sub, tickState, selectedId);
        }
        drawHudOverlay(ctx, tickState, mode);
        ctx.restore();

        if (!prefersReducedMotion) {
          rafId = requestAnimationFrame(drawFrame);
        }
      };

      rafId = requestAnimationFrame(drawFrame);
      return () => cancelAnimationFrame(rafId);
    }, [substations, subMap, wards, tickState, selectedId, mode]);

    const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const toX = (nx: number) => (nx / 100) * (rect.width - 80) + 40;
      const toY = (ny: number) => (ny / 100) * (rect.height - 70) + 35;

      for (const sub of substations) {
        if (Math.hypot(cx - toX(sub.x), cy - toY(sub.y)) <= 24) {
          onSelectNode(sub.id, 'substation');
          if (e.shiftKey) onToggleSubstationFault(sub.id);
          return;
        }
      }

      for (const ward of wards) {
        if (Math.hypot(cx - toX(ward.x), cy - toY(ward.y)) <= 22) {
          onSelectNode(ward.id, 'ward');
          return;
        }
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const idx = allNodes.findIndex((n) => n.id === selectedId);
        const step = e.key === 'ArrowRight' ? 1 : -1;
        const next = allNodes[(idx + step + allNodes.length) % allNodes.length];
        if (next) onSelectNode(next.id, next.kind);
      } else if ((e.key === 'f' || e.key === 'F') && selectedId.startsWith('SUB-')) {
        e.preventDefault();
        onToggleSubstationFault(selectedId);
      }
    };

    return (
      <div className="canvas-wrap">
        <canvas
          ref={canvasRef}
          className="twin-canvas"
          tabIndex={0}
          aria-label="Interactive city power and thermal topology map. Use Left and Right arrow keys to cycle nodes, or press F on a substation to toggle a fault."
          onClick={handleCanvasClick}
          onKeyDown={handleKeyDown}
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
            <span className="dot" style={{ background: '#ff5d52' }} /> Critical / Blackout Risk
          </span>
          <span className="legend-item">
            <span className="dot" style={{ background: '#00e5ff' }} /> Active Tie-Line / V2G / AI
            Shift
          </span>
        </div>
      </div>
    );
  }
);
CityTwinCanvas.displayName = 'CityTwinCanvas';

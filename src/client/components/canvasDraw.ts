import { LineTickState, SimulationTick, Substation, UrbanWard } from '../../engine/types.js';

export interface CanvasProjection {
  toX: (nx: number) => number;
  toY: (ny: number) => number;
  w: number;
  h: number;
}

export function drawGridAndSectors(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#060a11';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(38, 58, 90, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 40; gx < w; gx += 48) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
  }
  for (let gy = 30; gy < h; gy += 48) {
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
  }
  ctx.stroke();

  ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.font = '700 10px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('NORTH · AI & FINANCIAL CORE', 18, h - 14);
  ctx.textAlign = 'right';
  ctx.fillText('EAST · SENIOR & DENSE HOUSING', w - 18, 22);
  ctx.fillText('SOUTH · MEDICAL & COMMUNITY HUB', w - 18, h - 14);
}

function drawSingleTieLine(
  ctx: CanvasRenderingContext2D,
  proj: CanvasProjection,
  lineState: LineTickState,
  fromSub: Substation,
  toSub: Substation,
  phase: number
): void {
  const x1 = proj.toX(fromSub.x);
  const y1 = proj.toY(fromSub.y);
  const x2 = proj.toX(toSub.x);
  const y2 = proj.toY(toSub.y);
  const stressed = lineState.loadingRatio > 0.78;
  const active = Math.abs(lineState.flowMW) > 0.5;

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = stressed
    ? 'rgba(245, 158, 11, 0.75)'
    : active
      ? 'rgba(0, 229, 255, 0.55)'
      : 'rgba(56, 84, 124, 0.5)';
  ctx.lineWidth = active ? 3 : 2;
  ctx.stroke();

  if (Math.abs(lineState.flowMW) <= 0.4) return;
  const dir = lineState.flowMW >= 0 ? 1 : -1;
  for (let i = 0; i < 3; i++) {
    const rawT = (phase + i / 3) % 1;
    const t = dir > 0 ? rawT : 1 - rawT;
    ctx.beginPath();
    ctx.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3.3, 0, Math.PI * 2);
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

export function drawTieLinesAndFeeders(
  ctx: CanvasRenderingContext2D,
  proj: CanvasProjection,
  wards: UrbanWard[],
  subMap: Map<string, Substation>,
  tickState: SimulationTick,
  phase: number
): void {
  for (const ward of wards) {
    const sub = subMap.get(ward.substationId);
    if (!sub) continue;
    const isBlackout = tickState.wards[ward.id]?.blackoutActive;
    const isTripped = tickState.substations[sub.id]?.tripped;

    ctx.beginPath();
    ctx.moveTo(proj.toX(sub.x), proj.toY(sub.y));
    ctx.lineTo(proj.toX(ward.x), proj.toY(ward.y));
    ctx.strokeStyle = isBlackout
      ? 'rgba(255, 93, 82, 0.45)'
      : isTripped
        ? 'rgba(245, 158, 11, 0.45)'
        : 'rgba(100, 145, 200, 0.28)';
    ctx.lineWidth = isBlackout ? 2 : 1.5;
    if (isBlackout) ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const lineState of tickState.lines) {
    const fromSub = subMap.get(lineState.from);
    const toSub = subMap.get(lineState.to);
    if (fromSub && toSub) {
      drawSingleTieLine(ctx, proj, lineState, fromSub, toSub, phase);
    }
  }
}

function resolveWardStrokeColor(
  blackout: boolean,
  isSelected: boolean,
  wbgtC: number,
  mode: 'baseline' | 'helios'
): string {
  if (blackout) return '#ff5d52';
  if (isSelected) return '#ffffff';
  if (wbgtC >= 29.2) return '#f59e0b';
  return mode === 'helios' ? '#10b981' : '#8ca3c4';
}

export function drawWardNode(
  ctx: CanvasRenderingContext2D,
  proj: CanvasProjection,
  ward: UrbanWard,
  tickState: SimulationTick,
  selectedId: string,
  mode: 'baseline' | 'helios',
  phase: number
): void {
  const st = tickState.wards[ward.id];
  if (!st) return;

  const cx = proj.toX(ward.x);
  const cy = proj.toY(ward.y);
  const haloRadius = 24 + Math.min(1, Math.max(0, st.heatRiskScore / 100)) * 24;
  const auraColor =
    st.blackoutActive || st.wbgtC >= 30.5
      ? 'rgba(255, 93, 82,'
      : st.wbgtC >= 28.0
        ? 'rgba(245, 158, 11,'
        : 'rgba(16, 185, 129,';

  const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, haloRadius);
  grad.addColorStop(0, `${auraColor} 0.48)`);
  grad.addColorStop(1, `${auraColor} 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
  ctx.fill();

  if (st.mobileCoolingDispatched) {
    ctx.beginPath();
    ctx.arc(cx, cy, 22 + Math.sin(phase * Math.PI * 2) * 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fillStyle = st.blackoutActive ? '#2c1114' : '#101a2a';
  ctx.fill();
  ctx.lineWidth = selectedId === ward.id ? 3 : 2;
  ctx.strokeStyle = resolveWardStrokeColor(
    st.blackoutActive,
    selectedId === ward.id,
    st.wbgtC,
    mode
  );
  ctx.stroke();

  ctx.fillStyle = ward.equityPriority >= 4 ? '#10b981' : '#a8bbd4';
  ctx.font = '700 10px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`P${ward.equityPriority}`, cx, cy - 2);
  ctx.fillStyle = st.wbgtC >= 29.2 ? '#ff9c96' : '#e2e8f0';
  ctx.font = '600 9.5px Inter, sans-serif';
  ctx.fillText(`${st.indoorTempC.toFixed(1)}°`, cx, cy + 9);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 10.5px Inter, sans-serif';
  ctx.fillText(ward.name.split(' ').slice(0, 2).join(' '), cx, cy + 28);

  if (st.v2gPowerMW > 0.5 || st.aiDeferredMW > 1) {
    const tag =
      st.aiDeferredMW > 1
        ? `AI -${st.aiDeferredMW.toFixed(0)}MW`
        : `V2G +${st.v2gPowerMW.toFixed(0)}MW`;
    ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
    ctx.fillRect(cx - 28, cy - 34, 56, 14);
    ctx.fillStyle = '#00e5ff';
    ctx.font = '600 9px Inter, sans-serif';
    ctx.fillText(tag, cx, cy - 24);
  }
}

export function drawSubstationNode(
  ctx: CanvasRenderingContext2D,
  proj: CanvasProjection,
  sub: Substation,
  tickState: SimulationTick,
  selectedId: string
): void {
  const st = tickState.substations[sub.id];
  if (!st) return;

  const sx = proj.toX(sub.x);
  const sy = proj.toY(sub.y);
  const ratio = Math.min(1.25, st.loadingRatio);

  ctx.beginPath();
  ctx.arc(sx, sy, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, ratio));
  ctx.strokeStyle = st.tripped || ratio > 1.0 ? '#ff5d52' : ratio > 0.85 ? '#f59e0b' : '#00e5ff';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = st.tripped ? '#451216' : '#0d192b';
  ctx.fillRect(-13, -13, 26, 26);
  ctx.lineWidth = selectedId === sub.id ? 2.5 : 1.75;
  ctx.strokeStyle = st.tripped ? '#ff5d52' : selectedId === sub.id ? '#ffffff' : '#00e5ff';
  ctx.strokeRect(-13, -13, 26, 26);
  ctx.restore();

  ctx.fillStyle = st.tripped ? '#ff9c96' : '#e0f7ff';
  ctx.font = '700 9.5px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(st.tripped ? 'TRIP' : `${(st.loadingRatio * 100).toFixed(0)}%`, sx, sy + 3.5);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 10.5px Inter, sans-serif';
  ctx.fillText(sub.id, sx, sy + 36);
}

export function drawHudOverlay(
  ctx: CanvasRenderingContext2D,
  tickState: SimulationTick,
  mode: 'baseline' | 'helios'
): void {
  ctx.fillStyle = 'rgba(13, 20, 32, 0.88)';
  ctx.fillRect(12, 12, 246, 44);
  ctx.strokeStyle = 'rgba(46, 69, 105, 0.85)';
  ctx.lineWidth = 1;
  ctx.strokeRect(12, 12, 246, 44);
  ctx.fillStyle = mode === 'helios' ? '#00e5ff' : '#ff8b83';
  ctx.font = '700 11px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    mode === 'helios' ? 'HELIOSMESH AUTONOMOUS ACTIVE' : 'PASSIVE LEGACY GRID (BASELINE)',
    22,
    29
  );
  ctx.fillStyle = '#a8bbd4';
  ctx.font = '500 10.5px Inter, sans-serif';
  ctx.fillText(
    `Tick ${tickState.timeLabel} · Ambient ${tickState.ambientTempC.toFixed(1)}°C · WBGT ${tickState.wbgtC.toFixed(1)}°C`,
    22,
    45
  );
}

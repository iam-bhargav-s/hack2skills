import { ZapOff } from 'lucide-react';
import React, { memo } from 'react';
import { Substation, SubstationTickState, UrbanWard, WardTickState } from '../../engine/types.js';

interface NodeInspectorProps {
  wards: UrbanWard[];
  substations: Substation[];
  selectedId: string;
  selectedKind: 'ward' | 'substation';
  inspectedWard: { wardMeta: UrbanWard; tickWard: WardTickState } | null;
  inspectedSub: { subMeta: Substation; tickSub: SubstationTickState } | null;
  manualTrippedSubstations: string[];
  onSelectNode: (id: string, kind: 'ward' | 'substation') => void;
  onToggleSubstationFault: (substationId: string) => void;
}

const WardTelemetryGrid: React.FC<{ tickWard: WardTickState }> = ({ tickWard }) => (
  <div className="inspector-grid tabular">
    <div className="mini-stat">
      <div className="mini-stat-label">Indoor Temp / WBGT</div>
      <div className={`mini-stat-val ${tickWard.wbgtC >= 29.2 ? 'c-crimson' : 'c-emerald'}`}>
        {tickWard.indoorTempC.toFixed(1)}°C / {tickWard.wbgtC.toFixed(1)}°C
      </div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">Heat-Risk Index</div>
      <div className={`mini-stat-val ${tickWard.heatRiskScore >= 55 ? 'c-crimson' : 'c-cyan'}`}>
        {tickWard.heatRiskScore} / 100
      </div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">Served / Demand MW</div>
      <div className="mini-stat-val">
        {tickWard.servedMW.toFixed(1)} / {tickWard.demandMW.toFixed(1)} MW
      </div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">AI Shift / Solar PV</div>
      <div className="mini-stat-val c-cyan">
        -{tickWard.aiDeferredMW.toFixed(1)} / +{tickWard.solarMW.toFixed(1)} MW
      </div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">Community BESS (SoC)</div>
      <div className="mini-stat-val c-emerald">
        {tickWard.bessPowerMW >= 0 ? '+' : ''}
        {tickWard.bessPowerMW.toFixed(1)} MW ({Math.round(tickWard.bessSoc * 100)}%)
      </div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">EV V2G Fleet (SoC)</div>
      <div className="mini-stat-val c-violet">
        {tickWard.v2gPowerMW >= 0 ? '+' : ''}
        {tickWard.v2gPowerMW.toFixed(1)} MW ({Math.round(tickWard.v2gSoc * 100)}%)
      </div>
    </div>
  </div>
);

const SubstationTelemetryGrid: React.FC<{ tickSub: SubstationTickState }> = ({ tickSub }) => (
  <div className="inspector-grid tabular">
    <div className="mini-stat">
      <div className="mini-stat-label">Transformer Loading</div>
      <div className={`mini-stat-val ${tickSub.loadingRatio > 1 ? 'c-crimson' : 'c-cyan'}`}>
        {(tickSub.loadingRatio * 100).toFixed(1)}%
      </div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">Hot-Spot Oil Temp</div>
      <div className={`mini-stat-val ${tickSub.transformerTempC >= 98 ? 'c-crimson' : 'c-amber'}`}>
        {tickSub.transformerTempC.toFixed(1)}°C
      </div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">Served Load</div>
      <div className="mini-stat-val">{tickSub.loadMW.toFixed(1)} MW</div>
    </div>
    <div className="mini-stat">
      <div className="mini-stat-label">Relay Status</div>
      <div className={`mini-stat-val ${tickSub.tripped ? 'c-crimson' : 'c-emerald'}`}>
        {tickSub.tripped ? 'TRIPPED' : 'ONLINE'}
      </div>
    </div>
  </div>
);

export const NodeInspector: React.FC<NodeInspectorProps> = memo(
  ({
    wards,
    substations,
    selectedId,
    selectedKind,
    inspectedWard,
    inspectedSub,
    manualTrippedSubstations,
    onSelectNode,
    onToggleSubstationFault
  }) => {
    const title = inspectedWard
      ? inspectedWard.wardMeta.name
      : inspectedSub
        ? `${inspectedSub.subMeta.id} · ${inspectedSub.subMeta.name}`
        : 'Node Inspector';

    const subtitle = inspectedWard
      ? `Equity Tier P${inspectedWard.wardMeta.equityPriority} · ${inspectedWard.wardMeta.vulnerableCount.toLocaleString()} vulnerable residents`
      : inspectedSub
        ? `Rated ${inspectedSub.subMeta.capacityMW} MW · Hot-ambient derated ${inspectedSub.tickSub.effectiveCapacityMW} MW`
        : '';

    return (
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{title}</h2>
            <div className="panel-subtitle">{subtitle}</div>
          </div>

          <div className="row-wrap">
            <label htmlFor="node-inspector-select" className="sr-only">
              Select city ward or substation to inspect
            </label>
            <select
              id="node-inspector-select"
              className="node-select"
              value={`${selectedKind}:${selectedId}`}
              onChange={(e) => {
                const [kind, id] = e.target.value.split(':') as ['ward' | 'substation', string];
                onSelectNode(id, kind);
              }}
            >
              <optgroup label="Urban Wards">
                {wards.map((w) => (
                  <option key={w.id} value={`ward:${w.id}`}>
                    P{w.equityPriority} · {w.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Substations">
                {substations.map((s) => (
                  <option key={s.id} value={`substation:${s.id}`}>
                    {s.id} · {s.name}
                  </option>
                ))}
              </optgroup>
            </select>

            {inspectedSub && (
              <button
                className={`btn ${inspectedSub.tickSub.tripped ? 'btn-danger' : ''}`}
                onClick={() => onToggleSubstationFault(inspectedSub.subMeta.id)}
              >
                <ZapOff size={14} aria-hidden="true" />
                {manualTrippedSubstations.includes(inspectedSub.subMeta.id)
                  ? 'Restore Fault'
                  : 'Inject Fault'}
              </button>
            )}
          </div>
        </div>

        {inspectedWard && <WardTelemetryGrid tickWard={inspectedWard.tickWard} />}
        {inspectedSub && <SubstationTelemetryGrid tickSub={inspectedSub.tickSub} />}
      </div>
    );
  }
);
NodeInspector.displayName = 'NodeInspector';

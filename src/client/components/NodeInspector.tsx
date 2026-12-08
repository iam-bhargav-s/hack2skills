import { ZapOff } from 'lucide-react';
import React from 'react';
import {
  Substation,
  SubstationTickState,
  UrbanWard,
  WardTickState
} from '../../engine/types.js';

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

export const NodeInspector: React.FC<NodeInspectorProps> = ({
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
  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const [kind, id] = e.target.value.split(':') as ['ward' | 'substation', string];
    onSelectNode(id, kind);
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <div className="panel-title">
            {inspectedWard
              ? inspectedWard.wardMeta.name
              : inspectedSub
                ? `${inspectedSub.subMeta.id} · ${inspectedSub.subMeta.name}`
                : 'Node Inspector'}
          </div>
          <div className="panel-subtitle">
            {inspectedWard
              ? `Equity Tier P${inspectedWard.wardMeta.equityPriority} · ${inspectedWard.wardMeta.vulnerableCount.toLocaleString()} vulnerable residents`
              : inspectedSub
                ? `Rated ${inspectedSub.subMeta.capacityMW} MW · Hot-ambient derated ${inspectedSub.tickSub.effectiveCapacityMW} MW`
                : ''}
          </div>
        </div>

        <div className="row-wrap">
          <label htmlFor="node-inspector-select" className="sr-only">
            Select city ward or substation to inspect
          </label>
          <select
            id="node-inspector-select"
            className="node-select"
            value={`${selectedKind}:${selectedId}`}
            onChange={handleSelectChange}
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

      {inspectedWard && (
        <div className="inspector-grid tabular">
          <div className="mini-stat">
            <div className="mini-stat-label">Indoor Temp / WBGT</div>
            <div
              className={`mini-stat-val ${inspectedWard.tickWard.wbgtC >= 29.2 ? 'c-crimson' : 'c-emerald'}`}
            >
              {inspectedWard.tickWard.indoorTempC.toFixed(1)}°C /{' '}
              {inspectedWard.tickWard.wbgtC.toFixed(1)}°C
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">Heat-Risk Index</div>
            <div
              className={`mini-stat-val ${inspectedWard.tickWard.heatRiskScore >= 55 ? 'c-crimson' : 'c-cyan'}`}
            >
              {inspectedWard.tickWard.heatRiskScore} / 100
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">Served / Demand MW</div>
            <div className="mini-stat-val">
              {inspectedWard.tickWard.servedMW.toFixed(1)} /{' '}
              {inspectedWard.tickWard.demandMW.toFixed(1)} MW
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">AI Shift / Solar PV</div>
            <div className="mini-stat-val c-cyan">
              -{inspectedWard.tickWard.aiDeferredMW.toFixed(1)} / +
              {inspectedWard.tickWard.solarMW.toFixed(1)} MW
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">Community BESS (SoC)</div>
            <div className="mini-stat-val c-emerald">
              {inspectedWard.tickWard.bessPowerMW >= 0 ? '+' : ''}
              {inspectedWard.tickWard.bessPowerMW.toFixed(1)} MW (
              {Math.round(inspectedWard.tickWard.bessSoc * 100)}%)
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">EV V2G Fleet (SoC)</div>
            <div className="mini-stat-val c-violet">
              {inspectedWard.tickWard.v2gPowerMW >= 0 ? '+' : ''}
              {inspectedWard.tickWard.v2gPowerMW.toFixed(1)} MW (
              {Math.round(inspectedWard.tickWard.v2gSoc * 100)}%)
            </div>
          </div>
        </div>
      )}

      {inspectedSub && (
        <div className="inspector-grid tabular">
          <div className="mini-stat">
            <div className="mini-stat-label">Transformer Loading</div>
            <div
              className={`mini-stat-val ${inspectedSub.tickSub.loadingRatio > 1 ? 'c-crimson' : 'c-cyan'}`}
            >
              {(inspectedSub.tickSub.loadingRatio * 100).toFixed(1)}%
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">Hot-Spot Oil Temp</div>
            <div
              className={`mini-stat-val ${inspectedSub.tickSub.transformerTempC >= 98 ? 'c-crimson' : 'c-amber'}`}
            >
              {inspectedSub.tickSub.transformerTempC.toFixed(1)}°C
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">Served Load</div>
            <div className="mini-stat-val">{inspectedSub.tickSub.loadMW.toFixed(1)} MW</div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">Relay Status</div>
            <div
              className={`mini-stat-val ${inspectedSub.tickSub.tripped ? 'c-crimson' : 'c-emerald'}`}
            >
              {inspectedSub.tickSub.tripped ? 'TRIPPED' : 'ONLINE'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

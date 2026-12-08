import React, { memo } from 'react';
import { DispatchEvent } from '../../engine/types.js';

interface DispatchLogPanelProps {
  timeLabel: string;
  events: DispatchEvent[];
}

export const DispatchLogPanel: React.FC<DispatchLogPanelProps> = memo(({ timeLabel, events }) => (
  <div className="panel" style={{ flex: 1 }}>
    <div className="panel-header">
      <div>
        <h2 className="panel-title">Autonomous Dispatch &amp; Relay Log</h2>
        <div className="panel-subtitle">
          Interventions &amp; cascade protection events up to {timeLabel}
        </div>
      </div>
    </div>
    <div className="event-list" aria-live="polite">
      {events.map((ev, idx) => (
        <div key={`${ev.tick}-${ev.targetId}-${idx}`} className={`event-row sev-${ev.severity}`}>
          <div className="event-meta">
            <span className="tabular">
              {ev.timeLabel} · {ev.category.replace('_', ' ').toUpperCase()}
            </span>
            <span>{ev.targetId}</span>
          </div>
          <div>{ev.message}</div>
        </div>
      ))}
      {events.length === 0 && (
        <div className="panel-subtitle">
          Grid running in morning solar surplus window ({timeLabel}). Click{' '}
          <strong>Peak Demo</strong> or scrub to 13:00–20:00 to observe active interventions.
        </div>
      )}
    </div>
  </div>
));
DispatchLogPanel.displayName = 'DispatchLogPanel';

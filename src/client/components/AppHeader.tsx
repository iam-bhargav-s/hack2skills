import { Activity, AlertTriangle, Shield, Sliders, Sparkles, Zap } from 'lucide-react';
import React, { memo } from 'react';

export type ActiveTab = 'twin' | 'counterfactual' | 'policy' | 'impact';

const TABS: readonly { id: ActiveTab; label: string; icon: typeof Activity }[] = [
  { id: 'twin', label: 'Live Digital Twin', icon: Activity },
  { id: 'counterfactual', label: 'Impact Comparison', icon: Shield },
  { id: 'policy', label: 'Policy & AI Copilot', icon: Sliders },
  { id: 'impact', label: '2030 Mission & Scale', icon: Sparkles }
];

interface AppHeaderProps {
  activeTab: ActiveTab;
  mode: 'helios' | 'baseline';
  onSelectTab: (tab: ActiveTab) => void;
  onSelectMode: (mode: 'helios' | 'baseline') => void;
}

export const AppHeader: React.FC<AppHeaderProps> = memo(
  ({ activeTab, mode, onSelectTab, onSelectMode }) => (
    <header className="topbar">
      <div className="brand">
        <div className="brand-icon" aria-hidden="true">
          <Zap size={20} />
        </div>
        <div>
          <h1 className="brand-title" style={{ margin: 0 }}>
            HeliosMesh
            <span className="badge-pill">2026–2031 Twin</span>
          </h1>
          <div className="brand-sub">AI-Grid &amp; Heatwave Life-Safety Engine</div>
        </div>
      </div>

      <nav aria-label="Primary Views">
        <div className="nav-tabs" role="tablist">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              id={`tab-${id}`}
              role="tab"
              aria-selected={activeTab === id}
              aria-controls={`panel-${id}`}
              className={`nav-tab ${activeTab === id ? 'active' : ''}`}
              onClick={() => onSelectTab(id)}
            >
              <Icon size={15} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </nav>

      <div className="mode-switch" role="group" aria-label="Simulation Mode">
        <button
          className={`mode-btn ${mode === 'helios' ? 'active-helios' : ''}`}
          aria-pressed={mode === 'helios'}
          onClick={() => onSelectMode('helios')}
          data-testid="mode-helios"
        >
          <Shield size={14} aria-hidden="true" /> HeliosMesh
        </button>
        <button
          className={`mode-btn ${mode === 'baseline' ? 'active-baseline' : ''}`}
          aria-pressed={mode === 'baseline'}
          onClick={() => onSelectMode('baseline')}
          data-testid="mode-baseline"
        >
          <AlertTriangle size={14} aria-hidden="true" /> Passive Grid
        </button>
      </div>
    </header>
  )
);
AppHeader.displayName = 'AppHeader';

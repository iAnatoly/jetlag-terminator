import {
  Activity,
  BookOpen,
  CalendarClock,
  EyeOff,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunset,
} from 'lucide-react';
import type { CircadianAtmosphere } from '../engine/types';

export type ActiveTab = 'timeline' | 'visualizer' | 'planner' | 'science';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  atmosphereMode: 'auto' | CircadianAtmosphere;
  effectiveAtmosphere: CircadianAtmosphere;
  onChangeAtmosphereMode: (mode: 'auto' | CircadianAtmosphere) => void;
}

export function Header({
  activeTab,
  onSelectTab,
  atmosphereMode,
  effectiveAtmosphere,
  onChangeAtmosphereMode,
}: HeaderProps) {
  return (
    <header className="top-header">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <Sun size={20} strokeWidth={2.2} />
        </div>
        <div>
          <div className="brand-title">Jetlag Terminator</div>
          <div className="brand-sub">Circadian Protocol Engine</div>
        </div>
      </div>

      <nav className="nav-tabs" aria-label="Main navigation">
        <button
          type="button"
          className={`nav-tab ${activeTab === 'timeline' ? 'active' : ''}`}
          aria-label="Timeline"
          aria-current={activeTab === 'timeline' ? 'page' : undefined}
          onClick={() => onSelectTab('timeline')}
        >
          <CalendarClock size={15} aria-hidden="true" />
          <span>Timeline</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === 'visualizer' ? 'active' : ''}`}
          aria-label="Phase Curve"
          aria-current={activeTab === 'visualizer' ? 'page' : undefined}
          onClick={() => onSelectTab('visualizer')}
        >
          <Activity size={15} aria-hidden="true" />
          <span>Phase Curve</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === 'planner' ? 'active' : ''}`}
          aria-label="Trip and Profile"
          aria-current={activeTab === 'planner' ? 'page' : undefined}
          onClick={() => onSelectTab('planner')}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>Trip & Profile</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === 'science' ? 'active' : ''}`}
          aria-label="Science"
          aria-current={activeTab === 'science' ? 'page' : undefined}
          onClick={() => onSelectTab('science')}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>Science</span>
        </button>
      </nav>

      <div className="header-controls">
        <div
          className="atmosphere-switcher"
          role="group"
          aria-label="Circadian UI atmosphere"
          title={`Current adaptive tone: ${effectiveAtmosphere}`}
        >
          <button
            type="button"
            className={`atmo-btn ${atmosphereMode === 'auto' ? 'active' : ''}`}
            aria-label="Auto circadian atmosphere"
            aria-pressed={atmosphereMode === 'auto'}
            onClick={() => onChangeAtmosphereMode('auto')}
            title="Auto-adapt to active circadian phase"
          >
            <Sparkles size={12} aria-hidden="true" />
            Auto
          </button>
          <button
            type="button"
            className={`atmo-btn ${atmosphereMode === 'solar' ? 'active' : ''}`}
            aria-label="Preview Solar atmosphere (Seek Bright Light)"
            aria-pressed={atmosphereMode === 'solar'}
            onClick={() => onChangeAtmosphereMode('solar')}
            title="Preview Solar (Seek Bright Light)"
          >
            <Sun size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`atmo-btn ${atmosphereMode === 'amber' ? 'active' : ''}`}
            aria-label="Preview Amber atmosphere (Transition)"
            aria-pressed={atmosphereMode === 'amber'}
            onClick={() => onChangeAtmosphereMode('amber')}
            title="Preview Amber (Transition)"
          >
            <Sunset size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`atmo-btn ${atmosphereMode === 'dusk' ? 'active' : ''}`}
            aria-label="Preview Dusk Shield atmosphere (Avoid Light)"
            aria-pressed={atmosphereMode === 'dusk'}
            onClick={() => onChangeAtmosphereMode('dusk')}
            title="Preview Dusk (Avoid Light Shield)"
          >
            <EyeOff size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`atmo-btn ${atmosphereMode === 'night' ? 'active' : ''}`}
            aria-label="Preview Deep Night atmosphere (Core Sleep)"
            aria-pressed={atmosphereMode === 'night'}
            onClick={() => onChangeAtmosphereMode('night')}
            title="Preview Night (Core Sleep)"
          >
            <Moon size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}

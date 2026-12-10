import { useCallback, useEffect, useMemo, useState } from 'react';
import { PRESET_TRIPS } from './data/airports';
import {
  detectRouteSlugFromPathname,
  findSeoRoute,
  getRouteHref,
} from './data/seoRoutes';
import { generateProtocol, getLiveCircadianState } from './engine/circadian';
import type { FlightApiConfig } from './engine/flightLookup';
import { downloadIcsFile } from './engine/icsExport';
import type {
  CircadianAtmosphere,
  CircadianCue,
  DeviationLog,
  TimeDisplayMode,
  TripConfig,
  UserProfile,
} from './engine/types';
import {
  getDefaultAppState,
  loadAppState,
  saveAppState,
  type PersistedAppState,
} from './storage/persistence';
import { Header, type ActiveTab } from './components/Header';
import { NowCard } from './components/NowCard';
import { TimelineView } from './components/TimelineView';
import { PhaseVisualizer } from './components/PhaseVisualizer';
import { TripPlanner } from './components/TripPlanner';
import { RecalibrateModal } from './components/RecalibrateModal';
import { ScienceView } from './components/ScienceView';
import { RouteFooter } from './components/RouteFooter';
import { CUE_META } from './components/cueMeta';

const THEME_COLORS: Record<CircadianAtmosphere, string> = {
  solar: '#faf6ed',
  amber: '#161412',
  dusk: '#120e16',
  night: '#090d16',
};

export interface AppProps {
  /** Provided during build-time SSR pre-rendering */
  initialRouteSlug?: string;
  /** Fixed timestamp during SSR pre-rendering */
  initialNowMs?: number;
}

function buildInitialState(routeSlug: string, nowMs: number): PersistedAppState {
  const base =
    typeof window === 'undefined' ? getDefaultAppState(nowMs) : loadAppState();

  if (routeSlug) {
    const route = findSeoRoute(routeSlug);
    const preset = PRESET_TRIPS.find((p) => p.id === route.presetId);
    if (preset) {
      return {
        ...base,
        trip: preset.build(nowMs),
        deviations: [],
        completedCueIds: [],
      };
    }
  }
  return base;
}

export function App({ initialRouteSlug, initialNowMs }: AppProps = {}) {
  const resolvedSlug =
    initialRouteSlug !== undefined
      ? initialRouteSlug
      : typeof window !== 'undefined'
        ? detectRouteSlugFromPathname(window.location.pathname)
        : '';

  const initialRoute = findSeoRoute(resolvedSlug);
  const bootNow = initialNowMs ?? Date.now();

  const [activeRouteSlug, setActiveRouteSlug] = useState<string>(resolvedSlug);
  const [appState, setAppState] = useState<PersistedAppState>(() =>
    buildInitialState(resolvedSlug, bootNow),
  );
  // Flight API key stays strictly in React memory — never persisted to localStorage or sessionStorage
  const [flightApiConfig, setFlightApiConfig] = useState<FlightApiConfig>({
    provider: 'none',
    apiKey: '',
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.defaultTab);
  const [atmosphereMode, setAtmosphereMode] = useState<'auto' | CircadianAtmosphere>('auto');
  const [previewCueId, setPreviewCueId] = useState<string | null>(null);
  const [recalibrateOpen, setRecalibrateOpen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(bootNow);

  // Tick live clock once per minute
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Persist to localStorage / sessionStorage
  useEffect(() => {
    saveAppState(appState);
  }, [appState]);

  const plan = useMemo(
    () => generateProtocol(appState.trip, appState.profile, appState.deviations),
    [appState.trip, appState.profile, appState.deviations],
  );

  const liveState = useMemo(() => getLiveCircadianState(plan, nowMs), [plan, nowMs]);

  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(
    () => liveState.activeDayIndex,
  );

  const safeSelectedDayIndex = Math.min(selectedDayIndex, Math.max(0, plan.days.length - 1));
  const selectedDay = plan.days[safeSelectedDayIndex] ?? plan.days[0]!;

  const previewCue = useMemo(
    () => (previewCueId ? plan.allCues.find((c) => c.id === previewCueId) ?? null : null),
    [plan.allCues, previewCueId],
  );

  // Only display liveState.primaryCue when viewing the live active day so day metrics and hero cue stay aligned
  const spotlightCue: CircadianCue | null = useMemo(() => {
    if (previewCue) return previewCue;
    if (liveState.primaryCue && safeSelectedDayIndex === liveState.activeDayIndex) {
      return liveState.primaryCue;
    }
    return (
      selectedDay.cues.find((c) => c.category === 'seek-light' || c.category === 'avoid-light') ??
      selectedDay.cues[0] ??
      null
    );
  }, [previewCue, liveState.primaryCue, liveState.activeDayIndex, safeSelectedDayIndex, selectedDay]);

  const effectiveAtmosphere: CircadianAtmosphere = useMemo(() => {
    if (atmosphereMode !== 'auto') return atmosphereMode;
    if (previewCue) return CUE_META[previewCue.category].atmosphere;
    if (liveState.primaryCue && safeSelectedDayIndex === liveState.activeDayIndex) {
      return liveState.atmosphere;
    }
    if (spotlightCue) return CUE_META[spotlightCue.category].atmosphere;
    return 'amber';
  }, [
    atmosphereMode,
    previewCue,
    liveState.primaryCue,
    liveState.activeDayIndex,
    liveState.atmosphere,
    safeSelectedDayIndex,
    spotlightCue,
  ]);

  // Apply circadian atmosphere to <html> and PWA theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-atmosphere', effectiveAtmosphere);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', THEME_COLORS[effectiveAtmosphere]);
    }
  }, [effectiveAtmosphere]);

  const completedSet = useMemo(
    () => new Set(appState.completedCueIds),
    [appState.completedCueIds],
  );

  const handleToggleComplete = (cueId: string) => {
    setAppState((prev) => {
      const next = new Set(prev.completedCueIds);
      if (next.has(cueId)) next.delete(cueId);
      else next.add(cueId);
      return { ...prev, completedCueIds: Array.from(next) };
    });
  };

  const handlePreviewCue = (cue: CircadianCue) => {
    setPreviewCueId((prev) => (prev === cue.id ? null : cue.id));
    setAtmosphereMode('auto');
  };

  const handleUpdateTrip = useCallback(
    (
      updater: (prev: TripConfig) => TripConfig,
      options?: { resetProgress?: boolean },
    ) => {
      setAppState((prev) => ({
        ...prev,
        trip: updater(prev.trip),
        ...(options?.resetProgress ? { deviations: [], completedCueIds: [] } : {}),
      }));
      if (options?.resetProgress) {
        setPreviewCueId(null);
        setSelectedDayIndex(0);
      }
    },
    [],
  );

  const handleChangeProfile = (profile: UserProfile) => {
    setAppState((prev) => ({ ...prev, profile }));
  };

  const handleChangeFlightApiConfig = (nextConfig: FlightApiConfig) => {
    setFlightApiConfig(nextConfig);
  };

  const handleSelectPreset = (presetId: string) => {
    const template = PRESET_TRIPS.find((p) => p.id === presetId);
    if (!template) return;
    handleUpdateTrip(() => template.build(), { resetProgress: true });
  };

  const handleSelectRouteGuide = (slug: string, presetId: string) => {
    const route = findSeoRoute(slug);
    setActiveRouteSlug(route.slug);
    handleSelectPreset(presetId);
    setActiveTab(route.defaultTab);
    if (typeof window !== 'undefined') {
      document.title = route.title;
      const nextHref = getRouteHref(route.slug, import.meta.env.PROD);
      if (window.location.pathname !== nextHref) {
        window.history.pushState({ slug: route.slug }, '', nextHref);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddDeviation = (dev: DeviationLog) => {
    setAppState((prev) => ({
      ...prev,
      deviations: [...prev.deviations, dev],
    }));
  };

  const handleRemoveDeviation = (id: string) => {
    setAppState((prev) => ({
      ...prev,
      deviations: prev.deviations.filter((d) => d.id !== id),
    }));
  };

  const handleChangeTimeDisplay = (timeDisplayMode: TimeDisplayMode) => {
    setAppState((prev) => ({ ...prev, timeDisplayMode }));
  };

  const handleToggle24h = () => {
    setAppState((prev) => ({ ...prev, use24hClock: !prev.use24hClock }));
  };

  const handleResetAll = () => {
    setAppState(getDefaultAppState());
    setFlightApiConfig({ provider: 'none', apiKey: '' });
    setPreviewCueId(null);
    setSelectedDayIndex(0);
    setAtmosphereMode('auto');
  };

  return (
    <div className="app-shell">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        atmosphereMode={atmosphereMode}
        effectiveAtmosphere={effectiveAtmosphere}
        onChangeAtmosphereMode={(mode) => {
          setAtmosphereMode(mode);
          if (mode !== 'auto') setPreviewCueId(null);
        }}
      />

      <main>
        {activeTab === 'timeline' && (
          <>
            <NowCard
              plan={plan}
              selectedDay={selectedDay}
              spotlightCue={spotlightCue}
              effectiveAtmosphere={effectiveAtmosphere}
              timeDisplayMode={appState.timeDisplayMode}
              use24hClock={appState.use24hClock}
              isPreviewingCue={Boolean(previewCue)}
              onClearPreview={() => setPreviewCueId(null)}
              onOpenRecalibrate={() => setRecalibrateOpen(true)}
              onExportIcs={() => downloadIcsFile(plan)}
              onEditTrip={() => setActiveTab('planner')}
            />

            <TimelineView
              plan={plan}
              selectedDayIndex={safeSelectedDayIndex}
              onSelectDay={(idx) => {
                setSelectedDayIndex(idx);
                setPreviewCueId(null);
              }}
              completedCueIds={completedSet}
              onToggleComplete={handleToggleComplete}
              previewCueId={previewCueId}
              onPreviewCue={handlePreviewCue}
              timeDisplayMode={appState.timeDisplayMode}
              onChangeTimeDisplayMode={handleChangeTimeDisplay}
              use24hClock={appState.use24hClock}
              onToggle24hClock={handleToggle24h}
            />
          </>
        )}

        {activeTab === 'visualizer' && (
          <PhaseVisualizer
            plan={plan}
            selectedDayIndex={safeSelectedDayIndex}
            onSelectDay={setSelectedDayIndex}
            use24hClock={appState.use24hClock}
            onOpenRecalibrate={() => setRecalibrateOpen(true)}
            onRemoveDeviation={handleRemoveDeviation}
          />
        )}

        {activeTab === 'planner' && (
          <TripPlanner
            trip={appState.trip}
            profile={appState.profile}
            use24hClock={appState.use24hClock}
            flightApiConfig={flightApiConfig}
            scheduleWarnings={plan.scheduleWarnings}
            onUpdateTrip={handleUpdateTrip}
            onChangeProfile={handleChangeProfile}
            onChangeFlightApiConfig={handleChangeFlightApiConfig}
            onSelectPreset={handleSelectPreset}
            onResetAll={handleResetAll}
            onViewTimeline={() => setActiveTab('timeline')}
          />
        )}

        {activeTab === 'science' && (
          <ScienceView plan={plan} use24hClock={appState.use24hClock} />
        )}
      </main>

      <RouteFooter
        activeSlug={activeRouteSlug}
        onSelectRoutePreset={handleSelectRouteGuide}
      />

      {recalibrateOpen && (
        <RecalibrateModal
          plan={plan}
          defaultDayIndex={safeSelectedDayIndex}
          onClose={() => setRecalibrateOpen(false)}
          onSubmit={handleAddDeviation}
        />
      )}
    </div>
  );
}

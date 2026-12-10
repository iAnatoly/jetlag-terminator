import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Plane,
} from 'lucide-react';
import {
  addCalendarDays,
  formatFractionalHour,
  getFractionalHourInZone,
  zonedDateAndHourToUtcMs,
} from '../engine/timezone';
import type {
  CircadianCue,
  DayPlan,
  ProtocolPlan,
  TimeDisplayMode,
} from '../engine/types';
import { CUE_META, formatCueTimestamps } from './cueMeta';

type FilterGroup = 'all' | 'light' | 'sleep' | 'melatonin' | 'caffeine' | 'meals' | 'exercise';

interface TimelineViewProps {
  plan: ProtocolPlan;
  selectedDayIndex: number;
  onSelectDay: (idx: number) => void;
  completedCueIds: Set<string>;
  onToggleComplete: (cueId: string) => void;
  previewCueId: string | null;
  onPreviewCue: (cue: CircadianCue) => void;
  timeDisplayMode: TimeDisplayMode;
  onChangeTimeDisplayMode: (mode: TimeDisplayMode) => void;
  use24hClock: boolean;
  onToggle24hClock: () => void;
}

const FILTER_OPTIONS: { id: FilterGroup; label: string }[] = [
  { id: 'all', label: 'All Cues' },
  { id: 'light', label: 'Light' },
  { id: 'sleep', label: 'Sleep & Naps' },
  { id: 'melatonin', label: 'Melatonin' },
  { id: 'caffeine', label: 'Caffeine' },
  { id: 'meals', label: 'Meals & Fast' },
  { id: 'exercise', label: 'Exercise' },
];

export function TimelineView({
  plan,
  selectedDayIndex,
  onSelectDay,
  completedCueIds,
  onToggleComplete,
  previewCueId,
  onPreviewCue,
  timeDisplayMode,
  onChangeTimeDisplayMode,
  use24hClock,
  onToggle24hClock,
}: TimelineViewProps) {
  const [filter, setFilter] = useState<FilterGroup>('all');
  const [expandedScienceIds, setExpandedScienceIds] = useState<Set<string>>(() => new Set());

  const day: DayPlan = plan.days[selectedDayIndex] ?? plan.days[0]!;
  const dayDeviations = plan.deviations.filter((d) => d.dayIndex === day.dayIndex);

  const visibleCues = day.cues.filter((cue) => {
    if (filter === 'all') return true;
    return CUE_META[cue.category].group === filter;
  });

  const toggleScience = (id: string) => {
    setExpandedScienceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Compute exact local calendar day span (handles 23h/25h DST days cleanly)
  const bandStartMs = zonedDateAndHourToUtcMs(day.dateStr, 0, day.contextTimeZone);
  const bandEndMs = zonedDateAndHourToUtcMs(
    addCalendarDays(day.dateStr, 1),
    0,
    day.contextTimeZone,
  );
  const bandSpanMs = Math.max(1, bandEndMs - bandStartMs);

  // Pull from plan.allCues so overnight sleep from the previous day shows in 00:00-07:00
  const overlappingAll = plan.allCues.filter(
    (c) => c.endMs > bandStartMs && c.startMs < bandEndMs,
  );
  const flightBandCues = overlappingAll.filter((c) => c.category === 'flight');
  const physBandCategories = new Set(['sleep', 'seek-light', 'avoid-light', 'nap', 'exercise']);
  const physBandCues = overlappingAll.filter((c) => physBandCategories.has(c.category));

  const cbtMinHourInContext =
    day.contextTimeZone === plan.destinationAirport.timeZone
      ? day.phase.cbtMinDestHour
      : day.phase.cbtMinOriginHour;
  const cbtLeftPct = (cbtMinHourInContext / 24) * 100;

  return (
    <section aria-label="Daily circadian protocol timeline">
      {/* Day Selector Strip */}
      <div className="day-strip" role="tablist" aria-label="Protocol days">
        {plan.days.map((d) => {
          const hasDeviation = plan.deviations.some((dev) => dev.dayIndex === d.dayIndex);
          return (
            <button
              key={d.dayIndex}
              type="button"
              role="tab"
              aria-selected={d.dayIndex === day.dayIndex}
              className={`day-pill ${d.dayIndex === day.dayIndex ? 'active' : ''}`}
              onClick={() => onSelectDay(d.dayIndex)}
            >
              <div className="day-pill-head">
                <span className="mono">{d.phase.dayLabel}</span>
                <span style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
                  {d.flightsOnDay.length > 0 && <Plane size={12} color="#38bdf8" />}
                  {hasDeviation && <AlertTriangle size={12} color="#f59e0b" />}
                </span>
              </div>
              <div className="day-pill-title">{d.title}</div>
              <div className="day-pill-meta">
                <span>{d.contextCity}</span>
                <span className="mono">{d.phase.adaptationPercent}%</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 24-Hour Circadian Band */}
      <div className="panel panel-tight day-band-wrap">
        <div className="day-band-header">
          <div>
            <div className="section-kicker">
              24-Hour Circadian Rhythm · {day.contextCity} Local Time
            </div>
            <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {day.subtitle} · Biological CBTmin at{' '}
              <span className="mono" style={{ color: '#f43f5e', fontWeight: 600 }}>
                {formatFractionalHour(cbtMinHourInContext, use24hClock)}
              </span>
            </div>
          </div>
          {dayDeviations.length > 0 && (
            <span
              className="tag"
              style={{
                borderColor: 'rgba(245, 158, 11, 0.45)',
                color: '#f59e0b',
              }}
            >
              <AlertTriangle size={12} />
              {dayDeviations.length} deviation recalibrated
            </span>
          )}
        </div>

        <div
          className={`band-24h ${flightBandCues.length > 0 ? 'has-flight-rail' : ''}`}
          aria-label="24 hour visual cue overview"
        >
          {/* Dedicated flight rail so flight blocks never obscure sleep/light cues */}
          {flightBandCues.map((cue) => {
            const relStart = Math.max(0, (cue.startMs - bandStartMs) / bandSpanMs);
            const relEnd = Math.min(1, (cue.endMs - bandStartMs) / bandSpanMs);
            if (relEnd <= 0 || relStart >= 1) return null;
            const widthPct = Math.max(3, (relEnd - relStart) * 100);
            const leftPct = relStart * 100;
            return (
              <button
                key={`band-${cue.id}`}
                type="button"
                className="band-flight-segment"
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                }}
                title={`${cue.title} (${formatFractionalHour(getFractionalHourInZone(cue.startMs, day.contextTimeZone), use24hClock)})`}
                onClick={() => onPreviewCue(cue)}
              >
                {widthPct >= 10 ? `✈ ${cue.shortLabel}` : ''}
              </button>
            );
          })}

          {physBandCues.map((cue) => {
            const relStart = Math.max(0, (cue.startMs - bandStartMs) / bandSpanMs);
            const relEnd = Math.min(1, (cue.endMs - bandStartMs) / bandSpanMs);
            if (relEnd <= 0 || relStart >= 1) return null;
            const widthPct = Math.max(2.2, (relEnd - relStart) * 100);
            const leftPct = relStart * 100;
            const meta = CUE_META[cue.category];
            return (
              <button
                key={`band-${cue.id}`}
                type="button"
                className="band-segment"
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  background: meta.color,
                  border: 'none',
                }}
                title={`${cue.title} (${formatFractionalHour(getFractionalHourInZone(cue.startMs, day.contextTimeZone), use24hClock)})`}
                onClick={() => onPreviewCue(cue)}
              >
                {widthPct >= 9 ? cue.shortLabel : ''}
              </button>
            );
          })}

          <div
            className="band-cbtmin-marker"
            style={{ left: `${cbtLeftPct}%` }}
            title={`Estimated CBTmin: ${formatFractionalHour(cbtMinHourInContext, use24hClock)}`}
          />
        </div>
        <div className="band-ticks">
          <span>{use24hClock ? '00:00' : '12 AM'}</span>
          <span>{use24hClock ? '06:00' : '6 AM'}</span>
          <span>{use24hClock ? '12:00' : '12 PM'}</span>
          <span>{use24hClock ? '18:00' : '6 PM'}</span>
          <span>{use24hClock ? '24:00' : '12 AM'}</span>
        </div>
      </div>

      {/* Filters & Timezone Display Controls */}
      <div className="toolbar-row">
        <div className="filter-chips" role="group" aria-label="Filter cue categories">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`chip ${filter === opt.id ? 'active' : ''}`}
              aria-pressed={filter === opt.id}
              onClick={() => setFilter(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '0.74rem',
              color: 'var(--text-muted)',
            }}
          >
            <Clock size={13} aria-hidden="true" />
            Clock:
          </span>
          {(
            [
              ['adaptive', 'Adaptive'],
              ['origin', plan.originAirport.iata],
              ['destination', plan.destinationAirport.iata],
              ['dual', 'Dual'],
            ] as [TimeDisplayMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`chip ${timeDisplayMode === mode ? 'active' : ''}`}
              aria-pressed={timeDisplayMode === mode}
              onClick={() => onChangeTimeDisplayMode(mode)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className={`chip mono ${use24hClock ? 'active' : ''}`}
            aria-pressed={use24hClock}
            onClick={onToggle24hClock}
            title="Toggle 12h / 24h clock format"
          >
            {use24hClock ? '24h' : '12h'}
          </button>
        </div>
      </div>

      {/* Cue Cards */}
      <div className="cue-list">
        {visibleCues.length === 0 ? (
          <div className="panel" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
            No cues in this category for {day.title}.
          </div>
        ) : (
          visibleCues.map((cue) => {
            const meta = CUE_META[cue.category];
            const times = formatCueTimestamps(
              cue,
              timeDisplayMode,
              plan.originAirport,
              plan.destinationAirport,
              use24hClock,
            );
            const isDone = completedCueIds.has(cue.id);
            const isExpanded = expandedScienceIds.has(cue.id);
            const isPreviewing = previewCueId === cue.id;

            return (
              <article
                key={cue.id}
                className={`cue-card ${isDone ? 'completed' : ''} ${isPreviewing ? 'previewing' : ''}`}
                style={{ ['--cue-color' as string]: meta.color }}
              >
                <div className="cue-time-col">
                  <div className="cue-time-primary">{times.primary}</div>
                  {times.secondary && <div className="cue-time-secondary">{times.secondary}</div>}
                </div>

                <div>
                  <div className="cue-head">
                    <span className="cue-icon-badge" aria-hidden="true">
                      {meta.icon(15)}
                    </span>
                    <span className="cue-title">{cue.title}</span>
                    {cue.intensity && <span className="tag">{cue.intensity}</span>}
                    {cue.inFlight && cue.category !== 'flight' && (
                      <span className="tag tag-flight">
                        <Plane size={11} aria-hidden="true" />
                        In-Flight
                      </span>
                    )}
                  </div>
                  <p className="cue-guidance">{cue.guidance}</p>

                  {isExpanded && (
                    <div className="cue-science">
                      <strong>Chronobiology rationale:</strong> {cue.scienceNote}
                    </div>
                  )}
                </div>

                <div className="cue-actions">
                  <button
                    type="button"
                    className={`icon-btn ${isDone ? 'done' : ''}`}
                    aria-pressed={isDone}
                    onClick={() => onToggleComplete(cue.id)}
                    title={isDone ? 'Mark as not completed' : 'Mark cue completed'}
                  >
                    <Check size={13} aria-hidden="true" />
                    {isDone ? 'Done' : 'Check'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-pressed={isPreviewing}
                    onClick={() => onPreviewCue(cue)}
                    title="Preview this moment's adaptive atmosphere"
                  >
                    <Eye size={13} aria-hidden="true" />
                    Preview
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => toggleScience(cue.id)}
                    aria-expanded={isExpanded}
                  >
                    {isExpanded ? (
                      <ChevronUp size={13} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={13} aria-hidden="true" />
                    )}
                    Why?
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

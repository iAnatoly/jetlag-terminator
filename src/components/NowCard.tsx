import {
  AlertTriangle,
  ArrowRight,
  Download,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { formatFractionalHour } from '../engine/timezone';
import type {
  CircadianAtmosphere,
  CircadianCue,
  DayPlan,
  ProtocolPlan,
  TimeDisplayMode,
} from '../engine/types';
import { CUE_META, formatCueTimestamps } from './cueMeta';

interface NowCardProps {
  plan: ProtocolPlan;
  selectedDay: DayPlan;
  spotlightCue: CircadianCue | null;
  effectiveAtmosphere: CircadianAtmosphere;
  timeDisplayMode: TimeDisplayMode;
  use24hClock: boolean;
  isPreviewingCue: boolean;
  onClearPreview: () => void;
  onOpenRecalibrate: () => void;
  onExportIcs: () => void;
  onEditTrip: () => void;
}

const ATMOSPHERE_COPY: Record<CircadianAtmosphere, string> = {
  solar: 'Solar Phase · Bright Light Active',
  amber: 'Transition Phase · Steady Rhythm',
  dusk: 'Dusk Shield · Low-Lux Protection',
  night: 'Deep Night · Core Sleep Window',
};

export function NowCard({
  plan,
  selectedDay,
  spotlightCue,
  effectiveAtmosphere,
  timeDisplayMode,
  use24hClock,
  isPreviewingCue,
  onClearPreview,
  onOpenRecalibrate,
  onExportIcs,
  onEditTrip,
}: NowCardProps) {
  const { direction, originAirport, destinationAirport } = plan;
  const phase = selectedDay.phase;

  const strategyBadge = direction.isZeroShift
    ? 'Same Timezone · 0h Shift'
    : direction.chosenDirection === 'stay-home'
      ? `Stay on ${originAirport.city} Time`
      : direction.chosenDirection === 'advance'
        ? `Phase Advance · +${direction.advanceHours}h East`
        : `Phase Delay · -${direction.delayHours}h West`;

  const cueTimes = spotlightCue
    ? formatCueTimestamps(
        spotlightCue,
        timeDisplayMode,
        originAirport,
        destinationAirport,
        use24hClock,
      )
    : null;

  const recalStatusLabel =
    phase.deviationAdjustmentHours !== 0
      ? `Includes ${phase.deviationAdjustmentHours > 0 ? '+' : ''}${phase.deviationAdjustmentHours}h recal`
      : phase.cumulativeDeviationHours !== 0
        ? `Recalibrated (${phase.cumulativeDeviationHours > 0 ? '+' : ''}${phase.cumulativeDeviationHours}h net)`
        : 'On schedule';

  return (
    <section className="hero-grid" aria-label="Circadian status summary">
      <div className="panel hero-card">
        <div className="hero-top-row">
          <span className="status-pill">
            <Sparkles size={13} aria-hidden="true" />
            {ATMOSPHERE_COPY[effectiveAtmosphere]}
          </span>
          <span className="tag mono">{strategyBadge}</span>
        </div>

        <div className="hero-route-line">
          <span className="section-kicker">
            {originAirport.iata} <ArrowRight size={11} style={{ verticalAlign: 'middle' }} />{' '}
            {destinationAirport.iata} · {selectedDay.title}
          </span>
          {isPreviewingCue && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClearPreview}>
              Reset Preview
            </button>
          )}
        </div>

        <h1 className="display-heading">
          {spotlightCue ? spotlightCue.title : plan.trip.name}
        </h1>

        {cueTimes && spotlightCue && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginTop: '10px',
              flexWrap: 'wrap',
            }}
          >
            <span
              className="tag mono"
              style={{
                color: CUE_META[spotlightCue.category].color,
                borderColor: CUE_META[spotlightCue.category].color,
              }}
            >
              {CUE_META[spotlightCue.category].icon(13)}
              {cueTimes.primary}
            </span>
            {cueTimes.secondary && (
              <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                ({cueTimes.secondary})
              </span>
            )}
            {spotlightCue.intensity && <span className="tag">{spotlightCue.intensity}</span>}
          </div>
        )}

        <p className="hero-guidance">
          {spotlightCue ? spotlightCue.guidance : direction.rationale}
        </p>

        {plan.scheduleWarnings.length > 0 && (
          <div className="flight-status-msg error" style={{ marginBottom: '12px' }} role="alert">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>{plan.scheduleWarnings[0]}</span>
          </div>
        )}

        <div className="hero-actions">
          <button type="button" className="btn btn-primary" onClick={onOpenRecalibrate}>
            <RefreshCw size={14} aria-hidden="true" />
            I Deviated · Recalibrate
            {plan.deviations.length > 0 && (
              <span
                className="mono"
                style={{
                  padding: '1px 6px',
                  borderRadius: '999px',
                  background: 'rgba(0,0,0,0.2)',
                  fontSize: '0.72rem',
                }}
              >
                {plan.deviations.length}
              </span>
            )}
          </button>
          <button type="button" className="btn" onClick={onExportIcs}>
            <Download size={14} aria-hidden="true" />
            Export .ics Calendar
          </button>
          <button type="button" className="btn btn-ghost" onClick={onEditTrip}>
            <SlidersHorizontal size={14} aria-hidden="true" />
            Edit Trip
          </button>
        </div>
      </div>

      <div className="panel clocks-stack">
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '6px',
            }}
          >
            <span className="section-kicker">Biological Clock Alignment</span>
            <span className="mono" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              {phase.adaptationPercent}% adapted
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${phase.adaptationPercent}%` }} />
          </div>
          <p style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', margin: '9px 0 0' }}>
            {direction.rationale}
          </p>
        </div>

        <div className="clock-metrics-grid">
          <div className="metric-tile">
            <div className="metric-label">CBTmin ({destinationAirport.iata})</div>
            <div className="metric-value">
              {formatFractionalHour(phase.cbtMinDestHour, use24hClock)}
            </div>
            <div className="metric-sub">
              Target: {formatFractionalHour(phase.targetCbtMinDestHour, use24hClock)}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-label">DLMO Melatonin</div>
            <div className="metric-value">
              {formatFractionalHour(phase.dlmoDestHour, use24hClock)}
            </div>
            <div className="metric-sub">
              Shift today:{' '}
              {phase.dailyShiftHours === 0
                ? '0.0h'
                : `${phase.dailyShiftHours > 0 ? '+' : ''}${phase.dailyShiftHours.toFixed(1)}h`}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-label">Adaptation Time</div>
            <div className="metric-value">
              {direction.isZeroShift
                ? '0d'
                : direction.chosenDirection === 'stay-home'
                  ? 'Anchored'
                  : `~${plan.daysToAdapt}d`}
            </div>
            <div className="metric-sub">
              {direction.isZeroShift
                ? 'No shift needed'
                : `~${plan.estimatedSymptomReductionPct}% less jetlag`}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-label">Remaining Shift</div>
            <div className="metric-value">
              {Math.abs(phase.remainingShiftHours) < 0.2
                ? '0.0h'
                : `${Math.abs(phase.remainingShiftHours).toFixed(1)}h`}
            </div>
            <div className="metric-sub">{recalStatusLabel}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

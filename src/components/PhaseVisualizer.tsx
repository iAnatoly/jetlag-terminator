import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { formatFractionalHour, normalizeHour } from '../engine/timezone';
import type { DeviationLog, ProtocolPlan } from '../engine/types';

interface PhaseVisualizerProps {
  plan: ProtocolPlan;
  selectedDayIndex: number;
  onSelectDay: (idx: number) => void;
  use24hClock: boolean;
  onOpenRecalibrate: () => void;
  onRemoveDeviation: (id: string) => void;
}

/**
 * Smooth continuous human light PRC model relative to CBTmin (hours -12..+12):
 * - Before CBTmin (-10..0): Phase Delay (negative values shift clock later)
 * - After CBTmin (0..+10): Phase Advance (positive values shift clock earlier)
 */
function prcAmplitude(relHourFromCbtMin: number): number {
  const r = relHourFromCbtMin;
  const delayLobe = -2.45 * Math.exp(-Math.pow((r + 3.1) / 3.3, 2));
  const advanceLobe = 1.95 * Math.exp(-Math.pow((r - 2.7) / 3.0, 2));
  const crossover = Math.tanh(r / 1.05);
  return Math.abs(crossover) * (r < 0 ? delayLobe : advanceLobe);
}

const DEVIATION_LABELS: Record<DeviationLog['type'], string> = {
  'missed-light': 'Missed bright light',
  'unexpected-light': 'Unexpected bright light (antidromic)',
  'slept-later': 'Slept later than planned',
  'slept-earlier': 'Slept earlier than planned',
  'skipped-melatonin': 'Skipped melatonin',
};

function formatYAxisHour(hr: number, use24h: boolean): string {
  if (use24h) {
    return hr === 24 ? '24:00' : `${String(hr).padStart(2, '0')}:00`;
  }
  if (hr === 0 || hr === 24) return '12 AM';
  if (hr === 12) return '12 PM';
  return hr < 12 ? `${hr} AM` : `${hr - 12} PM`;
}

export function PhaseVisualizer({
  plan,
  selectedDayIndex,
  onSelectDay,
  use24hClock,
  onOpenRecalibrate,
  onRemoveDeviation,
}: PhaseVisualizerProps) {
  const days = plan.days;
  const activeDay = days[selectedDayIndex] ?? days[0]!;

  // SVG dimensions for Trajectory Chart
  const W = 760;
  const H = 290;
  const padL = 62;
  const padR = 26;
  const padT = 26;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xForDay = (idx: number) =>
    days.length <= 1 ? padL + plotW / 2 : padL + (idx / (days.length - 1)) * plotW;

  const yForHour = (h: number) => padT + (normalizeHour(h) / 24) * plotH;

  const buildWrappedPath = (hours: number[]): string => {
    let d = '';
    for (let i = 0; i < hours.length; i++) {
      const h = normalizeHour(hours[i]!);
      const x = xForDay(i);
      const y = yForHour(h);
      if (i === 0) {
        d += `M ${x.toFixed(1)} ${y.toFixed(1)}`;
      } else {
        const prevH = normalizeHour(hours[i - 1]!);
        const jump = Math.abs(h - prevH);
        d += jump > 10 ? ` M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
    }
    return d;
  };

  const cbtPath = buildWrappedPath(days.map((d) => d.phase.cbtMinDestHour));
  const dlmoPath = buildWrappedPath(days.map((d) => d.phase.dlmoDestHour));
  const targetY = yForHour(activeDay.phase.targetCbtMinDestHour);

  // PRC Curve SVG coordinates
  const prcW = 760;
  const prcH = 225;
  const pPadL = 56;
  const pPadR = 24;
  const pPadT = 24;
  const pPadB = 38;
  const pPlotW = prcW - pPadL - pPadR;
  const pPlotH = prcH - pPadT - pPadB;
  const pMidY = pPadT + pPlotH / 2;

  const xForRel = (rel: number) => pPadL + ((rel + 12) / 24) * pPlotW;
  const yForAmp = (amp: number) => pMidY - (amp / 2.8) * (pPlotH / 2);

  const prcPoints: string[] = [];
  for (let rel = -12; rel <= 12; rel += 0.25) {
    const x = xForRel(rel);
    const y = yForAmp(prcAmplitude(rel));
    prcPoints.push(`${rel === -12 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  const prcCurvePath = prcPoints.join(' ');

  // Reflect the active day's actual shift direction (including return legs and stay-home mode)
  const dayDir = activeDay.phase.activeDirection;
  const isDelay = dayDir === 'delay';
  const isAdvance = dayDir === 'advance';
  const isStayHome = dayDir === 'stay-home';

  const seekRange: [number, number] | null = isStayHome
    ? null
    : isDelay
      ? [-7.5, -3.5]
      : [1.8, 5.3];
  const avoidRanges: [number, number][] = isStayHome
    ? [
        [-7.5, -3.5],
        [1.8, 5.3],
      ]
    : isDelay
      ? [[1.8, 5.3]]
      : [[-7.5, -3.5]];

  const showShortDateOnXAxis = days.length > 7;

  return (
    <div className="viz-grid">
      {/* 1. Multi-Day CBTmin & DLMO Trajectory */}
      <section className="panel" aria-label="Circadian phase trajectory">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '12px',
          }}
        >
          <div>
            <div className="section-kicker">
              Biological Phase Migration · {plan.destinationAirport.city} Local Clock
            </div>
            <h2 className="display-heading" style={{ fontSize: '1.75rem' }}>
              CBTmin & Melatonin Onset Trajectory
            </h2>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span className="tag mono">
              Target CBTmin: {formatFractionalHour(activeDay.phase.targetCbtMinDestHour, use24hClock)}
            </span>
            <button type="button" className="btn btn-sm" onClick={onOpenRecalibrate}>
              <Plus size={13} aria-hidden="true" />
              Log Deviation
            </button>
          </div>
        </div>

        <svg
          className="svg-chart"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Multi-day CBTmin and DLMO shift chart"
        >
          {/* Horizontal grid lines every 6h */}
          {[0, 6, 12, 18, 24].map((hr) => {
            const y = padT + (hr / 24) * plotH;
            return (
              <g key={hr}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray="3 4"
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--text-muted)"
                  fontSize="11"
                  fontFamily="var(--font-mono)"
                >
                  {formatYAxisHour(hr, use24hClock)}
                </text>
              </g>
            );
          })}

          {/* Travel day vertical highlight columns */}
          {days.map((d, i) => {
            if (!d.phase.isTravelDay) return null;
            const x = xForDay(i);
            return (
              <rect
                key={`travel-${d.dayIndex}`}
                x={x - 18}
                y={padT}
                width={36}
                height={plotH}
                rx={8}
                fill="rgba(14, 165, 233, 0.1)"
              />
            );
          })}

          {/* Target CBTmin horizontal reference band */}
          <rect
            x={padL}
            y={Math.max(padT, targetY - 12)}
            width={plotW}
            height={24}
            fill="rgba(16, 185, 129, 0.11)"
          />
          <line
            x1={padL}
            y1={targetY}
            x2={W - padR}
            y2={targetY}
            stroke="#10b981"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />

          {/* DLMO trajectory line */}
          <path
            d={dlmoPath}
            fill="none"
            stroke="#c084fc"
            strokeWidth="2.2"
            strokeDasharray="6 4"
            opacity="0.88"
          />

          {/* CBTmin trajectory line */}
          <path d={cbtPath} fill="none" stroke="#f43f5e" strokeWidth="3" strokeLinecap="round" />

          {/* Keyboard-accessible day nodes */}
          {days.map((d, i) => {
            const x = xForDay(i);
            const yCbt = yForHour(d.phase.cbtMinDestHour);
            const yDlmo = yForHour(d.phase.dlmoDestHour);
            const isSelected = d.dayIndex === selectedDayIndex;
            const hasDev = d.phase.deviationAdjustmentHours !== 0;
            const xAxisLabel = showShortDateOnXAxis
              ? d.phase.dayLabel.split(', ')[1] ?? d.phase.dayLabel
              : d.phase.dayLabel.split(',')[0] ?? d.phase.dayLabel;

            return (
              <g
                key={d.dayIndex}
                role="button"
                tabIndex={0}
                aria-label={`${d.phase.dayLabel}, ${d.title}, ${d.phase.adaptationPercent}% adapted`}
                style={{ cursor: 'pointer', outline: 'none' }}
                onClick={() => onSelectDay(d.dayIndex)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDay(d.dayIndex);
                  }
                }}
              >
                {isSelected && (
                  <line
                    x1={x}
                    y1={padT}
                    x2={x}
                    y2={H - padB}
                    stroke="var(--accent)"
                    strokeWidth="1.2"
                    opacity="0.6"
                  />
                )}
                <circle
                  cx={x}
                  cy={yDlmo}
                  r={isSelected ? 5 : 3.5}
                  fill="#c084fc"
                  stroke="var(--bg-base)"
                  strokeWidth="1.5"
                />
                <circle
                  cx={x}
                  cy={yCbt}
                  r={isSelected ? 7 : 5}
                  fill={hasDev ? '#f59e0b' : '#f43f5e'}
                  stroke="var(--bg-base)"
                  strokeWidth="2"
                />
                <text
                  x={x}
                  y={H - padB + 17}
                  textAnchor="middle"
                  fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                  fontSize="10"
                  fontWeight={isSelected ? 700 : 400}
                  fontFamily="var(--font-mono)"
                >
                  {xAxisLabel}
                </text>
                <text
                  x={x}
                  y={H - padB + 31}
                  textAnchor="middle"
                  fill={isSelected ? 'var(--accent)' : 'var(--text-muted)'}
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {d.phase.adaptationPercent}%
                </text>
              </g>
            );
          })}
        </svg>

        <div className="legend-row">
          <span>
            <span className="legend-dot" style={{ background: '#f43f5e' }} />
            CBTmin (Core Body Temp Min)
          </span>
          <span>
            <span className="legend-dot" style={{ background: '#c084fc' }} />
            DLMO (Dim Light Melatonin Onset)
          </span>
          <span>
            <span className="legend-dot" style={{ background: '#10b981' }} />
            Target {plan.destinationAirport.iata} Rhythm
          </span>
          <span>
            <span className="legend-dot" style={{ background: '#0ea5e9' }} />
            Flight Day
          </span>
          {plan.deviations.length > 0 && (
            <span>
              <span className="legend-dot" style={{ background: '#f59e0b' }} />
              Recalibrated Day
            </span>
          )}
        </div>
      </section>

      {/* 2. Human Light Phase Response Curve (PRC) */}
      <section className="panel" aria-label="Human Light Phase Response Curve">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '10px',
          }}
        >
          <div>
            <div className="section-kicker">
              Khalsa et al. Light PRC · Relative to {activeDay.title} CBTmin (
              {formatFractionalHour(activeDay.phase.cbtMinDestHour, use24hClock)}{' '}
              {plan.destinationAirport.iata})
            </div>
            <h2 className="display-heading" style={{ fontSize: '1.65rem' }}>
              Why Light Timing Flips at CBTmin
            </h2>
          </div>
          <span className="tag mono">
            {isAdvance
              ? 'Targeting Advance Lobe (+)'
              : isDelay
                ? 'Targeting Delay Lobe (−)'
                : 'Shielding Both Lobes'}
          </span>
        </div>

        <svg
          className="svg-chart"
          viewBox={`0 0 ${prcW} ${prcH}`}
          role="img"
          aria-label="Human light Phase Response Curve showing advance and delay windows"
        >
          {/* Seek Light Window Shade */}
          {seekRange && (
            <g>
              <rect
                x={xForRel(seekRange[0])}
                y={pPadT}
                width={xForRel(seekRange[1]) - xForRel(seekRange[0])}
                height={pPlotH}
                rx={6}
                fill="rgba(245, 158, 11, 0.16)"
              />
              <text
                x={(xForRel(seekRange[0]) + xForRel(seekRange[1])) / 2}
                y={pPadT + 15}
                textAnchor="middle"
                fill="#f59e0b"
                fontSize="10.5"
                fontWeight="600"
              >
                SEEK LIGHT
              </text>
            </g>
          )}

          {/* Avoid Light Window Shade(s) */}
          {avoidRanges.map((range, idx) => (
            <g key={`avoid-${idx}`}>
              <rect
                x={xForRel(range[0])}
                y={pPadT}
                width={xForRel(range[1]) - xForRel(range[0])}
                height={pPlotH}
                rx={6}
                fill="rgba(168, 85, 247, 0.15)"
              />
              <text
                x={(xForRel(range[0]) + xForRel(range[1])) / 2}
                y={pPadT + 15}
                textAnchor="middle"
                fill="#c084fc"
                fontSize="10.5"
                fontWeight="600"
              >
                AVOID LIGHT
              </text>
            </g>
          ))}

          {/* Zero axis */}
          <line
            x1={pPadL}
            y1={pMidY}
            x2={prcW - pPadR}
            y2={pMidY}
            stroke="var(--border-strong)"
          />

          {/* CBTmin crossover line at 0 */}
          <line
            x1={xForRel(0)}
            y1={pPadT}
            x2={xForRel(0)}
            y2={prcH - pPadB}
            stroke="#f43f5e"
            strokeWidth="1.6"
            strokeDasharray="4 4"
          />

          {/* Y axis labels */}
          <text
            x={pPadL - 8}
            y={pPadT + 12}
            textAnchor="end"
            fill="#10b981"
            fontSize="10.5"
            fontFamily="var(--font-mono)"
          >
            +2h Adv
          </text>
          <text
            x={pPadL - 8}
            y={pMidY + 4}
            textAnchor="end"
            fill="var(--text-muted)"
            fontSize="10.5"
            fontFamily="var(--font-mono)"
          >
            0h
          </text>
          <text
            x={pPadL - 8}
            y={prcH - pPadB - 4}
            textAnchor="end"
            fill="#38bdf8"
            fontSize="10.5"
            fontFamily="var(--font-mono)"
          >
            −2h Del
          </text>

          {/* PRC Curve */}
          <path
            d={prcCurvePath}
            fill="none"
            stroke="var(--text-primary)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />

          {/* X-axis ticks */}
          {[-12, -8, -4, 0, 4, 8, 12].map((rel) => (
            <text
              key={rel}
              x={xForRel(rel)}
              y={prcH - pPadB + 18}
              textAnchor="middle"
              fill={rel === 0 ? '#f43f5e' : 'var(--text-muted)'}
              fontSize="10.5"
              fontWeight={rel === 0 ? 700 : 400}
              fontFamily="var(--font-mono)"
            >
              {rel === 0 ? 'CBTmin' : `${rel > 0 ? '+' : ''}${rel}h`}
            </text>
          ))}
        </svg>

        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '8px 0 0' }}>
          Light arriving <strong>after</strong> your CBTmin shifts your circadian pacemaker earlier
          (phase advance); light arriving <strong>before</strong> CBTmin pushes it later (phase
          delay). Crossing that boundary accidentally causes antidromic rebound — which is why
          Jetlag Terminator pairs every bright-light window with a strict opposing light-avoidance
          shield.
        </p>
      </section>

      {/* 3. Logged Deviations Panel */}
      <section className="panel" aria-label="Logged deviations">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
            marginBottom: '12px',
          }}
        >
          <div>
            <div className="section-kicker">Dynamic Recalibration Log</div>
            <div style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Log real-world sleep or light deviations — Jetlag Terminator immediately re-simulates
              every downstream day.
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenRecalibrate}>
            <Plus size={14} aria-hidden="true" />
            Log Deviation
          </button>
        </div>

        {plan.deviations.length === 0 ? (
          <div
            style={{
              padding: '14px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              fontSize: '0.84rem',
              color: 'var(--text-muted)',
            }}
          >
            No deviations logged — your protocol is running at optimal theoretical velocity.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {plan.deviations.map((dev) => {
              const targetDay = plan.days[dev.dayIndex];
              return (
                <div key={dev.id} className="toggle-row" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <AlertTriangle size={16} color="#f59e0b" aria-hidden="true" />
                    <div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                        {DEVIATION_LABELS[dev.type]} ·{' '}
                        <span className="mono">{dev.hours}h</span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {targetDay ? targetDay.title : `Day ${dev.dayIndex + 1}`}
                        {dev.note ? ` — ${dev.note}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onRemoveDeviation(dev.id)}
                    title="Remove deviation and restore trajectory"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Undo
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { DeviationLog, DeviationType, ProtocolPlan } from '../engine/types';

interface RecalibrateModalProps {
  plan: ProtocolPlan;
  defaultDayIndex: number;
  onClose: () => void;
  onSubmit: (deviation: DeviationLog) => void;
}

const DEVIATION_OPTIONS: {
  id: DeviationType;
  label: string;
  desc: string;
  defaultHours: number;
}[] = [
  {
    id: 'unexpected-light',
    label: 'Got unexpected bright light',
    desc: 'Stepped into bright sun or terminal during an Avoid-Light window (antidromic push).',
    defaultHours: 1.5,
  },
  {
    id: 'missed-light',
    label: 'Missed scheduled bright light',
    desc: 'Stayed indoors or overcast cabin during a Seek-Light window.',
    defaultHours: 2,
  },
  {
    id: 'slept-later',
    label: 'Slept later than planned',
    desc: 'Fell asleep or woke up later than your target core sleep window.',
    defaultHours: 1.5,
  },
  {
    id: 'slept-earlier',
    label: 'Slept earlier than planned',
    desc: 'Crashed early or woke earlier than scheduled.',
    defaultHours: 1.5,
  },
  {
    id: 'skipped-melatonin',
    label: 'Skipped melatonin dose',
    desc: 'Did not take scheduled chronobiotic melatonin.',
    defaultHours: 1,
  },
];

export function RecalibrateModal({
  plan,
  defaultDayIndex,
  onClose,
  onSubmit,
}: RecalibrateModalProps) {
  const [dayIndex, setDayIndex] = useState<number>(defaultDayIndex);
  const [type, setType] = useState<DeviationType>('unexpected-light');
  const [hours, setHours] = useState<number>(1.5);
  const [note, setNote] = useState<string>('');

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [onClose]);

  const handleSelectType = (next: DeviationType) => {
    setType(next);
    const opt = DEVIATION_OPTIONS.find((o) => o.id === next);
    if (opt) setHours(opt.defaultHours);
  };

  const handleConfirm = () => {
    onSubmit({
      id: `dev-${Date.now()}`,
      dayIndex,
      type,
      hours,
      note: note.trim() || undefined,
      timestampIso: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recalibrate-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '12px',
          }}
        >
          <div>
            <div className="section-kicker">Dynamic Circadian Recalibration</div>
            <h2
              id="recalibrate-modal-title"
              className="display-heading"
              style={{ fontSize: '1.65rem' }}
            >
              Log a Real-World Deviation
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close recalibration dialog"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 14px' }}>
          Travel rarely goes perfectly to plan. Tell Jetlag Terminator what happened and we will
          recalculate your biological CBTmin and adjust every remaining day automatically.
        </p>

        <label className="field" style={{ marginBottom: '12px' }}>
          <span className="field-label">Which day did this happen?</span>
          <select
            className="select"
            value={dayIndex}
            onChange={(e) => setDayIndex(Number(e.target.value))}
          >
            {plan.days.map((d) => (
              <option key={d.dayIndex} value={d.dayIndex}>
                {d.phase.dayLabel} — {d.title}
              </option>
            ))}
          </select>
        </label>

        <div className="field" style={{ marginBottom: '12px' }}>
          <span className="field-label">What changed?</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {DEVIATION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={type === opt.id}
                onClick={() => handleSelectType(opt.id)}
                className={`preset-card ${type === opt.id ? 'active' : ''}`}
                style={{ padding: '10px 12px' }}
              >
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{opt.label}</div>
                <div className="preset-tag">{opt.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {type !== 'skipped-melatonin' && (
          <label className="field" style={{ marginBottom: '12px' }}>
            <span className="field-label">
              Duration / Magnitude: <span className="mono">{hours} hours</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={4}
              step={0.5}
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              style={{ accentColor: 'var(--accent)' }}
            />
          </label>
        )}

        <label className="field" style={{ marginBottom: '18px' }}>
          <span className="field-label">Optional note</span>
          <input
            type="text"
            className="input"
            placeholder="e.g. Delayed flight at Zurich Airport"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleConfirm}>
            <RefreshCw size={14} aria-hidden="true" />
            Recalculate Protocol
          </button>
        </div>
      </div>
    </div>
  );
}

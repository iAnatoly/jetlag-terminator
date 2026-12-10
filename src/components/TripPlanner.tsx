import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  Loader2,
  Plane,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { AIRPORTS, findAirport, getAirport, PRESET_TRIPS } from '../data/airports';
import {
  FLIGHT_DIRECTORY,
  searchLocalFlights,
  type FlightScheduleRecord,
} from '../data/flights';
import { computeBaselineMarkers, computeDailyShiftRates } from '../engine/circadian';
import {
  lookupFlight,
  type FlightApiConfig,
  type LiveFlightApiProvider,
} from '../engine/flightLookup';
import {
  addCalendarDays,
  formatDateInZone,
  formatFractionalHour,
  hoursToMs,
  isValidLocalIso,
  safeLocalIsoToUtcMs,
  utcMsToLocalIso,
} from '../engine/timezone';
import type {
  Chronotype,
  FlightLeg,
  StrategyMode,
  TripConfig,
  UserProfile,
} from '../engine/types';

interface TripPlannerProps {
  trip: TripConfig;
  profile: UserProfile;
  use24hClock: boolean;
  flightApiConfig: FlightApiConfig;
  scheduleWarnings: string[];
  onUpdateTrip: (
    updater: (prev: TripConfig) => TripConfig,
    options?: { resetProgress?: boolean },
  ) => void;
  onChangeProfile: (next: UserProfile) => void;
  onChangeFlightApiConfig: (next: FlightApiConfig) => void;
  onSelectPreset: (presetId: string) => void;
  onResetAll: () => void;
  onViewTimeline: () => void;
}

interface LegLookupStatus {
  loading: boolean;
  message?: string;
  warning?: string;
  isError?: boolean;
  source?: string;
}

const CHRONOTYPES: { id: Chronotype; label: string; desc: string }[] = [
  { id: 'early', label: 'Early Lark', desc: 'Alert at dawn' },
  { id: 'moderate-early', label: 'Mild Early', desc: 'Morning lean' },
  { id: 'intermediate', label: 'Balanced', desc: 'Typical clock' },
  { id: 'moderate-late', label: 'Mild Owl', desc: 'Evening lean' },
  { id: 'late', label: 'Night Owl', desc: 'Late peak' },
];

function hourToTimeInput(hour: number): string {
  const totalMin = Math.round((((hour % 24) + 24) % 24) * 60) % 1440;
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function timeInputToHour(val: string, fallback: number): number {
  const parts = val.split(':').map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return fallback;
  }
  return (parts[0] ?? 0) + (parts[1] ?? 0) / 60;
}

function buildTripName(legs: FlightLeg[], fallback: string): string {
  if (legs.length === 0) return fallback;
  const first = legs[0]!;
  const last = legs[legs.length - 1]!;
  const origin = getAirport(first.fromIata, first.fromTimeZone, first.fromCity);

  if (legs.length >= 2 && last.toIata === first.fromIata) {
    // Find longest-stay primary destination for multi-leg connecting round trips
    let primaryIdx = 0;
    let longestStay = -Infinity;
    const now = Date.now();
    for (let i = 0; i < legs.length - 1; i++) {
      const a = legs[i]!;
      const b = legs[i + 1]!;
      const arrA = safeLocalIsoToUtcMs(a.arrivalLocal, getAirport(a.toIata, a.toTimeZone).timeZone, now);
      const depB = safeLocalIsoToUtcMs(b.departureLocal, getAirport(b.fromIata, b.fromTimeZone).timeZone, now);
      if (depB - arrA > longestStay) {
        longestStay = depB - arrA;
        primaryIdx = i;
      }
    }
    const primaryLeg = legs[primaryIdx]!;
    const dest = getAirport(primaryLeg.toIata, primaryLeg.toTimeZone, primaryLeg.toCity);
    return `${origin.city} ↔ ${dest.city}`;
  }

  const dest = getAirport(last.toIata, last.toTimeZone, last.toCity);
  return `${origin.city} → ${dest.city}`;
}

export function TripPlanner({
  trip,
  profile,
  use24hClock,
  flightApiConfig,
  scheduleWarnings,
  onUpdateTrip,
  onChangeProfile,
  onChangeFlightApiConfig,
  onSelectPreset,
  onResetAll,
  onViewTimeline,
}: TripPlannerProps) {
  const baseline = computeBaselineMarkers(profile);
  const rates = computeDailyShiftRates(profile);

  const [lookupStatus, setLookupStatus] = useState<Record<string, LegLookupStatus>>({});
  const [flightDrafts, setFlightDrafts] = useState<Record<string, string>>({});
  const [dateTimeDrafts, setDateTimeDrafts] = useState<Record<string, string>>({});
  const [focusedLegId, setFocusedLegId] = useState<string | null>(null);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState<number>(-1);
  const [showApiSettings, setShowApiSettings] = useState<boolean>(false);

  const lookupSeqRef = useRef<Map<string, number>>(new Map());
  const abortMapRef = useRef<Map<string, AbortController>>(new Map());
  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const aborts = abortMapRef.current;
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      for (const ctrl of aborts.values()) {
        ctrl.abort();
      }
    };
  }, []);

  const updateLeg = (
    legId: string,
    patch: Partial<FlightLeg>,
    resetProgress = false,
  ) => {
    onUpdateTrip(
      (prev) => {
        if (!prev.legs.some((l) => l.id === legId)) return prev;
        const nextLegs = prev.legs.map((leg) =>
          leg.id === legId ? { ...leg, ...patch } : leg,
        );
        return {
          ...prev,
          id: prev.id.startsWith('preset-') ? `custom-${Date.now()}` : prev.id,
          name: buildTripName(nextLegs, prev.name),
          legs: nextLegs,
        };
      },
      { resetProgress },
    );
  };

  const applyDirectoryFlight = (leg: FlightLeg, record: FlightScheduleRecord) => {
    const depDate =
      leg.departureLocal.slice(0, 10) ||
      formatDateInZone(Date.now() + 2 * 86_400_000, getAirport(record.fromIata).timeZone);
    const arrDate = addCalendarDays(depDate, record.arrivalDayOffset);

    setFlightDrafts((prev) => {
      const next = { ...prev };
      delete next[leg.id];
      return next;
    });
    setDateTimeDrafts((prev) => {
      const next = { ...prev };
      delete next[`${leg.id}:dep`];
      delete next[`${leg.id}:arr`];
      return next;
    });

    updateLeg(
      leg.id,
      {
        flightNumber: record.flightNumber,
        airline: record.airline,
        aircraft: record.aircraft,
        fromIata: record.fromIata,
        toIata: record.toIata,
        fromTimeZone: undefined,
        toTimeZone: undefined,
        fromCity: undefined,
        toCity: undefined,
        departureLocal: `${depDate}T${record.depTimeLocal}`,
        arrivalLocal: `${arrDate}T${record.arrTimeLocal}`,
      },
      false,
    );
    setFocusedLegId(null);
    setActiveSuggestionIdx(-1);
    setLookupStatus((prev) => ({
      ...prev,
      [leg.id]: {
        loading: false,
        message: `Loaded ${record.airline} ${record.flightNumber} (${record.aircraft}) · ${record.fromIata} → ${record.toIata} · ${record.durationLabel}`,
        source: 'Schedule Directory',
      },
    }));
  };

  const handleLookupFlight = async (leg: FlightLeg) => {
    const code = (flightDrafts[leg.id] ?? leg.flightNumber ?? '').trim();
    const depDate =
      leg.departureLocal.slice(0, 10) ||
      formatDateInZone(Date.now() + 2 * 86_400_000, 'America/Los_Angeles');

    // Cancel any in-flight request for this leg & bump sequence number
    abortMapRef.current.get(leg.id)?.abort();
    const controller = new AbortController();
    abortMapRef.current.set(leg.id, controller);
    const seq = (lookupSeqRef.current.get(leg.id) ?? 0) + 1;
    lookupSeqRef.current.set(leg.id, seq);

    setLookupStatus((prev) => ({
      ...prev,
      [leg.id]: { loading: true },
    }));
    setFocusedLegId(null);
    setActiveSuggestionIdx(-1);

    try {
      const { result, warning } = await lookupFlight(
        code,
        depDate,
        flightApiConfig,
        controller.signal,
      );

      // Ignore stale responses if a newer lookup was started
      if (lookupSeqRef.current.get(leg.id) !== seq) return;

      if (result) {
        setFlightDrafts((prev) => {
          const next = { ...prev };
          delete next[leg.id];
          return next;
        });
        setDateTimeDrafts((prev) => {
          const next = { ...prev };
          delete next[`${leg.id}:dep`];
          delete next[`${leg.id}:arr`];
          return next;
        });

        updateLeg(
          leg.id,
          {
            flightNumber: result.flightNumber,
            airline: result.airline,
            aircraft: result.aircraft,
            fromIata: result.fromIata,
            toIata: result.toIata,
            fromTimeZone: result.fromTimeZone,
            toTimeZone: result.toTimeZone,
            fromCity: result.fromCity,
            toCity: result.toCity,
            departureLocal: result.departureLocal,
            arrivalLocal: result.arrivalLocal,
          },
          false,
        );
        setLookupStatus((prev) => ({
          ...prev,
          [leg.id]: {
            loading: false,
            message: `Loaded ${result.airline} ${result.flightNumber}${result.aircraft ? ` (${result.aircraft})` : ''} · ${result.fromIata} → ${result.toIata}${result.durationLabel ? ` · ${result.durationLabel}` : ''}`,
            warning,
            source:
              result.source === 'directory'
                ? 'Schedule Directory'
                : result.source === 'aerodatabox'
                  ? 'AeroDataBox Live'
                  : 'AviationStack Live',
          },
        }));
      } else {
        setLookupStatus((prev) => ({
          ...prev,
          [leg.id]: {
            loading: false,
            isError: true,
            message: warning ?? 'Flight not found.',
          },
        }));
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (lookupSeqRef.current.get(leg.id) !== seq) return;
      setLookupStatus((prev) => ({
        ...prev,
        [leg.id]: {
          loading: false,
          isError: true,
          message: err instanceof Error ? err.message : 'Flight lookup failed.',
        },
      }));
    }
  };

  const addLeg = () => {
    onUpdateTrip((prev) => {
      const last = prev.legs[prev.legs.length - 1];
      const first = prev.legs[0];
      const fromIata = last ? last.toIata : 'SFO';
      const toIata = first ? first.fromIata : 'ZRH';
      const fromAirport = getAirport(fromIata, last?.toTimeZone, last?.toCity);
      const toAirport = getAirport(toIata, first?.fromTimeZone, first?.fromCity);

      // Default return/next leg 4 days after previous arrival so it never departs before landing
      const prevArrDate =
        last?.arrivalLocal.slice(0, 10) ||
        formatDateInZone(Date.now() + 2 * 86_400_000, fromAirport.timeZone);
      const nextDepDate = addCalendarDays(prevArrDate, 4);

      // Auto-populate with a real matching return flight from directory if available
      const matchingDir = FLIGHT_DIRECTORY.find(
        (f) => f.fromIata === fromIata && f.toIata === toIata,
      );

      let newLeg: FlightLeg;
      if (matchingDir) {
        const arrDate = addCalendarDays(nextDepDate, matchingDir.arrivalDayOffset);
        newLeg = {
          id: `leg-${Date.now()}`,
          fromIata: matchingDir.fromIata,
          toIata: matchingDir.toIata,
          departureLocal: `${nextDepDate}T${matchingDir.depTimeLocal}`,
          arrivalLocal: `${arrDate}T${matchingDir.arrTimeLocal}`,
          flightNumber: matchingDir.flightNumber,
          airline: matchingDir.airline,
          aircraft: matchingDir.aircraft,
        };
      } else {
        const depIso = `${nextDepDate}T11:00`;
        const depMs = safeLocalIsoToUtcMs(depIso, fromAirport.timeZone, Date.now() + 5 * 86_400_000);
        const estArrMs = depMs + hoursToMs(8);
        newLeg = {
          id: `leg-${Date.now()}`,
          fromIata,
          toIata,
          fromTimeZone: last?.toTimeZone,
          toTimeZone: first?.fromTimeZone,
          departureLocal: depIso,
          arrivalLocal: utcMsToLocalIso(estArrMs, toAirport.timeZone),
          flightNumber: '',
        };
      }

      const nextLegs = [...prev.legs, newLeg];
      return {
        ...prev,
        id: `custom-${Date.now()}`,
        name: buildTripName(nextLegs, prev.name),
        legs: nextLegs,
      };
    });
  };

  const removeLeg = (legId: string) => {
    abortMapRef.current.get(legId)?.abort();
    abortMapRef.current.delete(legId);
    lookupSeqRef.current.delete(legId);
    onUpdateTrip((prev) => {
      if (prev.legs.length <= 1) return prev;
      const nextLegs = prev.legs.filter((l) => l.id !== legId);
      return {
        ...prev,
        name: buildTripName(nextLegs, prev.name),
        legs: nextLegs,
      };
    });
  };

  const handleDateTimeChange = (
    legId: string,
    field: 'departureLocal' | 'arrivalLocal',
    rawValue: string,
  ) => {
    const key = `${legId}:${field === 'departureLocal' ? 'dep' : 'arr'}`;
    if (isValidLocalIso(rawValue)) {
      setDateTimeDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      updateLeg(legId, { [field]: rawValue.slice(0, 16) }, false);
    } else {
      // Keep invalid/cleared draft locally so native input clearing NEVER crashes the app
      setDateTimeDrafts((prev) => ({ ...prev, [key]: rawValue }));
    }
  };

  const toggleProfileBool = (
    key: 'useMelatonin' | 'useCaffeine' | 'useNaps' | 'useMealTiming' | 'useExercise',
  ) => {
    onChangeProfile({ ...profile, [key]: !profile[key] });
  };

  return (
    <div className="planner-grid">
      {/* Left: Itinerary & Presets */}
      <section className="panel" aria-label="Trip itinerary editor">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div className="section-kicker">Itinerary & Flight Lookup</div>
            <h2 className="display-heading" style={{ fontSize: '1.75rem' }}>
              Plan Your Flights
            </h2>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onViewTimeline}>
            View Protocol →
          </button>
        </div>

        <div style={{ marginTop: '14px' }}>
          <div className="section-kicker">Quick-Start Route Presets</div>
          <div className="preset-grid">
            {PRESET_TRIPS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-card ${trip.id === `preset-${preset.id}` ? 'active' : ''}`}
                onClick={() => {
                  setLookupStatus({});
                  setFlightDrafts({});
                  setDateTimeDrafts({});
                  onSelectPreset(preset.id);
                }}
              >
                <div className="preset-label">{preset.label}</div>
                <div className="preset-tag">{preset.tagline}</div>
              </button>
            ))}
          </div>
        </div>

        {scheduleWarnings.length > 0 && (
          <div className="flight-status-msg error" style={{ marginBottom: '12px' }} role="alert">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>{scheduleWarnings.join(' ')}</span>
          </div>
        )}

        {/* Flight Legs */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '10px',
          }}
        >
          <span className="section-kicker">Flight Legs ({trip.legs.length})</span>
          <button type="button" className="btn btn-sm" onClick={addLeg}>
            <Plus size={13} aria-hidden="true" />
            Add Leg / Return
          </button>
        </div>

        {trip.legs.map((leg, idx) => {
          const status = lookupStatus[leg.id];
          const queryVal = flightDrafts[leg.id] ?? leg.flightNumber ?? '';
          const suggestions = focusedLegId === leg.id ? searchLocalFlights(queryVal, 6) : [];
          const depDraft = dateTimeDrafts[`${leg.id}:dep`];
          const arrDraft = dateTimeDrafts[`${leg.id}:arr`];
          const fromUnlisted = !findAirport(leg.fromIata);
          const toUnlisted = !findAirport(leg.toIata);

          return (
            <div key={leg.id} className="leg-box">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '10px',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                    LEG {idx + 1}
                  </span>
                  {leg.airline && (
                    <span className="tag">
                      <Plane size={11} aria-hidden="true" />
                      {leg.airline}
                      {leg.aircraft ? ` · ${leg.aircraft}` : ''}
                    </span>
                  )}
                </div>
                {trip.legs.length > 1 && (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => removeLeg(leg.id)}
                    title="Remove flight leg"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>

              {/* Flight Number Lookup Row */}
              <div className="flight-lookup-wrap">
                <label className="field" style={{ flex: 1 }}>
                  <span className="field-label">
                    Flight Number (auto-fills route & schedule)
                  </span>
                  <div className="flight-lookup-row">
                    <input
                      type="text"
                      className="input mono"
                      role="combobox"
                      aria-expanded={suggestions.length > 0}
                      aria-autocomplete="list"
                      placeholder="e.g. LX 39, LX 38, B6 616, UA 1906, DL 442"
                      value={queryVal}
                      onFocus={() => {
                        setFocusedLegId(leg.id);
                        setActiveSuggestionIdx(-1);
                      }}
                      onBlur={() => {
                        blurTimerRef.current = window.setTimeout(() => {
                          setFocusedLegId((curr) => (curr === leg.id ? null : curr));
                        }, 180);
                      }}
                      onChange={(e) => {
                        setFlightDrafts((prev) => ({ ...prev, [leg.id]: e.target.value }));
                        setActiveSuggestionIdx(-1);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown' && suggestions.length > 0) {
                          e.preventDefault();
                          setActiveSuggestionIdx((i) => (i + 1) % suggestions.length);
                        } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
                          e.preventDefault();
                          setActiveSuggestionIdx(
                            (i) => (i - 1 + suggestions.length) % suggestions.length,
                          );
                        } else if (e.key === 'Escape') {
                          setFocusedLegId(null);
                          setActiveSuggestionIdx(-1);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          if (activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]) {
                            applyDirectoryFlight(leg, suggestions[activeSuggestionIdx]!);
                          } else {
                            void handleLookupFlight(leg);
                          }
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handleLookupFlight(leg)}
                      disabled={status?.loading}
                    >
                      {status?.loading ? (
                        <Loader2 size={14} className="spin" aria-hidden="true" />
                      ) : (
                        <Search size={14} aria-hidden="true" />
                      )}
                      Lookup
                    </button>
                  </div>
                </label>

                {suggestions.length > 0 && (
                  <div className="flight-suggestions" role="listbox" aria-label="Matching flights">
                    {suggestions.map((rec, sIdx) => (
                      <button
                        key={rec.flightNumber}
                        type="button"
                        role="option"
                        aria-selected={sIdx === activeSuggestionIdx}
                        className={`flight-suggestion-item ${sIdx === activeSuggestionIdx ? 'active' : ''}`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applyDirectoryFlight(leg, rec);
                        }}
                        onClick={() => applyDirectoryFlight(leg, rec)}
                      >
                        <div className="flight-sugg-main">
                          <span className="mono" style={{ fontWeight: 700 }}>
                            {rec.flightNumber}
                          </span>
                          <span style={{ color: 'var(--text-secondary)' }}>{rec.airline}</span>
                        </div>
                        <div className="flight-sugg-route mono">
                          {rec.fromIata} → {rec.toIata} · {rec.depTimeLocal}–{rec.arrTimeLocal}
                          {rec.arrivalDayOffset > 0 ? `+${rec.arrivalDayOffset}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {status?.message && (
                  <div
                    className={`flight-status-msg ${status.isError ? 'error' : 'ok'}`}
                    role="status"
                  >
                    {!status.isError && <CheckCircle2 size={14} aria-hidden="true" />}
                    <span>{status.message}</span>
                    {status.source && <span className="tag mono">{status.source}</span>}
                  </div>
                )}
                {status?.warning && !status.isError && (
                  <div className="flight-status-msg error" role="status">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>{status.warning}</span>
                  </div>
                )}
              </div>

              <div className="form-grid" style={{ marginTop: '12px' }}>
                <label className="field">
                  <span className="field-label">Origin Airport</span>
                  <select
                    className="select"
                    value={leg.fromIata}
                    onChange={(e) =>
                      updateLeg(leg.id, {
                        fromIata: e.target.value,
                        fromTimeZone: undefined,
                        fromCity: undefined,
                      })
                    }
                  >
                    {fromUnlisted && (
                      <option value={leg.fromIata}>
                        {leg.fromIata} — {leg.fromCity ?? 'Custom Airport'} (
                        {leg.fromTimeZone ?? 'UTC'})
                      </option>
                    )}
                    {AIRPORTS.map((a) => (
                      <option key={a.iata} value={a.iata}>
                        {a.iata} — {a.city}, {a.country}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Destination Airport</span>
                  <select
                    className="select"
                    value={leg.toIata}
                    onChange={(e) =>
                      updateLeg(leg.id, {
                        toIata: e.target.value,
                        toTimeZone: undefined,
                        toCity: undefined,
                      })
                    }
                  >
                    {toUnlisted && (
                      <option value={leg.toIata}>
                        {leg.toIata} — {leg.toCity ?? 'Custom Airport'} (
                        {leg.toTimeZone ?? 'UTC'})
                      </option>
                    )}
                    {AIRPORTS.map((a) => (
                      <option key={a.iata} value={a.iata}>
                        {a.iata} — {a.city}, {a.country}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Departure (Origin Local)</span>
                  <input
                    type="datetime-local"
                    className="input mono"
                    value={depDraft ?? leg.departureLocal}
                    onChange={(e) =>
                      handleDateTimeChange(leg.id, 'departureLocal', e.target.value)
                    }
                  />
                  {depDraft !== undefined && (
                    <span style={{ fontSize: '0.73rem', color: '#f59e0b' }}>
                      Enter a complete valid departure date & time.
                    </span>
                  )}
                </label>

                <label className="field">
                  <span className="field-label">Arrival (Destination Local)</span>
                  <input
                    type="datetime-local"
                    className="input mono"
                    value={arrDraft ?? leg.arrivalLocal}
                    onChange={(e) =>
                      handleDateTimeChange(leg.id, 'arrivalLocal', e.target.value)
                    }
                  />
                  {arrDraft !== undefined && (
                    <span style={{ fontSize: '0.73rem', color: '#f59e0b' }}>
                      Enter a complete valid arrival date & time.
                    </span>
                  )}
                </label>
              </div>
            </div>
          );
        })}

        {/* Strategy & Pre-Shift Controls */}
        <div className="form-grid" style={{ marginTop: '14px' }}>
          <label className="field">
            <span className="field-label">Shift Strategy</span>
            <select
              className="select"
              value={trip.strategy}
              onChange={(e) =>
                onUpdateTrip((prev) => ({
                  ...prev,
                  strategy: e.target.value as StrategyMode,
                }))
              }
            >
              <option value="auto">Auto Optimal (Recommended)</option>
              <option value="advance">Force Phase Advance (Shift Earlier)</option>
              <option value="delay">Force Phase Delay (Shift Later)</option>
              <option value="stay-home">Stay on Home Time (Short Trip Shield)</option>
            </select>
          </label>

          <label className="field">
            <span className="field-label">
              Pre-Departure Shift Days ({trip.preShiftDays}d)
            </span>
            <input
              type="range"
              min={0}
              max={3}
              step={1}
              value={trip.preShiftDays}
              onChange={(e) =>
                onUpdateTrip((prev) => ({
                  ...prev,
                  preShiftDays: Number(e.target.value),
                }))
              }
              style={{ marginTop: '8px', accentColor: 'var(--accent)' }}
            />
          </label>
        </div>

        {/* Optional Live Flight API Configuration (Session-Only Key Storage) */}
        <div className="live-api-box">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Globe size={15} color="var(--accent)" aria-hidden="true" />
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                Live Flight Data API (Optional)
              </span>
              {flightApiConfig.provider !== 'none' && flightApiConfig.apiKey.trim() && (
                <span className="tag mono">Connected · {flightApiConfig.provider}</span>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={showApiSettings}
              onClick={() => setShowApiSettings((v) => !v)}
            >
              {showApiSettings ? 'Hide' : 'Configure'}
            </button>
          </div>
          {showApiSettings && (
            <>
              <div className="form-grid" style={{ marginTop: '12px' }}>
                <label className="field">
                  <span className="field-label">Provider</span>
                  <select
                    className="select"
                    value={flightApiConfig.provider}
                    onChange={(e) => {
                      const nextProvider = e.target.value as LiveFlightApiProvider;
                      onChangeFlightApiConfig({
                        provider: nextProvider,
                        apiKey: nextProvider === 'none' ? '' : flightApiConfig.apiKey,
                      });
                    }}
                  >
                    <option value="none">Built-in Schedule Directory Only (Offline)</option>
                    <option value="aerodatabox">AeroDataBox (RapidAPI · Header Auth)</option>
                    <option value="aviationstack">AviationStack (Paid HTTPS · Query Auth)</option>
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">API Key (memory-only; never persisted)</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="password"
                      className="input mono"
                      autoComplete="new-password"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      placeholder="Paste API key for live feeds"
                      disabled={flightApiConfig.provider === 'none'}
                      value={flightApiConfig.apiKey}
                      onChange={(e) =>
                        onChangeFlightApiConfig({
                          ...flightApiConfig,
                          apiKey: e.target.value.slice(0, 256),
                        })
                      }
                    />
                    {flightApiConfig.apiKey && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          onChangeFlightApiConfig({ provider: 'none', apiKey: '' })
                        }
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </label>
              </div>
              <p style={{ fontSize: '0.73rem', color: 'var(--text-muted)', margin: '8px 0 0' }}>
                API keys are kept strictly in browser memory (never written to localStorage or
                sessionStorage) and are cleared on page reload or tab close.
                {flightApiConfig.provider === 'aviationstack' &&
                  ' Note: AviationStack transmits keys in the request URL query string; prefer AeroDataBox for header-based authentication.'}
              </p>
            </>
          )}
        </div>
      </section>

      {/* Right: Chronotype & 6-Modality Preferences */}
      <section className="panel" aria-label="Chronotype and circadian preferences">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <div>
            <div className="section-kicker">Personal Chronobiology</div>
            <h2 className="display-heading" style={{ fontSize: '1.75rem' }}>
              Your Biological Clock
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onResetAll}
            title="Reset profile and trip to defaults"
          >
            <RotateCcw size={13} aria-hidden="true" />
            Reset
          </button>
        </div>

        {/* Live Baseline Markers Readout */}
        <div className="clock-metrics-grid" style={{ margin: '14px 0' }}>
          <div className="metric-tile">
            <div className="metric-label">Baseline CBTmin</div>
            <div className="metric-value">
              {formatFractionalHour(baseline.cbtMinOriginHour, use24hClock)}
            </div>
            <div className="metric-sub">Lowest body temp</div>
          </div>
          <div className="metric-tile">
            <div className="metric-label">Baseline DLMO</div>
            <div className="metric-value">
              {formatFractionalHour(baseline.dlmoOriginHour, use24hClock)}
            </div>
            <div className="metric-sub">
              Adv {rates.advanceRate}h/d · Del {rates.delayRate}h/d
            </div>
          </div>
        </div>

        <div className="form-grid" style={{ marginBottom: '14px' }}>
          <label className="field">
            <span className="field-label">Habitual Bedtime</span>
            <input
              type="time"
              className="input mono"
              value={hourToTimeInput(profile.habitualBedHour)}
              onChange={(e) =>
                onChangeProfile({
                  ...profile,
                  habitualBedHour: timeInputToHour(e.target.value, profile.habitualBedHour),
                })
              }
            />
          </label>
          <label className="field">
            <span className="field-label">Habitual Wake Time</span>
            <input
              type="time"
              className="input mono"
              value={hourToTimeInput(profile.habitualWakeHour)}
              onChange={(e) =>
                onChangeProfile({
                  ...profile,
                  habitualWakeHour: timeInputToHour(e.target.value, profile.habitualWakeHour),
                })
              }
            />
          </label>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <div className="field-label" style={{ marginBottom: '7px' }}>
            Chronotype
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {CHRONOTYPES.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={profile.chronotype === c.id}
                className={`chip ${profile.chronotype === c.id ? 'active' : ''}`}
                onClick={() => onChangeProfile({ ...profile, chronotype: c.id })}
                title={c.desc}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="section-kicker" style={{ marginBottom: '8px' }}>
          Active Zeitgeber Modalities
        </div>

        {/* Melatonin */}
        <div className="toggle-row">
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>Melatonin Protocol</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Chronobiotic MT1/MT2 phase pulse (+0.25h/day advance)
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Melatonin Protocol"
            aria-checked={profile.useMelatonin}
            className={`toggle-switch ${profile.useMelatonin ? 'on' : ''}`}
            onClick={() => toggleProfileBool('useMelatonin')}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        {profile.useMelatonin && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              margin: '-2px 0 10px 6px',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
            }}
          >
            <span>Dose preference:</span>
            <div style={{ display: 'flex', gap: '6px' }}>
              {([0.5, 1, 3] as const).map((mg) => (
                <button
                  key={mg}
                  type="button"
                  aria-pressed={profile.melatoninDoseMg === mg}
                  className={`chip mono ${profile.melatoninDoseMg === mg ? 'active' : ''}`}
                  onClick={() => onChangeProfile({ ...profile, melatoninDoseMg: mg })}
                >
                  {mg} mg{mg === 0.5 ? ' ★' : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Caffeine */}
        <div className="toggle-row">
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>Caffeine Timing & Cutoff</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Adenosine clearance cutoff ({profile.caffeineCutoffHours}h before bed)
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Caffeine Timing and Cutoff"
            aria-checked={profile.useCaffeine}
            className={`toggle-switch ${profile.useCaffeine ? 'on' : ''}`}
            onClick={() => toggleProfileBool('useCaffeine')}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        {/* Meal Timing */}
        <div className="toggle-row">
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
              Meal Anchors & Overnight Fasting
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Synchronize peripheral gut & liver oscillators
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Meal Anchors and Overnight Fasting"
            aria-checked={profile.useMealTiming}
            className={`toggle-switch ${profile.useMealTiming ? 'on' : ''}`}
            onClick={() => toggleProfileBool('useMealTiming')}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        {/* Exercise */}
        <div className="toggle-row">
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>Exercise PRC Windows</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Morning advance / evening delay aerobic sessions
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Exercise PRC Windows"
            aria-checked={profile.useExercise}
            className={`toggle-switch ${profile.useExercise ? 'on' : ''}`}
            onClick={() => toggleProfileBool('useExercise')}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        {/* Naps */}
        <div className="toggle-row" style={{ marginBottom: 0 }}>
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>Strategic Power Naps</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              20–25m travel recovery naps outside sleep-pressure zone
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Strategic Power Naps"
            aria-checked={profile.useNaps}
            className={`toggle-switch ${profile.useNaps ? 'on' : ''}`}
            onClick={() => toggleProfileBool('useNaps')}
          >
            <span className="toggle-thumb" />
          </button>
        </div>
      </section>
    </div>
  );
}

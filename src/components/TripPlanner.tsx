import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  Minus,
  Plane,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wind,
} from 'lucide-react';
import { AIRPORTS, findAirport, getAirport, PRESET_TRIPS } from '../data/airports';
import {
  findFlightsForRoute,
  type FlightScheduleRecord,
} from '../data/flights';
import { computeBaselineMarkers, computeDailyShiftRates } from '../engine/circadian';
import {
  computeArrivalLocal,
  estimateFlight,
  getLegDurationMinutes,
} from '../engine/flightEstimate';
import {
  addCalendarDays,
  diffCalendarDays,
  formatDateInZone,
  formatDuration,
  formatFractionalHour,
  isValidLocalIso,
  safeLocalIsoToUtcMs,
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
  scheduleWarnings: string[];
  onUpdateTrip: (
    updater: (prev: TripConfig) => TripConfig,
    options?: { resetProgress?: boolean },
  ) => void;
  onChangeProfile: (next: UserProfile) => void;
  onSelectPreset: (presetId: string) => void;
  onResetAll: () => void;
  onViewTimeline: () => void;
}

const CHRONOTYPES: { id: Chronotype; label: string; desc: string }[] = [
  { id: 'early', label: 'Early Lark', desc: 'Alert at dawn' },
  { id: 'moderate-early', label: 'Mild Early', desc: 'Morning lean' },
  { id: 'intermediate', label: 'Balanced', desc: 'Typical clock' },
  { id: 'moderate-late', label: 'Mild Owl', desc: 'Evening lean' },
  { id: 'late', label: 'Night Owl', desc: 'Late peak' },
];

const DEPARTURE_WINDOWS: { label: string; time: string }[] = [
  { label: 'Morning', time: '08:30' },
  { label: 'Afternoon', time: '13:30' },
  { label: 'Red-Eye', time: '19:30' },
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
    let primaryIdx = 0;
    let longestStay = -Infinity;
    const now = Date.now();
    for (let i = 0; i < legs.length - 1; i++) {
      const a = legs[i]!;
      const b = legs[i + 1]!;
      const arrA = safeLocalIsoToUtcMs(
        a.arrivalLocal,
        getAirport(a.toIata, a.toTimeZone).timeZone,
        now,
      );
      const depB = safeLocalIsoToUtcMs(
        b.departureLocal,
        getAirport(b.fromIata, b.fromTimeZone).timeZone,
        now,
      );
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
  scheduleWarnings,
  onUpdateTrip,
  onChangeProfile,
  onSelectPreset,
  onResetAll,
  onViewTimeline,
}: TripPlannerProps) {
  const baseline = computeBaselineMarkers(profile);
  const rates = computeDailyShiftRates(profile);

  const [dateTimeDrafts, setDateTimeDrafts] = useState<Record<string, string>>({});

  const clearLegDrafts = (legId: string) => {
    setDateTimeDrafts((prev) => {
      if (!Object.hasOwn(prev, `${legId}:dep`) && !Object.hasOwn(prev, `${legId}:arr`)) {
        return prev;
      }
      const next = { ...prev };
      delete next[`${legId}:dep`];
      delete next[`${legId}:arr`];
      return next;
    });
  };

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

  const handleAirportChange = (
    leg: FlightLeg,
    field: 'fromIata' | 'toIata',
    nextIata: string,
  ) => {
    const nextFromIata = field === 'fromIata' ? nextIata : leg.fromIata;
    const nextToIata = field === 'toIata' ? nextIata : leg.toIata;
    const fromAirport = getAirport(nextFromIata);
    const toAirport = getAirport(nextToIata);
    const estimate = estimateFlight(fromAirport, toAirport);
    const nextArrival = computeArrivalLocal(
      fromAirport,
      toAirport,
      leg.departureLocal,
      estimate.durationMinutes,
    );

    clearLegDrafts(leg.id);
    updateLeg(leg.id, {
      fromIata: nextFromIata,
      toIata: nextToIata,
      fromTimeZone: undefined,
      toTimeZone: undefined,
      fromCity: undefined,
      toCity: undefined,
      arrivalLocal: nextArrival,
      flightNumber: undefined,
      airline: undefined,
      aircraft: undefined,
    });
  };

  const handleSwapAirports = (leg: FlightLeg) => {
    const fromAirport = getAirport(leg.toIata);
    const toAirport = getAirport(leg.fromIata);
    const estimate = estimateFlight(fromAirport, toAirport);
    const nextArrival = computeArrivalLocal(
      fromAirport,
      toAirport,
      leg.departureLocal,
      estimate.durationMinutes,
    );

    clearLegDrafts(leg.id);
    updateLeg(leg.id, {
      fromIata: leg.toIata,
      toIata: leg.fromIata,
      fromTimeZone: undefined,
      toTimeZone: undefined,
      fromCity: undefined,
      toCity: undefined,
      arrivalLocal: nextArrival,
      flightNumber: undefined,
      airline: undefined,
      aircraft: undefined,
    });
  };

  const handleApplyAutoEta = (leg: FlightLeg) => {
    const fromAirport = getAirport(leg.fromIata, leg.fromTimeZone, leg.fromCity);
    const toAirport = getAirport(leg.toIata, leg.toTimeZone, leg.toCity);
    const estimate = estimateFlight(fromAirport, toAirport);
    const nextArrival = computeArrivalLocal(
      fromAirport,
      toAirport,
      leg.departureLocal,
      estimate.durationMinutes,
    );

    clearLegDrafts(leg.id);
    updateLeg(leg.id, {
      arrivalLocal: nextArrival,
      flightNumber: undefined,
      airline: undefined,
      aircraft: undefined,
    });
  };

  const handleNudgeDuration = (leg: FlightLeg, deltaMinutes: number) => {
    const fromAirport = getAirport(leg.fromIata, leg.fromTimeZone, leg.fromCity);
    const toAirport = getAirport(leg.toIata, leg.toTimeZone, leg.toCity);
    const currentMin =
      getLegDurationMinutes(leg.fromIata, leg.toIata, leg.departureLocal, leg.arrivalLocal) ??
      estimateFlight(fromAirport, toAirport).durationMinutes;
    const nextMin = Math.max(45, Math.min(24 * 60, currentMin + deltaMinutes));
    const nextArrival = computeArrivalLocal(fromAirport, toAirport, leg.departureLocal, nextMin);

    clearLegDrafts(leg.id);
    updateLeg(leg.id, { arrivalLocal: nextArrival });
  };

  const handleDepartureWindowPreset = (leg: FlightLeg, timeHHmm: string) => {
    const fromAirport = getAirport(leg.fromIata, leg.fromTimeZone, leg.fromCity);
    const toAirport = getAirport(leg.toIata, leg.toTimeZone, leg.toCity);
    const depDate =
      leg.departureLocal.slice(0, 10) ||
      formatDateInZone(Date.now() + 2 * 86_400_000, fromAirport.timeZone);
    const nextDep = `${depDate}T${timeHHmm}`;
    const durationMin =
      getLegDurationMinutes(leg.fromIata, leg.toIata, leg.departureLocal, leg.arrivalLocal) ??
      estimateFlight(fromAirport, toAirport).durationMinutes;
    const nextArrival = computeArrivalLocal(fromAirport, toAirport, nextDep, durationMin);

    clearLegDrafts(leg.id);
    updateLeg(leg.id, {
      departureLocal: nextDep,
      arrivalLocal: nextArrival,
    });
  };

  const handleApplyNonstop = (leg: FlightLeg, record: FlightScheduleRecord) => {
    const fromAirport = getAirport(record.fromIata);
    const depDate =
      leg.departureLocal.slice(0, 10) ||
      formatDateInZone(Date.now() + 2 * 86_400_000, fromAirport.timeZone);
    const arrDate = addCalendarDays(depDate, record.arrivalDayOffset);

    clearLegDrafts(leg.id);
    updateLeg(leg.id, {
      fromIata: record.fromIata,
      toIata: record.toIata,
      flightNumber: record.flightNumber,
      airline: record.airline,
      aircraft: record.aircraft,
      departureLocal: `${depDate}T${record.depTimeLocal}`,
      arrivalLocal: `${arrDate}T${record.arrTimeLocal}`,
    });
  };

  const handleDateTimeChange = (
    leg: FlightLeg,
    field: 'departureLocal' | 'arrivalLocal',
    rawValue: string,
  ) => {
    const key = `${leg.id}:${field === 'departureLocal' ? 'dep' : 'arr'}`;
    if (!isValidLocalIso(rawValue)) {
      setDateTimeDrafts((prev) => ({ ...prev, [key]: rawValue }));
      return;
    }

    const cleanIso = rawValue.slice(0, 16);
    setDateTimeDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      if (field === 'departureLocal') {
        delete next[`${leg.id}:arr`];
      }
      return next;
    });

    if (field === 'departureLocal') {
      // Shift arrival automatically using current duration (or great-circle ETA)
      const fromAirport = getAirport(leg.fromIata, leg.fromTimeZone, leg.fromCity);
      const toAirport = getAirport(leg.toIata, leg.toTimeZone, leg.toCity);
      const durationMin =
        getLegDurationMinutes(leg.fromIata, leg.toIata, leg.departureLocal, leg.arrivalLocal) ??
        estimateFlight(fromAirport, toAirport).durationMinutes;
      const nextArrival = computeArrivalLocal(fromAirport, toAirport, cleanIso, durationMin);
      updateLeg(leg.id, { departureLocal: cleanIso, arrivalLocal: nextArrival });
    } else {
      updateLeg(leg.id, { arrivalLocal: cleanIso });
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

      const prevArrDate =
        last?.arrivalLocal.slice(0, 10) ||
        formatDateInZone(Date.now() + 2 * 86_400_000, fromAirport.timeZone);
      const nextDepDate = addCalendarDays(prevArrDate, 4);

      const matchingNonstop = findFlightsForRoute(fromIata, toIata)[0];
      let newLeg: FlightLeg;

      if (matchingNonstop) {
        const arrDate = addCalendarDays(nextDepDate, matchingNonstop.arrivalDayOffset);
        newLeg = {
          id: `leg-${Date.now()}`,
          fromIata: matchingNonstop.fromIata,
          toIata: matchingNonstop.toIata,
          departureLocal: `${nextDepDate}T${matchingNonstop.depTimeLocal}`,
          arrivalLocal: `${arrDate}T${matchingNonstop.arrTimeLocal}`,
          flightNumber: matchingNonstop.flightNumber,
          airline: matchingNonstop.airline,
          aircraft: matchingNonstop.aircraft,
        };
      } else {
        const depIso = `${nextDepDate}T11:00`;
        const estimate = estimateFlight(fromAirport, toAirport);
        newLeg = {
          id: `leg-${Date.now()}`,
          fromIata,
          toIata,
          fromTimeZone: last?.toTimeZone,
          toTimeZone: first?.fromTimeZone,
          departureLocal: depIso,
          arrivalLocal: computeArrivalLocal(
            fromAirport,
            toAirport,
            depIso,
            estimate.durationMinutes,
          ),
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
    clearLegDrafts(legId);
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

  const toggleProfileBool = (
    key: 'useMelatonin' | 'useCaffeine' | 'useNaps' | 'useMealTiming' | 'useExercise',
  ) => {
    onChangeProfile({ ...profile, [key]: !profile[key] });
  };

  return (
    <div className="planner-grid">
      {/* Left: Travel Configurator & Presets */}
      <section className="panel" aria-label="Travel configurator">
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
            <div className="section-kicker">Travel Configurator · Auto Distance ETA</div>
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
          const fromAirport = getAirport(leg.fromIata, leg.fromTimeZone, leg.fromCity);
          const toAirport = getAirport(leg.toIata, leg.toTimeZone, leg.toCity);
          const estimate = estimateFlight(fromAirport, toAirport);
          const currentDurationMin = getLegDurationMinutes(
            leg.fromIata,
            leg.toIata,
            leg.departureLocal,
            leg.arrivalLocal,
          );
          const isAutoEtaMatch =
            currentDurationMin !== null &&
            Math.abs(currentDurationMin - estimate.durationMinutes) <= 5;
          const dayDelta =
            isValidLocalIso(leg.departureLocal) && isValidLocalIso(leg.arrivalLocal)
              ? diffCalendarDays(leg.departureLocal.slice(0, 10), leg.arrivalLocal.slice(0, 10))
              : 0;
          const matchingNonstops = findFlightsForRoute(leg.fromIata, leg.toIata);

          const depDraft = Object.hasOwn(dateTimeDrafts, `${leg.id}:dep`)
            ? dateTimeDrafts[`${leg.id}:dep`]
            : undefined;
          const arrDraft = Object.hasOwn(dateTimeDrafts, `${leg.id}:arr`)
            ? dateTimeDrafts[`${leg.id}:arr`]
            : undefined;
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
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                    LEG {idx + 1}
                  </span>
                  {leg.flightNumber && (
                    <span className="tag mono">
                      <Plane size={11} aria-hidden="true" />
                      {leg.flightNumber}
                      {leg.airline ? ` · ${leg.airline}` : ''}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleSwapAirports(leg)}
                    title="Swap origin and destination"
                    aria-label={`Swap origin and destination on leg ${idx + 1}`}
                  >
                    <ArrowLeftRight size={13} aria-hidden="true" />
                    Swap
                  </button>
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
              </div>

              {/* Origin & Destination Pickers */}
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">Origin Airport</span>
                  <select
                    className="select"
                    value={leg.fromIata}
                    onChange={(e) => handleAirportChange(leg, 'fromIata', e.target.value)}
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
                    onChange={(e) => handleAirportChange(leg, 'toIata', e.target.value)}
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
              </div>

              {/* Great-Circle Distance & Wind-Adjusted ETA Bar */}
              <div className="eta-bar">
                <div className="eta-meta">
                  <span className="mono" style={{ fontWeight: 600 }}>
                    <Clock
                      size={13}
                      aria-hidden="true"
                      style={{ verticalAlign: '-2px', marginRight: '5px' }}
                    />
                    {currentDurationMin !== null
                      ? formatDuration(currentDurationMin * 60_000)
                      : estimate.durationLabel}
                  </span>
                  <span className="eta-dot" aria-hidden="true">
                    ·
                  </span>
                  <span className="mono" style={{ color: 'var(--text-secondary)' }}>
                    {estimate.distanceKm.toLocaleString()} km ({estimate.distanceMi.toLocaleString()} mi)
                  </span>
                  <span className="eta-dot" aria-hidden="true">
                    ·
                  </span>
                  <span style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Wind size={12} aria-hidden="true" />
                    {estimate.windLabel}
                  </span>
                </div>

                <div className="eta-controls">
                  <button
                    type="button"
                    className="icon-btn mono"
                    onClick={() => handleNudgeDuration(leg, -15)}
                    title="Shorten flight duration by 15 minutes"
                    aria-label="Shorten flight by 15 minutes"
                  >
                    <Minus size={12} aria-hidden="true" />
                    15m
                  </button>
                  <button
                    type="button"
                    className="icon-btn mono"
                    onClick={() => handleNudgeDuration(leg, 15)}
                    title="Extend flight duration by 15 minutes"
                    aria-label="Extend flight by 15 minutes"
                  >
                    <Plus size={12} aria-hidden="true" />
                    15m
                  </button>
                  {!isAutoEtaMatch && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleApplyAutoEta(leg)}
                      title={`Reset arrival to great-circle estimate (${estimate.durationLabel})`}
                    >
                      <Sparkles size={12} aria-hidden="true" />
                      Auto ETA ({estimate.durationLabel})
                    </button>
                  )}
                </div>
              </div>

              {/* Departure & Auto-Calculated Arrival Pickers */}
              <div className="form-grid" style={{ marginTop: '10px' }}>
                <div className="field">
                  <label className="field-label" htmlFor={`dep-${leg.id}`}>
                    Departure ({fromAirport.iata} Local)
                  </label>
                  <input
                    id={`dep-${leg.id}`}
                    type="datetime-local"
                    className="input mono"
                    value={depDraft ?? leg.departureLocal}
                    onChange={(e) => handleDateTimeChange(leg, 'departureLocal', e.target.value)}
                  />
                  <div className="dep-window-row" role="group" aria-label="Quick departure time">
                    {DEPARTURE_WINDOWS.map((win) => (
                      <button
                        key={win.label}
                        type="button"
                        className="chip"
                        style={{ padding: '3px 8px', fontSize: '0.71rem' }}
                        onClick={() => handleDepartureWindowPreset(leg, win.time)}
                      >
                        {win.label}
                      </button>
                    ))}
                  </div>
                  {depDraft !== undefined && (
                    <span style={{ fontSize: '0.73rem', color: '#f59e0b' }}>
                      Enter a complete valid departure date & time.
                    </span>
                  )}
                </div>

                <div className="field">
                  <label
                    className="field-label"
                    htmlFor={`arr-${leg.id}`}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <span>Arrival ({toAirport.iata} Local · Auto ETA)</span>
                    {dayDelta !== 0 && (
                      <span className="tag mono" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                        {dayDelta > 0 ? `+${dayDelta}d` : `${dayDelta}d`}
                      </span>
                    )}
                  </label>
                  <input
                    id={`arr-${leg.id}`}
                    type="datetime-local"
                    className="input mono"
                    value={arrDraft ?? leg.arrivalLocal}
                    onChange={(e) => handleDateTimeChange(leg, 'arrivalLocal', e.target.value)}
                  />
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Updates automatically from route distance & winds; edit to override.
                  </span>
                  {arrDraft !== undefined && (
                    <span style={{ fontSize: '0.73rem', color: '#f59e0b' }}>
                      Enter a complete valid arrival date & time.
                    </span>
                  )}
                </div>
              </div>

              {/* Offline Common Nonstops Quick-Pick for Matching Route */}
              {matchingNonstops.length > 0 && (
                <div className="nonstop-picks">
                  <span className="field-label" style={{ fontSize: '0.72rem' }}>
                    Common nonstops ({leg.fromIata} → {leg.toIata}):
                  </span>
                  <div className="nonstop-chips">
                    {matchingNonstops.map((rec) => {
                      const isActive = leg.flightNumber === rec.flightNumber;
                      return (
                        <button
                          key={rec.flightNumber}
                          type="button"
                          className={`chip mono ${isActive ? 'active' : ''}`}
                          aria-pressed={isActive}
                          onClick={() => handleApplyNonstop(leg, rec)}
                          title={`${rec.airline} ${rec.flightNumber} (${rec.aircraft}) · ${rec.durationLabel}`}
                        >
                          {rec.flightNumber} · {rec.depTimeLocal}→{rec.arrTimeLocal}
                          {rec.arrivalDayOffset > 0 ? `+${rec.arrivalDayOffset}` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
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

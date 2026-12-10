import { DEFAULT_PROFILE, getAirport, PRESET_TRIPS } from '../data/airports';
import { isValidLocalIso, isValidTimeZone, safeLocalIsoToUtcMs } from '../engine/timezone';
import type {
  Chronotype,
  DeviationLog,
  DeviationType,
  FlightLeg,
  StrategyMode,
  TimeDisplayMode,
  TripConfig,
  UserProfile,
} from '../engine/types';

const STORAGE_KEY = 'jetlag-terminator.state.v1';

const VALID_CHRONOTYPES = new Set<Chronotype>([
  'early',
  'moderate-early',
  'intermediate',
  'moderate-late',
  'late',
]);
const VALID_STRATEGIES = new Set<StrategyMode>(['auto', 'advance', 'delay', 'stay-home']);
const VALID_TIME_MODES = new Set<TimeDisplayMode>(['adaptive', 'origin', 'destination', 'dual']);
const VALID_DEVIATION_TYPES = new Set<DeviationType>([
  'missed-light',
  'unexpected-light',
  'slept-later',
  'slept-earlier',
  'skipped-melatonin',
]);
const VALID_DOSES = new Set<0.5 | 1 | 3>([0.5, 1, 3]);
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const MAX_LEGS = 12;
const MAX_DEVIATIONS = 50;
const MAX_COMPLETED_CUES = 500;

export interface PersistedAppState {
  profile: UserProfile;
  trip: TripConfig;
  deviations: DeviationLog[];
  completedCueIds: string[];
  timeDisplayMode: TimeDisplayMode;
  use24hClock: boolean;
}

export function getDefaultAppState(nowMs = Date.now()): PersistedAppState {
  return {
    profile: { ...DEFAULT_PROFILE },
    trip: PRESET_TRIPS[0]!.build(nowMs),
    deviations: [],
    completedCueIds: [],
    timeDisplayMode: 'adaptive',
    use24hClock: false,
  };
}

function isFiniteInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

function sanitizeSafeId(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!SAFE_ID_RE.test(trimmed) || FORBIDDEN_IDS.has(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function sanitizeProfile(raw: unknown, fallback: UserProfile): UserProfile {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  const chronotype =
    typeof r['chronotype'] === 'string' && VALID_CHRONOTYPES.has(r['chronotype'] as Chronotype)
      ? (r['chronotype'] as Chronotype)
      : fallback.chronotype;

  const dose = VALID_DOSES.has(r['melatoninDoseMg'] as 0.5 | 1 | 3)
    ? (r['melatoninDoseMg'] as 0.5 | 1 | 3)
    : fallback.melatoninDoseMg;

  return {
    habitualBedHour: isFiniteInRange(r['habitualBedHour'], 0, 23.99)
      ? r['habitualBedHour']
      : fallback.habitualBedHour,
    habitualWakeHour: isFiniteInRange(r['habitualWakeHour'], 0, 23.99)
      ? r['habitualWakeHour']
      : fallback.habitualWakeHour,
    chronotype,
    useMelatonin:
      typeof r['useMelatonin'] === 'boolean' ? r['useMelatonin'] : fallback.useMelatonin,
    melatoninDoseMg: dose,
    useCaffeine:
      typeof r['useCaffeine'] === 'boolean' ? r['useCaffeine'] : fallback.useCaffeine,
    caffeineCutoffHours: isFiniteInRange(r['caffeineCutoffHours'], 4, 14)
      ? r['caffeineCutoffHours']
      : fallback.caffeineCutoffHours,
    useNaps: typeof r['useNaps'] === 'boolean' ? r['useNaps'] : fallback.useNaps,
    useMealTiming:
      typeof r['useMealTiming'] === 'boolean' ? r['useMealTiming'] : fallback.useMealTiming,
    useExercise:
      typeof r['useExercise'] === 'boolean' ? r['useExercise'] : fallback.useExercise,
  };
}

function sanitizeLeg(raw: unknown, idx: number): FlightLeg | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const fromIata =
    typeof r['fromIata'] === 'string' && /^[A-Za-z]{3}$/.test(r['fromIata'].trim())
      ? r['fromIata'].trim().toUpperCase()
      : null;
  const toIata =
    typeof r['toIata'] === 'string' && /^[A-Za-z]{3}$/.test(r['toIata'].trim())
      ? r['toIata'].trim().toUpperCase()
      : null;
  const departureLocal =
    typeof r['departureLocal'] === 'string' && isValidLocalIso(r['departureLocal'])
      ? r['departureLocal'].trim().slice(0, 16)
      : null;
  const arrivalLocal =
    typeof r['arrivalLocal'] === 'string' && isValidLocalIso(r['arrivalLocal'])
      ? r['arrivalLocal'].trim().slice(0, 16)
      : null;

  if (!fromIata || !toIata || !departureLocal || !arrivalLocal) return null;

  return {
    id: sanitizeSafeId(r['id'], `leg-${idx + 1}`),
    fromIata,
    toIata,
    fromTimeZone:
      typeof r['fromTimeZone'] === 'string' && isValidTimeZone(r['fromTimeZone'])
        ? r['fromTimeZone']
        : undefined,
    toTimeZone:
      typeof r['toTimeZone'] === 'string' && isValidTimeZone(r['toTimeZone'])
        ? r['toTimeZone']
        : undefined,
    fromCity: typeof r['fromCity'] === 'string' ? r['fromCity'].slice(0, 60) : undefined,
    toCity: typeof r['toCity'] === 'string' ? r['toCity'].slice(0, 60) : undefined,
    departureLocal,
    arrivalLocal,
    flightNumber:
      typeof r['flightNumber'] === 'string' ? r['flightNumber'].slice(0, 20) : undefined,
    airline: typeof r['airline'] === 'string' ? r['airline'].slice(0, 60) : undefined,
    aircraft: typeof r['aircraft'] === 'string' ? r['aircraft'].slice(0, 60) : undefined,
    label: typeof r['label'] === 'string' ? r['label'].slice(0, 80) : undefined,
  };
}

export function sanitizeTrip(raw: unknown, fallback: TripConfig, nowMs = Date.now()): TripConfig {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r['legs'])) return fallback;

  const cleanLegs = r['legs']
    .slice(0, MAX_LEGS)
    .map((l, idx) => sanitizeLeg(l, idx))
    .filter((l): l is FlightLeg => l !== null);

  if (cleanLegs.length === 0) return fallback;

  const id = sanitizeSafeId(r['id'], fallback.id);

  // If this is an unmodified preset trip whose final arrival is in the past, refresh it to upcoming dates
  if (id.startsWith('preset-')) {
    const lastLeg = cleanLegs[cleanLegs.length - 1]!;
    const destAirport = getAirport(lastLeg.toIata, lastLeg.toTimeZone);
    const lastArrMs = safeLocalIsoToUtcMs(lastLeg.arrivalLocal, destAirport.timeZone, nowMs);
    if (lastArrMs < nowMs - 12 * 3_600_000) {
      const presetSlug = id.replace(/^preset-/, '');
      const template = PRESET_TRIPS.find((p) => p.id === presetSlug);
      if (template) {
        return template.build(nowMs);
      }
    }
  }

  return {
    id,
    name: typeof r['name'] === 'string' && r['name'].trim() ? r['name'].slice(0, 80) : fallback.name,
    legs: cleanLegs,
    preShiftDays: isFiniteInRange(r['preShiftDays'], 0, 3)
      ? Math.round(r['preShiftDays'])
      : fallback.preShiftDays,
    strategy:
      typeof r['strategy'] === 'string' && VALID_STRATEGIES.has(r['strategy'] as StrategyMode)
        ? (r['strategy'] as StrategyMode)
        : fallback.strategy,
    createdAtIso:
      typeof r['createdAtIso'] === 'string'
        ? r['createdAtIso'].slice(0, 40)
        : fallback.createdAtIso,
  };
}

function sanitizeDeviations(raw: unknown): DeviationLog[] {
  if (!Array.isArray(raw)) return [];
  const out: DeviationLog[] = [];
  const limit = Math.min(raw.length, MAX_DEVIATIONS);
  for (let i = 0; i < limit; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (
      !isFiniteInRange(r['dayIndex'], 0, 60) ||
      typeof r['type'] !== 'string' ||
      !VALID_DEVIATION_TYPES.has(r['type'] as DeviationType) ||
      !isFiniteInRange(r['hours'], 0.25, 6)
    ) {
      continue;
    }
    out.push({
      id: sanitizeSafeId(r['id'], `dev-${i}`),
      dayIndex: Math.floor(r['dayIndex']),
      type: r['type'] as DeviationType,
      hours: r['hours'],
      note: typeof r['note'] === 'string' ? r['note'].slice(0, 200) : undefined,
      timestampIso:
        typeof r['timestampIso'] === 'string'
          ? r['timestampIso'].slice(0, 40)
          : new Date().toISOString(),
    });
  }
  return out;
}

/**
 * Pure sanitizer (exported for testing corrupt storage & prototype-pollution resilience).
 */
export function sanitizeAppState(raw: unknown, nowMs = Date.now()): PersistedAppState {
  const fallback = getDefaultAppState(nowMs);
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }
  const r = raw as Record<string, unknown>;
  return {
    profile: sanitizeProfile(r['profile'], fallback.profile),
    trip: sanitizeTrip(r['trip'], fallback.trip, nowMs),
    deviations: sanitizeDeviations(r['deviations']),
    completedCueIds: Array.isArray(r['completedCueIds'])
      ? r['completedCueIds']
          .slice(0, MAX_COMPLETED_CUES)
          .filter(
            (id): id is string =>
              typeof id === 'string' && SAFE_ID_RE.test(id) && !FORBIDDEN_IDS.has(id),
          )
      : [],
    timeDisplayMode:
      typeof r['timeDisplayMode'] === 'string' &&
      VALID_TIME_MODES.has(r['timeDisplayMode'] as TimeDisplayMode)
        ? (r['timeDisplayMode'] as TimeDisplayMode)
        : fallback.timeDisplayMode,
    use24hClock: typeof r['use24hClock'] === 'boolean' ? r['use24hClock'] : false,
  };
}

export function loadAppState(): PersistedAppState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultAppState();
  }
  try {
    const rawLocal = window.localStorage.getItem(STORAGE_KEY);
    const parsedLocal: unknown = rawLocal ? JSON.parse(rawLocal) : null;
    return sanitizeAppState(parsedLocal);
  } catch {
    return getDefaultAppState();
  }
}

export function saveAppState(state: PersistedAppState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const localPayload: PersistedAppState = {
      profile: state.profile,
      trip: state.trip,
      deviations: state.deviations,
      completedCueIds: state.completedCueIds,
      timeDisplayMode: state.timeDisplayMode,
      use24hClock: state.use24hClock,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(localPayload));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export function clearAllSavedState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

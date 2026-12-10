import { findAirport } from '../data/airports';
import {
  findLocalFlight,
  formatFlightCode,
  normalizeFlightKey,
} from '../data/flights';
import { addCalendarDays, isValidLocalIso, isValidTimeZone } from './timezone';

export type LiveFlightApiProvider = 'none' | 'aerodatabox' | 'aviationstack';

export interface FlightApiConfig {
  provider: LiveFlightApiProvider;
  apiKey: string;
}

export interface FlightLookupResult {
  flightNumber: string;
  airline: string;
  aircraft?: string;
  fromIata: string;
  toIata: string;
  fromTimeZone?: string;
  toTimeZone?: string;
  fromCity?: string;
  toCity?: string;
  /** ISO local wall-clock string "YYYY-MM-DDTHH:mm" */
  departureLocal: string;
  /** ISO local wall-clock string "YYYY-MM-DDTHH:mm" */
  arrivalLocal: string;
  durationLabel?: string;
  source: 'directory' | 'aerodatabox' | 'aviationstack';
}

const VALID_COMPACT_FLIGHT_RE = /^[A-Z0-9]{2,8}$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_IATA_RE = /^[A-Z]{3}$/;

function sanitizeRemoteText(raw: unknown, maxLen = 60): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F\u0085\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

function scrubSecretFromText(text: string, apiKey: string): string {
  const key = apiKey.trim();
  let safe = text.replace(/[\u0000-\u001F\u007F]/g, ' ');
  if (key.length > 0) {
    safe = safe.split(key).join('[REDACTED]');
    const encoded = encodeURIComponent(key);
    if (encoded !== key) {
      safe = safe.split(encoded).join('[REDACTED]');
    }
  }
  return safe.trim().slice(0, 140);
}

function extractLocalDateTime(raw: string | undefined): string | null {
  if (!raw) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(raw.trim());
  if (!match) return null;
  const iso = `${match[1]}T${match[2]}`;
  return isValidLocalIso(iso) ? iso : null;
}

/**
 * Convert an ISO offset like "+02:00" or "-08:00" into an Etc/GMT IANA zone if whole hours.
 * Note: POSIX Etc/GMT signs are inverted (UTC+2 === Etc/GMT-2).
 */
function offsetToFallbackZone(rawIso: string | undefined): string | undefined {
  if (!rawIso) return undefined;
  if (rawIso.trim().endsWith('Z')) return 'UTC';
  const match = /([+-])(\d{2}):(\d{2})$/.exec(rawIso.trim());
  if (!match) return undefined;
  const sign = match[1] === '+' ? 1 : -1;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  if (minutes !== 0 || hours > 14) return undefined;
  if (hours === 0) return 'UTC';
  const posixSign = sign > 0 ? '-' : '+';
  const tz = `Etc/GMT${posixSign}${hours}`;
  return isValidTimeZone(tz) ? tz : undefined;
}

async function queryAeroDataBox(
  compact: string,
  dateStr: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<FlightLookupResult | null> {
  const url = `https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(compact)}/${encodeURIComponent(dateStr)}`;
  const res = await fetch(url, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: {
      'X-RapidAPI-Key': apiKey.trim(),
      'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com',
    },
  });
  if (res.status === 204 || res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`AeroDataBox returned HTTP ${res.status}`);
  }
  const text = await res.text();
  if (!text.trim()) return null;

  const data = JSON.parse(text) as Array<{
    number?: string;
    airline?: { name?: string };
    aircraft?: { model?: string };
    departure?: {
      airport?: { iata?: string; municipalityName?: string; name?: string; timeZone?: string };
      scheduledTime?: { local?: string };
      revisedTime?: { local?: string };
    };
    arrival?: {
      airport?: { iata?: string; municipalityName?: string; name?: string; timeZone?: string };
      scheduledTime?: { local?: string };
      revisedTime?: { local?: string };
    };
  }>;

  const flight = Array.isArray(data) ? data[0] : undefined;
  if (!flight) return null;

  const fromIata = flight.departure?.airport?.iata?.trim().toUpperCase();
  const toIata = flight.arrival?.airport?.iata?.trim().toUpperCase();
  const depRaw = flight.departure?.revisedTime?.local ?? flight.departure?.scheduledTime?.local;
  const arrRaw = flight.arrival?.revisedTime?.local ?? flight.arrival?.scheduledTime?.local;
  const depLocal = extractLocalDateTime(depRaw);
  const arrLocal = extractLocalDateTime(arrRaw);

  if (
    !fromIata ||
    !toIata ||
    !VALID_IATA_RE.test(fromIata) ||
    !VALID_IATA_RE.test(toIata) ||
    !depLocal ||
    !arrLocal
  ) {
    return null;
  }

  const fromTz =
    (flight.departure?.airport?.timeZone && isValidTimeZone(flight.departure.airport.timeZone)
      ? flight.departure.airport.timeZone
      : undefined) ??
    findAirport(fromIata)?.timeZone ??
    offsetToFallbackZone(depRaw);

  const toTz =
    (flight.arrival?.airport?.timeZone && isValidTimeZone(flight.arrival.airport.timeZone)
      ? flight.arrival.airport.timeZone
      : undefined) ??
    findAirport(toIata)?.timeZone ??
    offsetToFallbackZone(arrRaw);

  return {
    flightNumber: formatFlightCode(sanitizeRemoteText(flight.number, 20) ?? compact),
    airline: sanitizeRemoteText(flight.airline?.name, 60) ?? 'Airline',
    aircraft: sanitizeRemoteText(flight.aircraft?.model, 60),
    fromIata,
    toIata,
    fromTimeZone: fromTz,
    toTimeZone: toTz,
    fromCity: sanitizeRemoteText(
      flight.departure?.airport?.municipalityName ?? flight.departure?.airport?.name,
      60,
    ),
    toCity: sanitizeRemoteText(
      flight.arrival?.airport?.municipalityName ?? flight.arrival?.airport?.name,
      60,
    ),
    departureLocal: depLocal,
    arrivalLocal: arrLocal,
    source: 'aerodatabox',
  };
}

async function queryAviationStack(
  compact: string,
  dateStr: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<FlightLookupResult | null> {
  const url = `https://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(apiKey.trim())}&flight_iata=${encodeURIComponent(compact)}&flight_date=${encodeURIComponent(dateStr)}`;
  const res = await fetch(url, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  const text = await res.text();
  let json: {
    error?: { code?: string | number; message?: string };
    data?: Array<{
      airline?: { name?: string };
      flight?: { iata?: string };
      departure?: {
        iata?: string;
        airport?: string;
        timezone?: string;
        scheduled?: string;
        estimated?: string;
      };
      arrival?: {
        iata?: string;
        airport?: string;
        timezone?: string;
        scheduled?: string;
        estimated?: string;
      };
    }>;
  } = {};

  try {
    json = text ? (JSON.parse(text) as typeof json) : {};
  } catch {
    if (!res.ok) throw new Error(`AviationStack returned HTTP ${res.status}`);
  }

  if (json.error?.message) {
    throw new Error(`AviationStack: ${scrubSecretFromText(String(json.error.message), apiKey)}`);
  }
  if (!res.ok) {
    throw new Error(`AviationStack returned HTTP ${res.status}`);
  }

  const flight = json.data?.[0];
  if (!flight) return null;

  const fromIata = flight.departure?.iata?.trim().toUpperCase();
  const toIata = flight.arrival?.iata?.trim().toUpperCase();
  const depRaw = flight.departure?.estimated ?? flight.departure?.scheduled;
  const arrRaw = flight.arrival?.estimated ?? flight.arrival?.scheduled;
  const depLocal = extractLocalDateTime(depRaw);
  const arrLocal = extractLocalDateTime(arrRaw);

  if (
    !fromIata ||
    !toIata ||
    !VALID_IATA_RE.test(fromIata) ||
    !VALID_IATA_RE.test(toIata) ||
    !depLocal ||
    !arrLocal
  ) {
    return null;
  }

  const fromTz =
    (flight.departure?.timezone && isValidTimeZone(flight.departure.timezone)
      ? flight.departure.timezone
      : undefined) ??
    findAirport(fromIata)?.timeZone ??
    offsetToFallbackZone(depRaw);

  const toTz =
    (flight.arrival?.timezone && isValidTimeZone(flight.arrival.timezone)
      ? flight.arrival.timezone
      : undefined) ??
    findAirport(toIata)?.timeZone ??
    offsetToFallbackZone(arrRaw);

  return {
    flightNumber: formatFlightCode(sanitizeRemoteText(flight.flight?.iata, 20) ?? compact),
    airline: sanitizeRemoteText(flight.airline?.name, 60) ?? 'Airline',
    fromIata,
    toIata,
    fromTimeZone: fromTz,
    toTimeZone: toTz,
    fromCity: sanitizeRemoteText(flight.departure?.airport, 60),
    toCity: sanitizeRemoteText(flight.arrival?.airport, 60),
    departureLocal: depLocal,
    arrivalLocal: arrLocal,
    source: 'aviationstack',
  };
}

/**
 * Look up a flight number for a departure date ("YYYY-MM-DD").
 * 1. If a live API provider & key is configured and inputs validate, tries the live API first.
 * 2. Falls back to the built-in real-world schedule directory.
 */
export async function lookupFlight(
  rawFlightNumber: string,
  departureDate: string,
  apiConfig?: FlightApiConfig,
  signal?: AbortSignal,
): Promise<{ result: FlightLookupResult | null; warning?: string }> {
  const trimmed = rawFlightNumber.trim();
  const compact = normalizeFlightKey(trimmed);

  if (!trimmed || !VALID_COMPACT_FLIGHT_RE.test(compact)) {
    return {
      result: null,
      warning: 'Enter a valid flight number (e.g. LX 39, LX 38, B6 616, UA 1906).',
    };
  }
  if (!VALID_DATE_RE.test(departureDate)) {
    return {
      result: null,
      warning: 'Select a valid departure date (YYYY-MM-DD) before looking up a flight.',
    };
  }

  let apiWarning: string | undefined;

  if (
    apiConfig &&
    apiConfig.provider !== 'none' &&
    typeof apiConfig.apiKey === 'string' &&
    apiConfig.apiKey.trim().length > 0
  ) {
    try {
      const liveResult =
        apiConfig.provider === 'aerodatabox'
          ? await queryAeroDataBox(compact, departureDate, apiConfig.apiKey, signal)
          : await queryAviationStack(compact, departureDate, apiConfig.apiKey, signal);
      if (liveResult) {
        return { result: liveResult };
      }
      apiWarning = 'Not found in live API; checking built-in schedule directory.';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      const rawDetail = err instanceof Error ? err.message : 'network error';
      const safeDetail = scrubSecretFromText(rawDetail, apiConfig.apiKey);
      apiWarning = `Live API lookup failed (${safeDetail}); fell back to built-in schedule directory.`;
    }
  }

  const local = findLocalFlight(trimmed);
  if (local) {
    const arrDate = addCalendarDays(departureDate, local.arrivalDayOffset);
    return {
      result: {
        flightNumber: local.flightNumber,
        airline: local.airline,
        aircraft: local.aircraft,
        fromIata: local.fromIata,
        toIata: local.toIata,
        fromTimeZone: findAirport(local.fromIata)?.timeZone,
        toTimeZone: findAirport(local.toIata)?.timeZone,
        departureLocal: `${departureDate}T${local.depTimeLocal}`,
        arrivalLocal: `${arrDate}T${local.arrTimeLocal}`,
        durationLabel: local.durationLabel,
        source: 'directory',
      },
      warning: apiWarning,
    };
  }

  return {
    result: null,
    warning:
      apiWarning ??
      `Flight "${formatFlightCode(trimmed)}" isn't in the built-in directory yet. Pick a suggested flight, enter times manually, or connect an AeroDataBox / AviationStack API key below for worldwide live schedules.`,
  };
}

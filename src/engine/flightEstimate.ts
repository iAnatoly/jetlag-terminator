import { getAirport } from '../data/airports';
import {
  formatDuration,
  isValidLocalIso,
  safeLocalIsoToUtcMs,
  utcMsToLocalIso,
} from './timezone';
import type { Airport } from './types';

const EARTH_RADIUS_KM = 6371.0088;
const KM_TO_MILES = 0.621371;
const DEG_TO_RAD = Math.PI / 180;

export type WindDirectionBias = 'tailwind' | 'headwind' | 'neutral';

export interface FlightEstimate {
  distanceKm: number;
  distanceMi: number;
  durationMinutes: number;
  durationLabel: string;
  windBias: WindDirectionBias;
  windLabel: string;
}

/**
 * Great-circle distance in kilometers between two geographic coordinates (Haversine).
 */
export function greatCircleDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_KM * c;
}

/**
 * Shortest signed longitude change (to - from) in [-180, +180].
 * Positive = eastbound, negative = westbound.
 */
function signedDeltaLon(fromLon: number, toLon: number): number {
  let d = toLon - fromLon;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * Estimate realistic commercial jet block time (gate-to-gate) between two airports
 * using great-circle distance, distance-scaled cruise speed, climb/taxi overhead,
 * and mid-latitude jet-stream headwind/tailwind modeling.
 */
export function estimateFlight(from: Airport, to: Airport): FlightEstimate {
  if (from.iata === to.iata) {
    return {
      distanceKm: 0,
      distanceMi: 0,
      durationMinutes: 60,
      durationLabel: '1h',
      windBias: 'neutral',
      windLabel: 'Same airport',
    };
  }

  const distKm = greatCircleDistanceKm(from.lat, from.lon, to.lat, to.lon);
  const distMi = Math.round(distKm * KM_TO_MILES);

  // Typical commercial jet cruise speed increases slightly on longer widebody sectors
  const cruiseKmh =
    distKm < 1200 ? 760 : distKm < 3500 ? 840 : distKm < 7000 ? 875 : 895;

  // Gate taxi + climb/descent + airway routing overhead (typical ~25-40 min)
  const overheadMin = distKm < 800 ? 25 : 35;

  // Mid-latitude westerly jet stream effect (peaks around 30°-55° latitude)
  const avgAbsLat = (Math.abs(from.lat) + Math.abs(to.lat)) / 2;
  const jetStrength =
    avgAbsLat >= 20 && avgAbsLat <= 65
      ? Math.sin(((avgAbsLat - 20) / 45) * Math.PI)
      : 0;

  const dLon = signedDeltaLon(from.lon, to.lon);
  const dLat = to.lat - from.lat;
  const zonalKm = dLon * 111.32 * Math.cos(avgAbsLat * DEG_TO_RAD);
  const meridKm = dLat * 111.32;
  const planarMag = Math.hypot(zonalKm, meridKm);
  // +1 = pure eastbound, -1 = pure westbound
  const eastWestRatio = planarMag > 1 ? zonalKm / planarMag : 0;

  // Eastbound enjoys tailwind (-5.5% max); westbound faces headwind (+6.5% max)
  const windFactor =
    eastWestRatio >= 0
      ? 1 - 0.055 * eastWestRatio * jetStrength
      : 1 + 0.065 * Math.abs(eastWestRatio) * jetStrength;

  const rawMinutes = (distKm / cruiseKmh) * 60 * windFactor + overheadMin;
  // Round to nearest 5 minutes for clean human schedules
  const durationMinutes = Math.max(45, Math.round(rawMinutes / 5) * 5);

  const effectiveWindShift = (windFactor - 1) * 100;
  let windBias: WindDirectionBias = 'neutral';
  let windLabel = 'Neutral winds';
  if (effectiveWindShift <= -1.5) {
    windBias = 'tailwind';
    windLabel = 'Eastbound tailwind';
  } else if (effectiveWindShift >= 1.5) {
    windBias = 'headwind';
    windLabel = 'Westbound headwind';
  }

  return {
    distanceKm: Math.round(distKm),
    distanceMi: distMi,
    durationMinutes,
    durationLabel: formatDuration(durationMinutes * 60_000),
    windBias,
    windLabel,
  };
}

/**
 * Compute destination local wall-clock arrival ISO ("YYYY-MM-DDTHH:mm")
 * given origin/destination airports, departure local ISO, and flight duration in minutes.
 */
export function computeArrivalLocal(
  from: Airport,
  to: Airport,
  departureLocal: string,
  durationMinutes: number,
): string {
  const safeDep = isValidLocalIso(departureLocal)
    ? departureLocal
    : utcMsToLocalIso(Date.now() + 86_400_000, from.timeZone);
  const depMs = safeLocalIsoToUtcMs(safeDep, from.timeZone, Date.now());
  const arrMs = depMs + Math.max(30, durationMinutes) * 60_000;
  return utcMsToLocalIso(arrMs, to.timeZone);
}

/**
 * Compute actual flight duration in minutes between two local wall-clock strings.
 */
export function getLegDurationMinutes(
  fromIata: string,
  toIata: string,
  departureLocal: string,
  arrivalLocal: string,
): number | null {
  if (!isValidLocalIso(departureLocal) || !isValidLocalIso(arrivalLocal)) return null;
  const from = getAirport(fromIata);
  const to = getAirport(toIata);
  const depMs = safeLocalIsoToUtcMs(departureLocal, from.timeZone, 0);
  const arrMs = safeLocalIsoToUtcMs(arrivalLocal, to.timeZone, 0);
  if (arrMs <= depMs) return null;
  return Math.round((arrMs - depMs) / 60_000);
}

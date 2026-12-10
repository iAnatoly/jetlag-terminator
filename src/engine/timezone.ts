/**
 * Pure TypeScript IANA timezone utilities built on Intl.DateTimeFormat.
 * Handles DST transitions (including spring-forward gaps) accurately without external deps.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

export function normalizeHour(h: number): number {
  const mod = h % 24;
  return mod < 0 ? mod + 24 : mod;
}

/**
 * Signed shortest circular difference (target - current) in (-12, +12].
 */
export function signedHourDiff(target: number, current: number): number {
  let diff = normalizeHour(target) - normalizeHour(current);
  if (diff > 12) diff -= 24;
  if (diff <= -12) diff += 24;
  return diff;
}

/**
 * Check if a string is a valid IANA timezone supported by Intl.DateTimeFormat.
 */
export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate a local wall-clock ISO string "YYYY-MM-DDTHH:mm" for real calendar dates & times.
 */
export function isValidLocalIso(localIso: string): boolean {
  if (typeof localIso !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localIso.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (year < 1970 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (hour < 0 || hour > 23) return false;
  if (minute < 0 || minute > 59) return false;

  // Verify calendar day is valid for that year/month (handles leap years)
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Get the UTC offset in minutes for a given IANA timeZone at a specific UTC epoch ms.
 * Positive values are east of UTC (e.g. Tokyo = +540, San Francisco PST = -480).
 */
export function getTimeZoneOffsetMinutes(epochMs: number, timeZone: string): number {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const date = new Date(epochMs);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }

  const year = map['year'] ?? date.getUTCFullYear();
  const month = (map['month'] ?? 1) - 1;
  const day = map['day'] ?? 1;
  const hour = (map['hour'] ?? 0) === 24 ? 0 : (map['hour'] ?? 0);
  const minute = map['minute'] ?? 0;
  const second = map['second'] ?? 0;

  const asUtcMs = Date.UTC(year, month, day, hour, minute, second);
  return Math.round((asUtcMs - Math.floor(epochMs / 1000) * 1000) / MINUTE_MS);
}

/**
 * Convert a local wall-clock string "YYYY-MM-DDTHH:mm" in a given IANA timezone to UTC epoch ms.
 * Preserves monotonicity across DST spring-forward nonexistent wall-clock gaps.
 */
export function localIsoToUtcMs(localIso: string, timeZone: string): number {
  if (!isValidLocalIso(localIso)) {
    throw new Error(`Invalid local ISO timestamp: "${localIso}"`);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(localIso.trim())!;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';

  const naiveUtcMs = Date.UTC(year, month, day, hour, minute, 0);
  const offset1 = getTimeZoneOffsetMinutes(naiveUtcMs, safeTz);
  const guess1 = naiveUtcMs - offset1 * MINUTE_MS;
  const offset2 = getTimeZoneOffsetMinutes(guess1, safeTz);

  if (offset1 === offset2) {
    return guess1;
  }

  const candidate = naiveUtcMs - offset2 * MINUTE_MS;
  const verifyOffset = getTimeZoneOffsetMinutes(candidate, safeTz);

  // If the wall-clock time fell inside a spring-forward gap (offset jumped forward,
  // and subtracting the new offset landed back before the jump), resolve forward to guess1
  // so timestamps remain strictly monotonic across the DST gap.
  if (offset2 > offset1 && verifyOffset === offset1) {
    return guess1;
  }

  return candidate;
}

export function safeLocalIsoToUtcMs(
  localIso: string,
  timeZone: string,
  fallbackMs: number,
): number {
  try {
    return localIsoToUtcMs(localIso, timeZone);
  } catch {
    return fallbackMs;
  }
}

/**
 * Return YYYY-MM-DD for an epoch ms in a given timezone.
 */
export function formatDateInZone(epochMs: number, timeZone: string): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date(epochMs));
}

/**
 * Return a readable short date like "Thu, Dec 10".
 */
export function formatPrettyDate(epochMs: number, timeZone: string): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(epochMs));
}

/**
 * Return formatted time like "7:30 AM" in a given timezone.
 */
export function formatTimeInZone(epochMs: number, timeZone: string, use24h = false): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour: use24h ? '2-digit' : 'numeric',
    minute: '2-digit',
    hour12: !use24h,
  }).format(new Date(epochMs));
}

/**
 * Return short timezone abbreviation like "PST", "GMT", "JST".
 */
export function getTimeZoneShortName(epochMs: number, timeZone: string): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    timeZoneName: 'short',
  }).formatToParts(new Date(epochMs));
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? safeTz;
}

/**
 * Convert fractional local hour (0..24) to human string "11:30 PM" or "23:30".
 */
export function formatFractionalHour(hour: number, use24h = false): string {
  const norm = normalizeHour(hour);
  const totalMinutes = Math.round(norm * 60) % (24 * 60);
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const mm = String(m).padStart(2, '0');
  if (use24h) {
    return `${String(h24).padStart(2, '0')}:${mm}`;
  }
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${period}`;
}

/**
 * Return fractional hour (0..24) in a given timezone for an epoch ms.
 */
export function getFractionalHourInZone(epochMs: number, timeZone: string): number {
  const offsetMin = getTimeZoneOffsetMinutes(epochMs, timeZone);
  const localMs = epochMs + offsetMin * MINUTE_MS;
  const d = new Date(localMs);
  return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
}

/**
 * Add calendar days to a YYYY-MM-DD string cleanly.
 */
export function addCalendarDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Compute calendar day difference (dateB - dateA) in whole days for YYYY-MM-DD strings.
 */
export function diffCalendarDays(dateA: string, dateB: string): number {
  const [ya, ma, da] = dateA.split('-').map(Number);
  const [yb, mb, db] = dateB.split('-').map(Number);
  const aMs = Date.UTC(ya ?? 2026, (ma ?? 1) - 1, da ?? 1);
  const bMs = Date.UTC(yb ?? 2026, (mb ?? 1) - 1, db ?? 1);
  return Math.round((bMs - aMs) / (24 * HOUR_MS));
}

/**
 * Build a UTC timestamp for a calendar date ("YYYY-MM-DD") plus fractional hour
 * (can be negative or >= 24 to spill into prev/next day) in the given timezone.
 */
export function zonedDateAndHourToUtcMs(
  dateStr: string,
  fractionalHour: number,
  timeZone: string,
): number {
  const safeHour = Number.isFinite(fractionalHour) ? fractionalHour : 0;
  const dayOffset = Math.floor(safeHour / 24);
  const hourInDay = normalizeHour(safeHour);
  const targetDate = dayOffset === 0 ? dateStr : addCalendarDays(dateStr, dayOffset);
  const totalMinutes = Math.round(hourInDay * 60);
  const extraDay = Math.floor(totalMinutes / 1440);
  const remMin = totalMinutes % 1440;
  const finalDate = extraDay === 0 ? targetDate : addCalendarDays(targetDate, extraDay);
  const hh = String(Math.floor(remMin / 60)).padStart(2, '0');
  const mm = String(remMin % 60).padStart(2, '0');
  return localIsoToUtcMs(`${finalDate}T${hh}:${mm}`, timeZone);
}

/**
 * Format an epoch ms as "YYYY-MM-DDTHH:mm" in a given timezone.
 */
export function utcMsToLocalIso(epochMs: number, timeZone: string): string {
  const roundedMs = Math.round(epochMs / MINUTE_MS) * MINUTE_MS;
  const dateStr = formatDateInZone(roundedMs, timeZone);
  const frac = getFractionalHourInZone(roundedMs, timeZone);
  const totalMin = Math.round(frac * 60) % 1440;
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${dateStr}T${hh}:${mm}`;
}

export function hoursToMs(hours: number): number {
  return Math.round(hours * HOUR_MS);
}

export function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / MINUTE_MS));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

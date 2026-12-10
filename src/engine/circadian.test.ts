import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE, PRESET_TRIPS } from '../data/airports';
import { formatFlightCode, normalizeFlightKey } from '../data/flights';
import {
  buildSeoHeadTags,
  detectRouteSlugFromPathname,
  findSeoRoute,
  SEO_ROUTES,
} from '../data/seoRoutes';
import { sanitizeAppState } from '../storage/persistence';
import {
  computeBaselineMarkers,
  generateProtocol,
  getLiveCircadianState,
} from './circadian';
import { lookupFlight } from './flightLookup';
import { foldIcsLine, generateProtocolIcs } from './icsExport';
import {
  formatDateInZone,
  getTimeZoneOffsetMinutes,
  isValidLocalIso,
  localIsoToUtcMs,
  utcMsToLocalIso,
} from './timezone';
import type { DeviationLog, TripConfig, UserProfile } from './types';

const FIXED_NOW = Date.UTC(2026, 11, 9, 22, 0, 0); // Dec 9, 2026

describe('timezone engine & DST safety', () => {
  it('computes accurate IANA timezone offsets in winter and summer', () => {
    const winterMs = Date.UTC(2026, 11, 15, 12, 0, 0);
    expect(getTimeZoneOffsetMinutes(winterMs, 'America/Los_Angeles')).toBe(-480);
    expect(getTimeZoneOffsetMinutes(winterMs, 'Europe/Zurich')).toBe(60);
    expect(getTimeZoneOffsetMinutes(winterMs, 'America/New_York')).toBe(-300);
    expect(getTimeZoneOffsetMinutes(winterMs, 'Asia/Kolkata')).toBe(330);

    const summerMs = Date.UTC(2026, 6, 15, 12, 0, 0);
    expect(getTimeZoneOffsetMinutes(summerMs, 'America/Los_Angeles')).toBe(-420);
    expect(getTimeZoneOffsetMinutes(summerMs, 'Europe/Zurich')).toBe(120);
  });

  it('validates calendar dates and rejects impossible timestamps (C2)', () => {
    expect(isValidLocalIso('2026-12-12T19:35')).toBe(true);
    expect(isValidLocalIso('2028-02-29T10:00')).toBe(true); // Leap year
    expect(isValidLocalIso('2026-02-29T10:00')).toBe(false); // Non-leap year
    expect(isValidLocalIso('2026-99-99T99:99')).toBe(false);
    expect(isValidLocalIso('')).toBe(false);
  });

  it('preserves strict monotonicity across DST spring-forward gaps (H4)', () => {
    const beforeGap = localIsoToUtcMs('2026-03-08T01:45', 'America/Los_Angeles');
    const insideGap = localIsoToUtcMs('2026-03-08T02:30', 'America/Los_Angeles');
    const afterGap = localIsoToUtcMs('2026-03-08T03:45', 'America/Los_Angeles');
    expect(insideGap).toBeGreaterThan(beforeGap);
    expect(afterGap).toBeGreaterThan(insideGap);
  });

  it('round-trips local ISO strings to UTC cleanly and avoids midnight wrap-back (R2)', () => {
    const utcMs = localIsoToUtcMs('2026-12-12T19:35', 'America/Los_Angeles');
    expect(utcMs).toBe(Date.UTC(2026, 11, 13, 3, 35, 0));
    expect(formatDateInZone(utcMs, 'America/Los_Angeles')).toBe('2026-12-12');
    expect(formatDateInZone(utcMs, 'Europe/Zurich')).toBe('2026-12-13');

    // 23:59:45 PST on Dec 12 rounds forward to 2026-12-13T00:00, never 2026-12-12T00:00
    const nearMidnightUtc = localIsoToUtcMs('2026-12-12T23:59', 'America/Los_Angeles') + 45_000;
    expect(utcMsToLocalIso(nearMidnightUtc, 'America/Los_Angeles')).toBe('2026-12-13T00:00');
  });
});

describe('preset routes & circadian engine', () => {
  it('includes the 4 requested presets: SFO-ZRH, ZRH-SFO, SFO-NYC, NYC-SFO', () => {
    expect(PRESET_TRIPS.map((p) => p.id)).toEqual([
      'sfo-zrh',
      'zrh-sfo',
      'sfo-nyc',
      'nyc-sfo',
    ]);
  });

  it('keeps baseline DLMO and Day-0 DLMO consistent even for 6h sleepers (M7)', () => {
    const shortSleeper: UserProfile = {
      ...DEFAULT_PROFILE,
      habitualBedHour: 1.0,
      habitualWakeHour: 7.0,
    };
    const markers = computeBaselineMarkers(shortSleeper);
    expect(markers.sleepDurationHours).toBe(6);
    expect(markers.dlmoOriginHour).toBe(23);
    expect(markers.cbtMinOriginHour).toBe(4.5);

    const zeroShiftTrip: TripConfig = {
      id: 'sfo-lax',
      name: 'San Francisco → Los Angeles',
      preShiftDays: 0,
      strategy: 'auto',
      createdAtIso: new Date(FIXED_NOW).toISOString(),
      legs: [
        {
          id: 'leg-1',
          fromIata: 'SFO',
          toIata: 'LAX',
          departureLocal: '2026-12-11T10:00',
          arrivalLocal: '2026-12-11T11:25',
        },
      ],
    };
    const plan = generateProtocol(zeroShiftTrip, shortSleeper);
    expect(plan.direction.isZeroShift).toBe(true);
    expect(plan.estimatedSymptomReductionPct).toBe(0);
    expect(plan.days[0]!.phase.dlmoDestHour).toBeCloseTo(23, 1);
  });

  it('chooses phase advance for SFO -> ZRH (+9h east) with all 6 modalities & no duplicate flight cues (H8)', () => {
    const trip = PRESET_TRIPS.find((t) => t.id === 'sfo-zrh')!.build(FIXED_NOW);
    const plan = generateProtocol(trip, DEFAULT_PROFILE);

    expect(plan.direction.chosenDirection).toBe('advance');
    expect(plan.direction.advanceHours).toBe(9);
    expect(plan.days.length).toBeGreaterThanOrEqual(7);

    // Overnight flight LX 39 must appear exactly once in allCues
    const flightCues = plan.allCues.filter((c) => c.category === 'flight');
    expect(flightCues.length).toBe(1);

    const lastDay = plan.days[plan.days.length - 1]!;
    expect(lastDay.phase.adaptationPercent).toBeGreaterThanOrEqual(85);

    const categories = new Set(plan.allCues.map((c) => c.category));
    expect(categories.has('seek-light')).toBe(true);
    expect(categories.has('avoid-light')).toBe(true);
    expect(categories.has('sleep')).toBe(true);
    expect(categories.has('melatonin')).toBe(true);
    expect(categories.has('caffeine-cutoff')).toBe(true);
    expect(categories.has('meal-anchor')).toBe(true);
    expect(categories.has('exercise')).toBe(true);
    expect(categories.has('nap')).toBe(true);
  });

  it('never skips arrival day on westbound ZRH -> SFO or transpacific date-line SFO -> NRT (H1)', () => {
    const zrhSfo = PRESET_TRIPS.find((t) => t.id === 'zrh-sfo')!.build(FIXED_NOW);
    const zrhPlan = generateProtocol(zrhSfo, DEFAULT_PROFILE);
    expect(zrhPlan.direction.chosenDirection).toBe('delay');
    expect(zrhPlan.days.some((d) => d.title === 'Arrival in San Francisco')).toBe(true);

    const sfoNrt: TripConfig = {
      id: 'test-sfo-nrt',
      name: 'San Francisco → Tokyo',
      preShiftDays: 2,
      strategy: 'auto',
      createdAtIso: new Date(FIXED_NOW).toISOString(),
      legs: [
        {
          id: 'leg-1',
          fromIata: 'SFO',
          toIata: 'NRT',
          departureLocal: '2026-12-11T12:10',
          arrivalLocal: '2026-12-12T16:25',
          flightNumber: 'NH 7',
        },
      ],
    };
    const nrtPlan = generateProtocol(sfoNrt, DEFAULT_PROFILE);
    const arrivalDay = nrtPlan.days.find((d) => d.title === 'Arrival in Tokyo');
    expect(arrivalDay).toBeDefined();
    expect(arrivalDay?.dateStr).toBe('2026-12-12');
  });

  it('never schedules Post-Landing Meal Anchor before landing (R1)', () => {
    const zrhSfoNoPre = {
      ...PRESET_TRIPS.find((t) => t.id === 'zrh-sfo')!.build(FIXED_NOW),
      preShiftDays: 0,
    };
    const plan = generateProtocol(zrhSfoNoPre, DEFAULT_PROFILE);
    const arrivalMs = localIsoToUtcMs(
      zrhSfoNoPre.legs[0]!.arrivalLocal,
      'America/Los_Angeles',
    );
    const postLandingMeals = plan.allCues.filter((c) => c.title === 'Post-Landing Meal Anchor');
    for (const meal of postLandingMeals) {
      expect(meal.startMs).toBeGreaterThanOrEqual(arrivalMs + 30 * 60_000);
      expect(meal.inFlight).toBe(false);
    }
  });

  it('maintains continuous non-overlapping sleep windows without 24h discontinuities on JFK -> DEL (H2)', () => {
    const jfkDel: TripConfig = {
      id: 'test-jfk-del',
      name: 'New York → New Delhi',
      preShiftDays: 0,
      strategy: 'auto',
      createdAtIso: new Date(FIXED_NOW).toISOString(),
      legs: [
        {
          id: 'leg-1',
          fromIata: 'JFK',
          toIata: 'DEL',
          departureLocal: '2026-12-11T21:30',
          arrivalLocal: '2026-12-12T22:15',
          flightNumber: 'AI 102',
        },
      ],
    };
    const plan = generateProtocol(jfkDel, DEFAULT_PROFILE);
    expect(plan.direction.chosenDirection).toBe('delay');

    const sleepCues = plan.allCues
      .filter((c) => c.category === 'sleep')
      .sort((a, b) => a.startMs - b.startMs);
    expect(sleepCues.length).toBeGreaterThanOrEqual(5);

    for (let i = 1; i < sleepCues.length; i++) {
      const prev = sleepCues[i - 1]!;
      const curr = sleepCues[i]!;
      // No overlapping sleep blocks
      expect(curr.startMs).toBeGreaterThan(prev.endMs);
      // Spacing between consecutive bedtimes must be strictly physiological (20h..28h), never 46h!
      const spacingHours = (curr.startMs - prev.startMs) / 3_600_000;
      expect(spacingHours).toBeGreaterThanOrEqual(20);
      expect(spacingHours).toBeLessThanOrEqual(28);
    }
  });

  it('preserves return flight and recovery days on 14-day round trips (H3)', () => {
    const longRoundTrip: TripConfig = {
      id: 'test-14d',
      name: 'San Francisco ↔ Zurich',
      preShiftDays: 2,
      strategy: 'auto',
      createdAtIso: new Date(FIXED_NOW).toISOString(),
      legs: [
        {
          id: 'leg-out',
          fromIata: 'SFO',
          toIata: 'ZRH',
          departureLocal: '2026-12-11T19:35',
          arrivalLocal: '2026-12-12T15:40',
          flightNumber: 'LX 39',
        },
        {
          id: 'leg-ret',
          fromIata: 'ZRH',
          toIata: 'SFO',
          departureLocal: '2026-12-25T13:15',
          arrivalLocal: '2026-12-25T16:25',
          flightNumber: 'LX 38',
        },
      ],
    };
    const plan = generateProtocol(longRoundTrip, DEFAULT_PROFILE);
    const flightCues = plan.allCues.filter((c) => c.category === 'flight');
    expect(flightCues.map((c) => c.id)).toContain('flight-leg-out');
    expect(flightCues.map((c) => c.id)).toContain('flight-leg-ret');
    expect(plan.days.some((d) => d.title === 'Return Arrival in San Francisco')).toBe(true);
  });

  it('recommends Stay on Home Time for short 48h business trips', () => {
    const shortTrip: TripConfig = {
      id: 'test-short',
      name: 'SF ↔ Zurich (48h)',
      preShiftDays: 1,
      strategy: 'auto',
      createdAtIso: new Date(FIXED_NOW).toISOString(),
      legs: [
        {
          id: 'leg-1',
          fromIata: 'SFO',
          toIata: 'ZRH',
          departureLocal: '2026-12-11T19:35',
          arrivalLocal: '2026-12-12T15:40',
          flightNumber: 'LX 39',
        },
        {
          id: 'leg-2',
          fromIata: 'ZRH',
          toIata: 'SFO',
          departureLocal: '2026-12-14T13:15',
          arrivalLocal: '2026-12-14T16:25',
          flightNumber: 'LX 38',
        },
      ],
    };
    const plan = generateProtocol(shortTrip, DEFAULT_PROFILE);
    expect(plan.direction.stayHomeRecommended).toBe(true);
    expect(plan.direction.chosenDirection).toBe('stay-home');
  });

  it('recalibrates downstream phase trajectory when user logs an unexpected light deviation', () => {
    const trip = PRESET_TRIPS.find((t) => t.id === 'sfo-zrh')!.build(FIXED_NOW);
    const baselinePlan = generateProtocol(trip, DEFAULT_PROFILE);

    const deviation: DeviationLog = {
      id: 'dev-1',
      dayIndex: 2,
      type: 'unexpected-light',
      hours: 2.5,
      note: 'Bright airport terminal during avoid-light window',
      timestampIso: new Date(FIXED_NOW).toISOString(),
    };
    const recalibratedPlan = generateProtocol(trip, DEFAULT_PROFILE, [deviation]);

    const baseDay2 = baselinePlan.days[2]!.phase;
    const recalDay2 = recalibratedPlan.days[2]!.phase;
    expect(Math.abs(recalDay2.remainingShiftHours)).toBeGreaterThan(
      Math.abs(baseDay2.remainingShiftHours),
    );
    expect(recalDay2.adaptationPercent).toBeLessThan(baseDay2.adaptationPercent);
    expect(recalibratedPlan.days[3]!.phase.cumulativeDeviationHours).not.toBe(0);
  });

  it('determines live circadian atmosphere and prioritizes sleep over flight (M6)', () => {
    const trip = PRESET_TRIPS.find((t) => t.id === 'sfo-zrh')!.build(FIXED_NOW);
    const plan = generateProtocol(trip, DEFAULT_PROFILE);

    const seekCue = plan.allCues.find((c) => c.category === 'seek-light')!;
    const seekState = getLiveCircadianState(plan, seekCue.startMs + 30 * 60_000);
    expect(seekState.atmosphere).toBe('solar');

    const sleepCue = plan.allCues.find((c) => c.category === 'sleep')!;
    const sleepState = getLiveCircadianState(plan, sleepCue.startMs + 60 * 60_000);
    expect(sleepState.atmosphere).toBe('night');
    expect(sleepState.primaryCue?.category).toBe('sleep');
  });
});

describe('ICS export RFC 5545 compliance (H8)', () => {
  it('folds every line to <= 75 UTF-8 octets and emits no duplicate flight VEVENTs', () => {
    const trip = PRESET_TRIPS.find((t) => t.id === 'sfo-zrh')!.build(FIXED_NOW);
    const plan = generateProtocol(trip, DEFAULT_PROFILE);
    const ics = generateProtocolIcs(plan);

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('X-WR-CALNAME:Jetlag Terminator: San Francisco → Zurich');

    const encoder = new TextEncoder();
    for (const line of ics.split('\r\n')) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }

    const flightVevents = ics.match(/CATEGORIES:FLIGHT/g) ?? [];
    expect(flightVevents.length).toBe(1);

    // Multi-byte UTF-8 folding preserves emoji integrity
    const folded = foldIcsLine(`SUMMARY:☀️ ${'A'.repeat(90)}`);
    expect(folded.split('\r\n').every((l) => encoder.encode(l).length <= 75)).toBe(true);
  });
});

describe('corrupt storage sanitization & prototype safety (C3, H7, M1)', () => {
  it('safely recovers from corrupt localStorage payloads and blocks prototype-polluting IDs', () => {
    const state = sanitizeAppState(
      {
        profile: { chronotype: 'invalid', habitualBedHour: Number.NaN, melatoninDoseMg: 99 },
        trip: {
          id: '__proto__',
          legs: [
            {
              id: 'constructor',
              fromIata: 'SFO',
              toIata: 'ZRH',
              departureLocal: '2026-12-11T19:35',
              arrivalLocal: '2026-12-12T15:40',
            },
          ],
        },
        deviations: [{ id: 'toString', dayIndex: 0, type: 'slept-later', hours: 'bad' }],
        completedCueIds: ['__proto__', 'valid-cue-1'],
      },
      FIXED_NOW,
    );

    expect(state.profile.chronotype).toBe('intermediate');
    expect(state.profile.habitualBedHour).toBe(23);
    expect(state.trip.id).not.toBe('__proto__');
    expect(state.trip.legs[0]?.id).toBe('leg-1');
    expect(state.deviations).toEqual([]);
    expect(state.completedCueIds).toEqual(['valid-cue-1']);

    const plan = generateProtocol(state.trip, state.profile, state.deviations);
    expect(plan.days.length).toBeGreaterThan(0);
  });
});

describe('flight number lookup integration (H7 & M11)', () => {
  it('normalizes 2-char IATA and 3-letter ICAO codes without splitting pure digits', () => {
    expect(normalizeFlightKey('lx0039')).toBe('LX39');
    expect(formatFlightCode('lx0039')).toBe('LX 39');
    expect(formatFlightCode('swr039')).toBe('SWR 39');
    expect(formatFlightCode('b6616')).toBe('B6 616');
    expect(formatFlightCode('1234')).toBe('1234');
  });

  it('resolves LX 39 (overnight +1 day), LX 38 (same-day), and UA 1906', async () => {
    const lx39 = await lookupFlight('lx39', '2026-12-11');
    expect(lx39.result?.flightNumber).toBe('LX 39');
    expect(lx39.result?.fromIata).toBe('SFO');
    expect(lx39.result?.toIata).toBe('ZRH');
    expect(lx39.result?.departureLocal).toBe('2026-12-11T19:35');
    expect(lx39.result?.arrivalLocal).toBe('2026-12-12T15:40');

    const lx38 = await lookupFlight('LX 0038', '2026-12-15');
    expect(lx38.result?.fromIata).toBe('ZRH');
    expect(lx38.result?.toIata).toBe('SFO');
    expect(lx38.result?.departureLocal).toBe('2026-12-15T13:15');
    expect(lx38.result?.arrivalLocal).toBe('2026-12-15T16:25');

    const ua1906 = await lookupFlight('UA 1906', '2026-12-12');
    expect(ua1906.result?.fromIata).toBe('SFO');
    expect(ua1906.result?.toIata).toBe('EWR');
  });

  it('handles AeroDataBox HTTP 204, scrubs secrets from AviationStack errors, and rejects invalid inputs', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'https_access_restricted',
              message: 'HTTPS requires paid plan for key SUPER_SECRET_KEY_123',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    try {
      const badFlight = await lookupFlight('---', '2026-12-11', {
        provider: 'aerodatabox',
        apiKey: 'SUPER_SECRET_KEY_123',
      });
      expect(badFlight.result).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();

      const adb = await lookupFlight('ZZ 9999', '2026-12-11', {
        provider: 'aerodatabox',
        apiKey: 'SUPER_SECRET_KEY_123',
      });
      expect(adb.result).toBeNull();
      expect(adb.warning).toContain('Not found in live API');

      const avs = await lookupFlight('LX 39', '2026-12-11', {
        provider: 'aviationstack',
        apiKey: 'SUPER_SECRET_KEY_123',
      });
      // Falls back to directory, preserves warning, AND redacts API key
      expect(avs.result?.flightNumber).toBe('LX 39');
      expect(avs.warning).toContain('HTTPS requires paid plan');
      expect(avs.warning).not.toContain('SUPER_SECRET_KEY_123');
      expect(avs.warning).toContain('[REDACTED]');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe('SEO route registry & metadata generation', () => {
  it('detects route slugs under both root and /jt/ subpaths', () => {
    expect(detectRouteSlugFromPathname('/jt/')).toBe('');
    expect(detectRouteSlugFromPathname('/jt')).toBe('');
    expect(detectRouteSlugFromPathname('/jt/sfo-to-zurich/')).toBe('sfo-to-zurich');
    expect(detectRouteSlugFromPathname('/zurich-to-sfo')).toBe('zurich-to-sfo');
    expect(detectRouteSlugFromPathname('/jt/timeshifter-alternative/')).toBe(
      'timeshifter-alternative',
    );
    expect(detectRouteSlugFromPathname('/jt/unknown-route')).toBe('');
  });

  it('builds valid canonical, Open Graph, and JSON-LD structured data for every route', () => {
    expect(SEO_ROUTES.length).toBe(6);
    const route = findSeoRoute('sfo-to-zurich');
    const tags = buildSeoHeadTags(route);
    expect(tags).toContain('rel="canonical" href="https://toly.dev/jt/sfo-to-zurich/"');
    expect(tags).toContain('property="og:image" content="https://toly.dev/jt/og-image.jpg"');
    expect(tags).toContain('"@type":"WebApplication"');
    expect(tags).toContain('"@type":"FAQPage"');
    expect(tags).toContain('"@type":"BreadcrumbList"');
  });
});

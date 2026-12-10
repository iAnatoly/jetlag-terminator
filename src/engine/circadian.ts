import { findAirport, getAirport } from '../data/airports';
import {
  addCalendarDays,
  diffCalendarDays,
  formatDateInZone,
  formatFractionalHour,
  formatPrettyDate,
  getFractionalHourInZone,
  getTimeZoneOffsetMinutes,
  hoursToMs,
  normalizeHour,
  safeLocalIsoToUtcMs,
  zonedDateAndHourToUtcMs,
} from './timezone';
import type {
  Airport,
  Chronotype,
  CircadianAtmosphere,
  CircadianCue,
  CueCategory,
  DayPlan,
  DeviationLog,
  DirectionAnalysis,
  FlightLeg,
  PhasePoint,
  ProtocolPlan,
  ShiftDirection,
  TripConfig,
  UserProfile,
} from './types';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const CHRONOTYPE_OFFSET: Record<Chronotype, number> = {
  early: -0.4,
  'moderate-early': -0.2,
  intermediate: 0,
  'moderate-late': 0.25,
  late: 0.5,
};

export interface BaselineMarkers {
  dlmoOriginHour: number;
  cbtMinOriginHour: number;
  sleepDurationHours: number;
  dlmoToCbtMinGapHours: number;
}

/**
 * Compute baseline biological markers (DLMO and CBTmin) from habitual sleep and chronotype.
 * Grounded in Burgess & Eastman (2005): CBTmin typically occurs ~2.5h before habitual wake
 * and DLMO ~2h before habitual bedtime.
 */
export function computeBaselineMarkers(profile: UserProfile): BaselineMarkers {
  const bed = Number.isFinite(profile.habitualBedHour) ? profile.habitualBedHour : 23;
  const wake = Number.isFinite(profile.habitualWakeHour) ? profile.habitualWakeHour : 7;
  const sleepDurationRaw = normalizeHour(wake - bed);
  const sleepDurationHours = Math.max(5.5, Math.min(10.5, sleepDurationRaw || 8));
  const offset = CHRONOTYPE_OFFSET[profile.chronotype] ?? 0;

  const dlmoOriginHour = normalizeHour(bed - 2.0 + offset);
  const cbtMinOriginHour = normalizeHour(wake - 2.5 + offset);
  const dlmoToCbtMinGapHours = normalizeHour(cbtMinOriginHour - dlmoOriginHour);

  return {
    dlmoOriginHour,
    cbtMinOriginHour,
    sleepDurationHours,
    dlmoToCbtMinGapHours,
  };
}

/**
 * Estimate daily shift capacity (hours/day) for advance and delay based on profile.
 * Human intrinsic tau (~24.2h) makes delays physiologically faster than advances.
 */
export function computeDailyShiftRates(profile: UserProfile): {
  advanceRate: number;
  delayRate: number;
} {
  let advanceRate = 1.15;
  let delayRate = 1.75;

  if (profile.useMelatonin) {
    advanceRate += 0.25;
    delayRate += 0.1;
  }
  if (profile.useExercise) {
    advanceRate += 0.1;
    delayRate += 0.1;
  }
  if (profile.useMealTiming) {
    advanceRate += 0.05;
    delayRate += 0.05;
  }

  if (profile.chronotype === 'early' || profile.chronotype === 'moderate-early') {
    advanceRate += 0.1;
    delayRate -= 0.05;
  } else if (profile.chronotype === 'late' || profile.chronotype === 'moderate-late') {
    advanceRate -= 0.1;
    delayRate += 0.15;
  }

  return {
    advanceRate: Number(advanceRate.toFixed(2)),
    delayRate: Number(delayRate.toFixed(2)),
  };
}

interface ResolvedLeg {
  leg: FlightLeg;
  from: Airport;
  to: Airport;
  depMs: number;
  arrMs: number;
}

function resolveLegs(legs: FlightLeg[]): { resolved: ResolvedLeg[]; warnings: string[] } {
  const warnings: string[] = [];
  const fallbackNow = Date.now();

  const resolved = legs.map((leg, idx) => {
    const fromKnown = findAirport(leg.fromIata);
    const toKnown = findAirport(leg.toIata);

    if (!fromKnown && !leg.fromTimeZone) {
      warnings.push(
        `Leg ${idx + 1}: Airport "${leg.fromIata}" is not in the catalog; defaulting timezone to UTC.`,
      );
    }
    if (!toKnown && !leg.toTimeZone) {
      warnings.push(
        `Leg ${idx + 1}: Airport "${leg.toIata}" is not in the catalog; defaulting timezone to UTC.`,
      );
    }

    const from = getAirport(leg.fromIata, leg.fromTimeZone, leg.fromCity);
    const to = getAirport(leg.toIata, leg.toTimeZone, leg.toCity);

    const depMs = safeLocalIsoToUtcMs(
      leg.departureLocal,
      from.timeZone,
      fallbackNow + (idx + 1) * DAY_MS,
    );
    const rawArrMs = safeLocalIsoToUtcMs(
      leg.arrivalLocal,
      to.timeZone,
      depMs + hoursToMs(6),
    );

    let arrMs = rawArrMs;
    if (rawArrMs <= depMs) {
      warnings.push(
        `Leg ${idx + 1} (${from.iata} → ${to.iata}): Arrival time is before departure time; please check local arrival date/time.`,
      );
      arrMs = depMs + hoursToMs(2);
    }

    return { leg, from, to, depMs, arrMs };
  });

  resolved.sort((a, b) => a.depMs - b.depMs);

  for (let i = 0; i < resolved.length - 1; i++) {
    const curr = resolved[i]!;
    const next = resolved[i + 1]!;
    if (next.depMs < curr.arrMs) {
      warnings.push(
        `Leg ${i + 2} (${next.from.iata} → ${next.to.iata}) departs before Leg ${i + 1} (${curr.from.iata} → ${curr.to.iata}) arrives.`,
      );
    }
  }

  return { resolved, warnings };
}

/**
 * Determine origin, primary destination, outbound arrival, return departure, and final return leg.
 * Handles multi-leg connecting round trips cleanly (e.g. SFO->LHR->ZRH ... ZRH->LHR->SFO).
 */
function analyzeItinerary(resolved: ResolvedLeg[]): {
  origin: Airport;
  destination: Airport;
  outboundArrivalMs: number;
  firstDepMs: number;
  returnDepMs: number | null;
  finalReturnLeg: ResolvedLeg | null;
  returnLegIds: Set<string>;
  tripDurationHours: number | null;
} {
  const first = resolved[0]!;
  const last = resolved[resolved.length - 1]!;
  const origin = first.from;

  const isRoundTrip = resolved.length >= 2 && last.to.iata === origin.iata;

  if (isRoundTrip) {
    let primaryIdx = 0;
    let longestStayMs = -Infinity;
    for (let i = 0; i < resolved.length - 1; i++) {
      const stay = resolved[i + 1]!.depMs - resolved[i]!.arrMs;
      if (stay > longestStayMs) {
        longestStayMs = stay;
        primaryIdx = i;
      }
    }
    const outboundLeg = resolved[primaryIdx]!;
    const firstReturnLeg = resolved[primaryIdx + 1]!;
    const returnLegIds = new Set(resolved.slice(primaryIdx + 1).map((r) => r.leg.id));

    return {
      origin,
      destination: outboundLeg.to,
      outboundArrivalMs: outboundLeg.arrMs,
      firstDepMs: first.depMs,
      returnDepMs: firstReturnLeg.depMs,
      finalReturnLeg: last,
      returnLegIds,
      tripDurationHours: Math.max(0, (firstReturnLeg.depMs - outboundLeg.arrMs) / HOUR_MS),
    };
  }

  return {
    origin,
    destination: last.to,
    outboundArrivalMs: last.arrMs,
    firstDepMs: first.depMs,
    returnDepMs: null,
    finalReturnLeg: null,
    returnLegIds: new Set(),
    tripDurationHours: null,
  };
}

/**
 * Solve the optimal circadian shift direction (Advance vs Delay vs Stay-on-Home-Time).
 */
export function analyzeDirection(
  origin: Airport,
  destination: Airport,
  firstDepMs: number,
  outboundArrivalMs: number,
  tripDurationHours: number | null,
  profile: UserProfile,
  strategy: TripConfig['strategy'],
): DirectionAnalysis {
  const originOffsetMin = getTimeZoneOffsetMinutes(firstDepMs, origin.timeZone);
  const destOffsetMin = getTimeZoneOffsetMinutes(outboundArrivalMs, destination.timeZone);
  const rawEastwardDeltaHours = (destOffsetMin - originOffsetMin) / 60;

  const advanceHours = Number(normalizeHour(rawEastwardDeltaHours).toFixed(2));
  const delayHours = advanceHours === 0 ? 0 : Number((24 - advanceHours).toFixed(2));
  const minShift = Math.min(advanceHours, delayHours);
  const isZeroShift = minShift < 0.1;

  const { advanceRate, delayRate } = computeDailyShiftRates(profile);
  const estimatedAdvanceDays =
    advanceHours === 0 ? 0 : Number((advanceHours / advanceRate).toFixed(1));
  const estimatedDelayDays =
    delayHours === 0 ? 0 : Number((delayHours / delayRate).toFixed(1));

  const stayHomeRecommended =
    !isZeroShift && tripDurationHours !== null && tripDurationHours <= 60 && minShift >= 4;

  let recommendedDirection: ShiftDirection;
  if (isZeroShift || stayHomeRecommended) {
    recommendedDirection = 'stay-home';
  } else if (estimatedDelayDays <= estimatedAdvanceDays) {
    recommendedDirection = 'delay';
  } else {
    recommendedDirection = 'advance';
  }

  const chosenDirection: ShiftDirection =
    isZeroShift ? 'stay-home' : strategy === 'auto' ? recommendedDirection : strategy;

  let rationale: string;
  if (isZeroShift) {
    rationale = `${origin.city} and ${destination.city} share the same UTC offset — no circadian shift needed.`;
  } else if (chosenDirection === 'stay-home') {
    rationale =
      tripDurationHours !== null && tripDurationHours <= 60
        ? `Your stay in ${destination.city} is only ~${Math.round(tripDurationHours)} hours across a ${minShift.toFixed(1)}h zone change. Anchoring on ${origin.city} home time prevents circadian whiplash on your return.`
        : `Home-time anchoring selected: light avoidance shields your biological clock from shifting toward ${destination.city}.`;
  } else if (chosenDirection === 'delay') {
    if (advanceHours < delayHours) {
      rationale = `Although ${destination.city} is ${advanceHours}h east, advancing takes ~${estimatedAdvanceDays} days (${advanceRate}h/day) whereas delaying ${delayHours}h takes ~${estimatedDelayDays} days (${delayRate}h/day) and avoids eastward antidromic rebound.`;
    } else {
      rationale = `Delaying ${delayHours}h westward aligns with the human circadian period (~24.2h), adapting in ~${estimatedDelayDays} days at ~${delayRate}h/day.`;
    }
  } else {
    rationale = `Advancing ${advanceHours}h eastward is the fastest route (~${estimatedAdvanceDays} days at ~${advanceRate}h/day) when paired with strict post-CBTmin morning light and evening darkness.`;
  }

  return {
    rawEastwardDeltaHours,
    advanceHours,
    delayHours,
    estimatedAdvanceDays,
    estimatedDelayDays,
    recommendedDirection,
    chosenDirection,
    stayHomeRecommended,
    isZeroShift,
    tripDurationHours,
    rationale,
  };
}

function overlapsAnyFlight(startMs: number, endMs: number, flights: ResolvedLeg[]): boolean {
  return flights.some((f) => startMs < f.arrMs && endMs > f.depMs);
}

/**
 * Compute deviation shift impact in signed hours (+ = later/delay, - = earlier/advance).
 */
function computeDeviationEffect(
  deviations: DeviationLog[],
  direction: ShiftDirection,
): number {
  let effect = 0;
  for (const dev of deviations) {
    const rawHours = Number.isFinite(dev.hours) ? dev.hours : 1;
    const mag = Math.max(0.25, Math.min(6, rawHours));
    switch (dev.type) {
      case 'missed-light':
        if (direction === 'advance') effect += mag * 0.4;
        else if (direction === 'delay') effect -= mag * 0.4;
        break;
      case 'unexpected-light':
        if (direction === 'advance') effect += mag * 0.6;
        else if (direction === 'delay') effect -= mag * 0.6;
        else effect += mag * 0.45;
        break;
      case 'slept-later':
        effect += mag * 0.35;
        break;
      case 'slept-earlier':
        effect -= mag * 0.35;
        break;
      case 'skipped-melatonin':
        if (direction === 'advance') effect += 0.25;
        else if (direction === 'delay') effect -= 0.15;
        break;
    }
  }
  return Number(effect.toFixed(2));
}

interface DaySpec {
  dateStr: string;
  contextTimeZone: string;
  contextCity: string;
  isPreShift: boolean;
  isDepartureDay: boolean;
  isArrivalDay: boolean;
  inDestinationContext: boolean;
  isAfterReturnArrival: boolean;
  /** True when Arrival Day shares the same circadian wake-sleep cycle as Departure Day */
  sharesCycleWithPrev: boolean;
  destDayNumber: number;
  preShiftDaysRemaining: number;
}

/**
 * Build explicit calendar day specs for Pre-Shift -> Departure -> Arrival/Destination -> Return
 * so westbound and international date-line arrivals are NEVER skipped, and long round trips
 * never drop their return flight.
 */
function buildDaySpecs(params: {
  origin: Airport;
  destination: Airport;
  firstDepMs: number;
  outboundArrivalMs: number;
  returnDepMs: number | null;
  finalReturnLeg: ResolvedLeg | null;
  preShiftDays: number;
  estimatedActiveDays: number;
  isDaytimeSameCycleArrival: boolean;
}): DaySpec[] {
  const {
    origin,
    destination,
    firstDepMs,
    outboundArrivalMs,
    returnDepMs,
    finalReturnLeg,
    preShiftDays,
    estimatedActiveDays,
    isDaytimeSameCycleArrival,
  } = params;

  const specs: DaySpec[] = [];
  const firstDepDateOrigin = formatDateInZone(firstDepMs, origin.timeZone);
  const arrivalDateDest = formatDateInZone(outboundArrivalMs, destination.timeZone);

  // 1. Pre-shift days + Departure Day in origin timezone
  for (let i = preShiftDays; i >= 0; i--) {
    const dateStr = addCalendarDays(firstDepDateOrigin, -i);
    specs.push({
      dateStr,
      contextTimeZone: origin.timeZone,
      contextCity: origin.city,
      isPreShift: i > 0,
      isDepartureDay: i === 0,
      isArrivalDay: false,
      inDestinationContext: false,
      isAfterReturnArrival: false,
      sharesCycleWithPrev: false,
      destDayNumber: 0,
      preShiftDaysRemaining: i,
    });
  }

  // 2. Destination arrival + adaptation days
  const returnDepDateDest = returnDepMs
    ? formatDateInZone(returnDepMs, destination.timeZone)
    : null;

  if (returnDepDateDest) {
    const totalDestSpan = Math.max(1, diffCalendarDays(arrivalDateDest, returnDepDateDest) + 1);
    if (totalDestSpan <= 14) {
      for (let k = 0; k < totalDestSpan; k++) {
        specs.push({
          dateStr: addCalendarDays(arrivalDateDest, k),
          contextTimeZone: destination.timeZone,
          contextCity: destination.city,
          isPreShift: false,
          isDepartureDay: false,
          isArrivalDay: k === 0,
          inDestinationContext: true,
          isAfterReturnArrival: false,
          sharesCycleWithPrev: k === 0 && isDaytimeSameCycleArrival,
          destDayNumber: k,
          preShiftDaysRemaining: 0,
        });
      }
    } else {
      // Long round trip (>14 days): show full outbound adaptation + pre-return & return day
      const outboundDays = Math.min(totalDestSpan - 2, Math.max(4, estimatedActiveDays));
      for (let k = 0; k < outboundDays; k++) {
        specs.push({
          dateStr: addCalendarDays(arrivalDateDest, k),
          contextTimeZone: destination.timeZone,
          contextCity: destination.city,
          isPreShift: false,
          isDepartureDay: false,
          isArrivalDay: k === 0,
          inDestinationContext: true,
          isAfterReturnArrival: false,
          sharesCycleWithPrev: k === 0 && isDaytimeSameCycleArrival,
          destDayNumber: k,
          preShiftDaysRemaining: 0,
        });
      }
      for (const offset of [-1, 0]) {
        const dStr = addCalendarDays(returnDepDateDest, offset);
        const dayNum = diffCalendarDays(arrivalDateDest, dStr);
        if (!specs.some((s) => s.inDestinationContext && s.dateStr === dStr)) {
          specs.push({
            dateStr: dStr,
            contextTimeZone: destination.timeZone,
            contextCity: destination.city,
            isPreShift: false,
            isDepartureDay: false,
            isArrivalDay: false,
            inDestinationContext: true,
            isAfterReturnArrival: false,
            sharesCycleWithPrev: false,
            destDayNumber: dayNum,
            preShiftDaysRemaining: 0,
          });
        }
      }
    }
  } else {
    // One-way trip
    for (let k = 0; k < estimatedActiveDays; k++) {
      specs.push({
        dateStr: addCalendarDays(arrivalDateDest, k),
        contextTimeZone: destination.timeZone,
        contextCity: destination.city,
        isPreShift: false,
        isDepartureDay: false,
        isArrivalDay: k === 0,
        inDestinationContext: true,
        isAfterReturnArrival: false,
        sharesCycleWithPrev: k === 0 && isDaytimeSameCycleArrival,
        destDayNumber: k,
        preShiftDaysRemaining: 0,
      });
    }
  }

  // 3. Return-home recovery days (for round trips)
  if (finalReturnLeg) {
    const returnArrDateOrigin = formatDateInZone(finalReturnLeg.arrMs, origin.timeZone);
    const recoveryDays = 3;
    for (let r = 0; r < recoveryDays; r++) {
      specs.push({
        dateStr: addCalendarDays(returnArrDateOrigin, r),
        contextTimeZone: origin.timeZone,
        contextCity: origin.city,
        isPreShift: false,
        isDepartureDay: false,
        isArrivalDay: false,
        inDestinationContext: false,
        isAfterReturnArrival: true,
        sharesCycleWithPrev: false,
        destDayNumber: r,
        preShiftDaysRemaining: 0,
      });
    }
  }

  return specs;
}

/**
 * Generate a complete multi-day circadian mitigation protocol.
 */
export function generateProtocol(
  trip: TripConfig,
  profile: UserProfile,
  deviations: DeviationLog[] = [],
): ProtocolPlan {
  const fallbackDepDate = formatDateInZone(Date.now() + 2 * DAY_MS, 'America/Los_Angeles');
  const fallbackArrDate = addCalendarDays(fallbackDepDate, 1);

  const safeLegs =
    trip.legs.length > 0
      ? trip.legs
      : [
          {
            id: 'fallback-1',
            fromIata: 'SFO',
            toIata: 'ZRH',
            departureLocal: `${fallbackDepDate}T19:35`,
            arrivalLocal: `${fallbackArrDate}T15:40`,
            flightNumber: 'LX 39',
          },
        ];

  const { resolved: resolvedLegs, warnings: scheduleWarnings } = resolveLegs(safeLegs);
  const {
    origin,
    destination,
    outboundArrivalMs,
    firstDepMs,
    returnDepMs,
    finalReturnLeg,
    returnLegIds,
    tripDurationHours,
  } = analyzeItinerary(resolvedLegs);

  const baseline = computeBaselineMarkers(profile);
  const direction = analyzeDirection(
    origin,
    destination,
    firstDepMs,
    outboundArrivalMs,
    tripDurationHours,
    profile,
    trip.strategy,
  );

  const { advanceRate, delayRate } = computeDailyShiftRates(profile);
  const preShiftDays =
    direction.isZeroShift
      ? 0
      : direction.chosenDirection === 'stay-home'
        ? Math.min(1, Math.max(0, trip.preShiftDays))
        : Math.max(0, Math.min(3, trip.preShiftDays));

  // Total target signed shift in hours (- = advance earlier in UTC, + = delay later in UTC)
  const targetSignedShift =
    direction.chosenDirection === 'stay-home'
      ? 0
      : direction.chosenDirection === 'advance'
        ? -direction.advanceHours
        : direction.delayHours;

  const estimatedActiveDays =
    direction.isZeroShift
      ? 2
      : direction.chosenDirection === 'stay-home'
        ? Math.max(2, Math.ceil((tripDurationHours ?? 48) / 24) + 1)
        : Math.min(
            9,
            Math.max(
              4,
              Math.ceil(
                Math.abs(targetSignedShift) /
                  (direction.chosenDirection === 'advance' ? advanceRate : delayRate),
              ) + 2,
            ),
          );

  // Determine if outbound arrival happens on the same biological wake-sleep cycle as departure
  // (e.g., daytime flights like ZRH->SFO, SFO->NRT, SFO->JFK, JFK->SFO where landing occurs before next sleep)
  const firstDepDateOrigin = formatDateInZone(firstDepMs, origin.timeZone);
  const startDateOrigin = addCalendarDays(firstDepDateOrigin, -preShiftDays);
  const day0CbtMinMs = zonedDateAndHourToUtcMs(
    startDateOrigin,
    baseline.cbtMinOriginHour,
    origin.timeZone,
  );

  // Approximate departure day's next biological bedtime (after pre-shift progress)
  const approxPreShiftCumulative =
    direction.chosenDirection === 'advance'
      ? -Math.min(direction.advanceHours, preShiftDays * advanceRate * 0.72)
      : direction.chosenDirection === 'delay'
        ? Math.min(direction.delayHours, preShiftDays * delayRate * 0.72)
        : 0;
  const approxDepCycleCbtMinMs =
    day0CbtMinMs + preShiftDays * DAY_MS + hoursToMs(approxPreShiftCumulative);
  const approxDepSleepStartMs =
    approxDepCycleCbtMinMs + hoursToMs(24 + 2.5 - baseline.sleepDurationHours);
  const isDaytimeSameCycleArrival =
    outboundArrivalMs < approxDepSleepStartMs + hoursToMs(2.5) &&
    outboundArrivalMs - firstDepMs < hoursToMs(18);

  const daySpecs = buildDaySpecs({
    origin,
    destination,
    firstDepMs,
    outboundArrivalMs,
    returnDepMs,
    finalReturnLeg,
    preShiftDays,
    estimatedActiveDays,
    isDaytimeSameCycleArrival,
  });

  const days: DayPlan[] = [];
  const allCuesMap = new Map<string, CircadianCue>();
  const emittedFlightLegIds = new Set<string>();

  let cumulativeShift = 0; // signed hours shifted from baseline UTC clock
  let cumulativeDeviationHours = 0;
  let daysToAdapt = 0;
  let adaptedReached = Math.abs(targetSignedShift) < 0.5;
  let cycleIndex = 0;

  for (let d = 0; d < daySpecs.length; d++) {
    const spec = daySpecs[d]!;
    const prevSpec = d > 0 ? daySpecs[d - 1]! : null;

    if (d > 0) {
      if (spec.sharesCycleWithPrev) {
        // Stay on the exact same continuous circadian cycle (e.g., ZRH Dec 11 -> SFO Dec 11)
      } else if (prevSpec && prevSpec.contextTimeZone === spec.contextTimeZone) {
        const gap = Math.max(1, diffCalendarDays(prevSpec.dateStr, spec.dateStr));
        cycleIndex += gap;
      } else {
        cycleIndex += 1;
      }
    }

    const dayStartMs = zonedDateAndHourToUtcMs(spec.dateStr, 0, spec.contextTimeZone);
    const dayEndMs = zonedDateAndHourToUtcMs(
      addCalendarDays(spec.dateStr, 1),
      0,
      spec.contextTimeZone,
    );
    const dayMidMs = dayStartMs + Math.round((dayEndMs - dayStartMs) / 2);

    const flightsOnDayResolved = resolvedLegs.filter(
      (fl) => fl.depMs < dayEndMs && fl.arrMs > dayStartMs,
    );
    const isTravelDay = flightsOnDayResolved.length > 0;
    const isReturnDay = flightsOnDayResolved.some((f) => returnLegIds.has(f.leg.id));

    // Active shift target for this day (returns to 0 after landing back home)
    const activeTargetShift = spec.isAfterReturnArrival ? 0 : targetSignedShift;
    const remainingBefore = activeTargetShift - cumulativeShift;

    const activeDir: ShiftDirection =
      direction.isZeroShift
        ? 'stay-home'
        : direction.chosenDirection === 'stay-home' && Math.abs(remainingBefore) < 0.4
          ? 'stay-home'
          : remainingBefore < -0.15
            ? 'advance'
            : remainingBefore > 0.15
              ? 'delay'
              : 'stay-home';

    const maxRate = activeDir === 'advance' ? advanceRate : delayRate;
    const dayFactor = spec.sharesCycleWithPrev
      ? 0.45
      : spec.isPreShift
        ? 0.72
        : isTravelDay
          ? 0.85
          : 1.0;
    const maxStep = maxRate * dayFactor;

    let plannedStep = 0;
    if (activeDir === 'advance') {
      plannedStep = -Math.min(Math.abs(remainingBefore), maxStep);
    } else if (activeDir === 'delay') {
      plannedStep = Math.min(Math.abs(remainingBefore), maxStep);
    }

    // Apply any user-logged deviations on this day, clamped to physiological bounds
    const dayDeviations = deviations.filter((dev) => dev.dayIndex === d);
    const deviationAdjustmentHours = computeDeviationEffect(dayDeviations, activeDir);
    cumulativeDeviationHours = Number(
      (cumulativeDeviationHours + deviationAdjustmentHours).toFixed(2),
    );

    let netStep = plannedStep + deviationAdjustmentHours;
    // Clamp single-day biological shift within realistic physiological limits
    netStep = Math.max(-2.6, Math.min(3.2, netStep));
    // Prevent unintended overshoot past target when moving toward target
    if (
      activeDir === 'advance' &&
      netStep < 0 &&
      cumulativeShift + netStep < activeTargetShift &&
      deviationAdjustmentHours <= 0
    ) {
      netStep = activeTargetShift - cumulativeShift;
    } else if (
      activeDir === 'delay' &&
      netStep > 0 &&
      cumulativeShift + netStep > activeTargetShift &&
      deviationAdjustmentHours >= 0
    ) {
      netStep = activeTargetShift - cumulativeShift;
    }

    const actualDailyShift = Number(netStep.toFixed(2));
    cumulativeShift = Number((cumulativeShift + actualDailyShift).toFixed(2));

    const remainingAfter = Number((activeTargetShift - cumulativeShift).toFixed(2));
    const totalMag = Math.abs(targetSignedShift);
    const adaptationPercent =
      direction.isZeroShift
        ? 100
        : direction.chosenDirection === 'stay-home'
          ? Math.max(0, Math.min(100, Math.round(100 - Math.abs(cumulativeShift) * 18)))
          : totalMag < 0.25
            ? 100
            : Math.max(
                0,
                Math.min(100, Math.round((1 - Math.abs(remainingAfter) / totalMag) * 100)),
              );

    if (!adaptedReached && !spec.isAfterReturnArrival && adaptationPercent >= 90) {
      daysToAdapt = Math.max(1, d - preShiftDays + 1);
      adaptedReached = true;
    }

    // Continuous UTC epoch CBTmin for this cycle (strictly monotonic — zero 24h jumps!)
    const cycleCbtMinMs = day0CbtMinMs + cycleIndex * DAY_MS + hoursToMs(cumulativeShift);

    // Per-day DST-aware timezone offsets
    const originOffsetHours = getTimeZoneOffsetMinutes(dayMidMs, origin.timeZone) / 60;
    const destOffsetHours = getTimeZoneOffsetMinutes(dayMidMs, destination.timeZone) / 60;

    const cbtMinUtcHour = getFractionalHourInZone(cycleCbtMinMs, 'UTC');
    const cbtMinOriginHour = normalizeHour(cbtMinUtcHour + originOffsetHours);
    const cbtMinDestHour = normalizeHour(cbtMinUtcHour + destOffsetHours);
    // Consistent baseline DLMO-to-CBTmin phase angle across all sleep durations
    const dlmoDestHour = normalizeHour(cbtMinDestHour - baseline.dlmoToCbtMinGapHours);
    const targetCbtMinDest = baseline.cbtMinOriginHour;

    // Human-readable day title & subtitle
    let title: string;
    let subtitle: string;
    if (spec.isPreShift) {
      title =
        spec.preShiftDaysRemaining === 1
          ? '1 Day Before Departure'
          : `${spec.preShiftDaysRemaining} Days Before Departure`;
      subtitle =
        direction.chosenDirection === 'stay-home'
          ? `Lock home rhythm in ${origin.city}`
          : `Pre-shift ${direction.chosenDirection === 'advance' ? 'earlier' : 'later'} in ${origin.city}`;
    } else if (spec.isDepartureDay) {
      title = 'Departure Day';
      subtitle = `${origin.iata} → ${destination.iata} · Begin transition`;
    } else if (spec.isArrivalDay) {
      title = `Arrival in ${destination.city}`;
      subtitle = direction.isZeroShift
        ? `Same timezone as ${origin.city}`
        : direction.chosenDirection === 'stay-home'
          ? `Shield clock · Stay on ${origin.city} time`
          : `Anchor peripheral clocks & light`;
    } else if (isReturnDay && !spec.isAfterReturnArrival) {
      title = 'Return Flight Day';
      subtitle = `Returning to ${origin.city}`;
    } else if (spec.isAfterReturnArrival) {
      title = spec.destDayNumber === 0 ? `Return Arrival in ${origin.city}` : `Back in ${origin.city}`;
      subtitle =
        adaptationPercent >= 90
          ? 'Baseline rhythm restored'
          : `Re-anchoring to ${origin.city} · ${Math.abs(remainingAfter).toFixed(1)}h remaining`;
    } else {
      title = `Day ${spec.destDayNumber} in ${destination.city}`;
      subtitle =
        adaptationPercent >= 90
          ? 'Synchronized with local rhythm'
          : `${adaptationPercent}% adapted · ${Math.abs(remainingAfter).toFixed(1)}h remaining`;
    }

    const phase: PhasePoint = {
      dayIndex: d,
      dateLabel: spec.dateStr,
      dayLabel: formatPrettyDate(dayMidMs, spec.contextTimeZone),
      isPreShift: spec.isPreShift,
      isTravelDay,
      isReturnDay,
      activeDirection: activeDir,
      cbtMinUtcHour,
      cbtMinDestHour,
      cbtMinOriginHour,
      dlmoDestHour,
      targetCbtMinDestHour: targetCbtMinDest,
      remainingShiftHours: remainingAfter,
      dailyShiftHours: actualDailyShift,
      adaptationPercent,
      contextTimeZone: spec.contextTimeZone,
      deviationAdjustmentHours,
      cumulativeDeviationHours,
    };

    // Determine which flights have their primary cue emitted on this day (deduplicated!)
    const flightsToEmitOnDay = flightsOnDayResolved.filter((fl) => {
      if (emittedFlightLegIds.has(fl.leg.id)) return false;
      const depDateInContext = formatDateInZone(fl.depMs, spec.contextTimeZone);
      if (depDateInContext === spec.dateStr || fl.depMs < dayStartMs) {
        emittedFlightLegIds.add(fl.leg.id);
        return true;
      }
      return false;
    });

    const dayCues = buildDayCues({
      dayIndex: d,
      spec,
      cycleCbtMinMs,
      outboundArrivalMs,
      isDaytimeSameCycleArrival,
      activeDir,
      isZeroShift: direction.isZeroShift,
      remainingAfter,
      profile,
      baseline,
      origin,
      destination,
      isTravelDay,
      flights: resolvedLegs,
      flightsToEmitOnDay,
      adaptationPercent,
    });

    days.push({
      dayIndex: d,
      dateStr: spec.dateStr,
      title,
      subtitle,
      contextTimeZone: spec.contextTimeZone,
      contextCity: spec.contextCity,
      phase,
      cues: dayCues,
      flightsOnDay: flightsOnDayResolved.map((f) => f.leg),
    });

    for (const cue of dayCues) {
      if (!allCuesMap.has(cue.id)) {
        allCuesMap.set(cue.id, cue);
      }
    }
  }

  // If deviations pushed full adaptation beyond simulated days, compute realistic total days
  if (!adaptedReached && !direction.isZeroShift) {
    const lastOutboundDay =
      [...days].reverse().find((day) => !day.phase.isReturnDay) ?? days[days.length - 1];
    const rem = Math.abs(lastOutboundDay?.phase.remainingShiftHours ?? 0);
    const rate = direction.chosenDirection === 'advance' ? advanceRate : delayRate;
    const simulatedPostDepDays = Math.max(1, (lastOutboundDay?.dayIndex ?? 0) - preShiftDays + 1);
    daysToAdapt = simulatedPostDepDays + Math.ceil(rem / Math.max(0.5, rate));
  }

  const unassistedDays = Math.max(1, Math.min(direction.advanceHours, direction.delayHours));
  const protocolEfficiency = direction.isZeroShift
    ? 0
    : direction.chosenDirection === 'stay-home'
      ? 72
      : Math.min(
          84,
          Math.max(
            35,
            Math.round(
              ((unassistedDays - Math.max(1, daysToAdapt - preShiftDays * 0.7)) /
                Math.max(unassistedDays, 1)) *
                100 +
                28,
            ),
          ),
        );

  const allCues = Array.from(allCuesMap.values()).sort(
    (a, b) => a.startMs - b.startMs || a.priority - b.priority,
  );

  return {
    trip,
    profile,
    originAirport: origin,
    destinationAirport: destination,
    direction,
    days,
    allCues,
    baseline,
    daysToAdapt,
    estimatedSymptomReductionPct: protocolEfficiency,
    deviations,
    scheduleWarnings,
  };
}

interface BuildDayCuesParams {
  dayIndex: number;
  spec: DaySpec;
  cycleCbtMinMs: number;
  outboundArrivalMs: number;
  isDaytimeSameCycleArrival: boolean;
  activeDir: ShiftDirection;
  isZeroShift: boolean;
  remainingAfter: number;
  profile: UserProfile;
  baseline: BaselineMarkers;
  origin: Airport;
  destination: Airport;
  isTravelDay: boolean;
  flights: ResolvedLeg[];
  flightsToEmitOnDay: ResolvedLeg[];
  adaptationPercent: number;
}

function buildDayCues(p: BuildDayCuesParams): CircadianCue[] {
  const cues: CircadianCue[] = [];
  const {
    dayIndex,
    spec,
    cycleCbtMinMs,
    outboundArrivalMs,
    isDaytimeSameCycleArrival,
    activeDir,
    isZeroShift,
    remainingAfter,
    profile,
    baseline,
    origin,
    destination,
    isTravelDay,
    flights,
    flightsToEmitOnDay,
    adaptationPercent,
  } = p;

  const { contextTimeZone, inDestinationContext, isArrivalDay, isDepartureDay, sharesCycleWithPrev } =
    spec;

  const sleepDur = baseline.sleepDurationHours;
  const needsShift = !isZeroShift && Math.abs(remainingAfter) >= 0.45 && activeDir !== 'stay-home';

  // Continuous UTC anchor points for this biological wake-sleep cycle:
  // wakeMs is ALWAYS strictly before nextSleepStartMs (exactly 24 - sleepDur hours apart).
  const wakeOffsetFromCbt =
    activeDir === 'advance' && needsShift
      ? 2.0
      : activeDir === 'delay' && needsShift
        ? 3.0
        : 2.5;

  const wakeMs = cycleCbtMinMs + hoursToMs(wakeOffsetFromCbt);
  const nextSleepStartMs = wakeMs + hoursToMs(24 - sleepDur);
  const nextSleepEndMs = nextSleepStartMs + hoursToMs(sleepDur);

  const cbtMinContextHour = getFractionalHourInZone(cycleCbtMinMs, contextTimeZone);

  // When Departure Day and Arrival Day share a daytime same-cycle flight (e.g. ZRH->SFO, SFO->NRT):
  // - Departure Day owns morning/pre-landing cues + Flight cue
  // - Arrival Day owns post-landing evening/sleep cues so nothing duplicates!
  const emitMorningPhase = !sharesCycleWithPrev;
  const emitEveningPhase = !(isDepartureDay && isDaytimeSameCycleArrival);

  // 1. Flight cues (deduplicated: emitted once per leg)
  for (const fl of flightsToEmitOnDay) {
    const depStr = formatFractionalHour(getFractionalHourInZone(fl.depMs, fl.from.timeZone));
    const arrStr = formatFractionalHour(getFractionalHourInZone(fl.arrMs, fl.to.timeZone));
    const carrierInfo = [fl.leg.airline, fl.leg.aircraft].filter(Boolean).join(' · ');
    const flightHours = ((fl.arrMs - fl.depMs) / HOUR_MS).toFixed(1).replace(/\.0$/, '');
    cues.push({
      id: `flight-${fl.leg.id}`,
      dayIndex,
      category: 'flight',
      title: `${fl.from.iata} → ${fl.to.iata}${fl.leg.flightNumber ? ` (${fl.leg.flightNumber})` : ''}`,
      shortLabel: fl.leg.flightNumber ? fl.leg.flightNumber : `Flight ${fl.from.iata}→${fl.to.iata}`,
      startMs: fl.depMs,
      endMs: fl.arrMs,
      guidance: `${carrierInfo ? `${carrierInfo} · ` : ''}Departs ${fl.from.city} ${depStr} · Arrives ${fl.to.city} ${arrStr}. Switch watch to ${fl.to.city} time at boarding, hydrate well, and avoid alcohol (fragments REM sleep).`,
      scienceNote:
        'Cabin pressure (~6,000–8,000 ft equivalent) and low humidity increase dehydration and fatigue; strictly follow in-flight light & fasting windows.',
      intensity: `${flightHours}h flight`,
      inFlight: true,
      contextTimeZone,
      priority: 1,
    });
  }

  // 2. Core Sleep Window (evening/night of this cycle)
  if (emitEveningPhase) {
    const inFlight = overlapsAnyFlight(nextSleepStartMs, nextSleepEndMs, flights);
    cues.push({
      id: `d${dayIndex}-sleep`,
      dayIndex,
      category: 'sleep',
      title: inFlight ? 'In-Flight Sleep Window' : 'Target Core Sleep',
      shortLabel: 'Sleep',
      startMs: nextSleepStartMs,
      endMs: nextSleepEndMs,
      guidance: inFlight
        ? 'Use a contoured blackout eye mask, earplugs/ANC headphones, and recline during this window. Decline cabin snacks.'
        : `Aim for ${sleepDur.toFixed(1)}h of cool, dark sleep (18–19°C / 65–67°F). Keep screens dim before bed.`,
      scienceNote: `Centered around your estimated CBTmin (${formatFractionalHour(cbtMinContextHour)} local) to consolidate slow-wave and REM sleep without fighting your circadian wake drive.`,
      intensity: `${sleepDur.toFixed(1)}h`,
      inFlight,
      contextTimeZone,
      priority: 1,
    });
  }

  // 3. Bright Light Seeking & Light Avoidance (The primary zeitgeber!)
  if (activeDir === 'advance' && needsShift) {
    if (emitMorningPhase) {
      const lStartMs = wakeMs;
      const lEndMs = wakeMs + hoursToMs(3.5);
      const lInFlight = overlapsAnyFlight(lStartMs, lEndMs, flights);
      cues.push({
        id: `d${dayIndex}-seek-light`,
        dayIndex,
        category: 'seek-light',
        title: 'Seek Bright Light (Phase Advance)',
        shortLabel: 'Seek Light',
        startMs: lStartMs,
        endMs: lEndMs,
        guidance: lInFlight
          ? 'Open the window shade if daylight is outside, or use bright cabin reading light / light-therapy glasses.'
          : 'Get outdoors into natural daylight without sunglasses for at least 30–60 min, or use a 10,000-lux light lamp.',
        scienceNote: `Timed immediately after your CBTmin (${formatFractionalHour(cbtMinContextHour)}), hitting the peak phase-advance lobe of the human light PRC to pull your clock earlier.`,
        intensity: '2,500–10,000 lux',
        inFlight: lInFlight,
        contextTimeZone,
        priority: 1,
      });
    }

    if (emitEveningPhase) {
      const aStartMs = nextSleepStartMs - hoursToMs(3.5);
      const aEndMs = nextSleepStartMs;
      const aInFlight = overlapsAnyFlight(aStartMs, aEndMs, flights);
      cues.push({
        id: `d${dayIndex}-avoid-light`,
        dayIndex,
        category: 'avoid-light',
        title: 'Avoid Bright Light (Evening Shield)',
        shortLabel: 'Avoid Light',
        startMs: aStartMs,
        endMs: aEndMs,
        guidance: aInFlight
          ? 'Lower the window shade, dim seatback screens, and wear amber blue-blocking glasses.'
          : 'Dim indoor lights (<50 lux), wear amber glasses if outdoors, and switch devices to warm night mode.',
        scienceNote:
          'Light exposure during your biological evening triggers melanopsin suppression of endogenous melatonin and delays your clock in the wrong direction.',
        intensity: '< 50 lux · Amber glasses',
        inFlight: aInFlight,
        contextTimeZone,
        priority: 1,
      });
    }
  } else if (activeDir === 'delay' && needsShift) {
    if (emitMorningPhase) {
      const aStartMs = wakeMs;
      const aEndMs = wakeMs + hoursToMs(3.5);
      const aInFlight = overlapsAnyFlight(aStartMs, aEndMs, flights);
      cues.push({
        id: `d${dayIndex}-avoid-light`,
        dayIndex,
        category: 'avoid-light',
        title: 'Avoid Bright Light (Morning Shield)',
        shortLabel: 'Avoid Light',
        startMs: aStartMs,
        endMs: aEndMs,
        guidance: aInFlight
          ? 'Keep window shade closed and wear dark sunglasses if stepping into a bright airport terminal.'
          : 'Wear dark wrap-around sunglasses if going outside and stay in dim indoor lighting until this window ends.',
        scienceNote: `Your CBTmin is near ${formatFractionalHour(cbtMinContextHour)} — bright morning light right now would phase-advance you backwards against your westward delay.`,
        intensity: '< 50 lux · Sunglasses',
        inFlight: aInFlight,
        contextTimeZone,
        priority: 1,
      });
    }

    if (emitEveningPhase) {
      const lStartMs = nextSleepStartMs - hoursToMs(3.5);
      const lEndMs = nextSleepStartMs - hoursToMs(0.5);
      const lInFlight = overlapsAnyFlight(lStartMs, lEndMs, flights);
      cues.push({
        id: `d${dayIndex}-seek-light`,
        dayIndex,
        category: 'seek-light',
        title: 'Seek Bright Light (Phase Delay)',
        shortLabel: 'Seek Light',
        startMs: lStartMs,
        endMs: lEndMs,
        guidance: lInFlight
          ? 'Keep overhead reading light on and stay visually engaged in a bright cabin.'
          : 'Stay in bright indoor lighting or late afternoon sunlight to push your biological evening later.',
        scienceNote:
          'Evening bright light prior to CBTmin activates the delay region of the human PRC, shifting your rhythm later by up to ~2 hours/day.',
        intensity: '1,000–10,000 lux',
        inFlight: lInFlight,
        contextTimeZone,
        priority: 1,
      });
    }
  } else {
    if (emitMorningPhase) {
      const lStartMs = wakeMs + hoursToMs(0.5);
      const lEndMs = wakeMs + hoursToMs(3.0);
      cues.push({
        id: `d${dayIndex}-seek-light`,
        dayIndex,
        category: 'seek-light',
        title: directionLabelForMaintenance(
          activeDir,
          isZeroShift,
          adaptationPercent,
          origin.city,
          destination.city,
        ),
        shortLabel: 'Anchor Light',
        startMs: lStartMs,
        endMs: lEndMs,
        guidance:
          !isZeroShift && activeDir === 'stay-home' && inDestinationContext
            ? `Seek bright light during ${origin.city} morning/daytime to keep your clock anchored at home.`
            : 'Get 30–45 minutes of crisp morning outdoor sunlight to lock in your circadian rhythm.',
        scienceNote:
          'Consistent morning daylight reinforces SCN entrainment and boosts daytime cortisol alertness.',
        intensity: 'Outdoor daylight',
        inFlight: overlapsAnyFlight(lStartMs, lEndMs, flights),
        contextTimeZone,
        priority: 2,
      });
    }

    if (emitEveningPhase && !isZeroShift && activeDir === 'stay-home' && inDestinationContext) {
      const aStartMs = nextSleepStartMs - hoursToMs(3.0);
      const aEndMs = nextSleepStartMs;
      cues.push({
        id: `d${dayIndex}-avoid-light`,
        dayIndex,
        category: 'avoid-light',
        title: `Shield Clock (Stay on ${origin.city} Time)`,
        shortLabel: 'Avoid Light',
        startMs: aStartMs,
        endMs: aEndMs,
        guidance: `Wear dark sunglasses if outdoors in ${destination.city} during your ${origin.city} biological evening.`,
        scienceNote:
          'Preventing light during your home-time biological evening stops your SCN from drifting toward the destination timezone on a short trip.',
        intensity: 'Dark sunglasses',
        inFlight: overlapsAnyFlight(aStartMs, aEndMs, flights),
        contextTimeZone,
        priority: 1,
      });
    }
  }

  // 4. Melatonin (Optional chronobiotic)
  if (emitEveningPhase && profile.useMelatonin && (needsShift || (isArrivalDay && !isZeroShift))) {
    const isAdvance = activeDir === 'advance';
    const melMs = nextSleepStartMs - hoursToMs(isAdvance ? 2.0 : 0.75);
    const melInFlight = overlapsAnyFlight(melMs, melMs + 15 * 60_000, flights);

    cues.push({
      id: `d${dayIndex}-melatonin`,
      dayIndex,
      category: 'melatonin',
      title: isAdvance
        ? `Take ${profile.melatoninDoseMg} mg Melatonin (Advance Pulse)`
        : `Take ${profile.melatoninDoseMg} mg Melatonin (Sleep Anchor)`,
      shortLabel: `Melatonin ${profile.melatoninDoseMg}mg`,
      startMs: melMs,
      endMs: melMs + 15 * 60_000,
      isPointEvent: true,
      guidance: isAdvance
        ? `Take ${profile.melatoninDoseMg} mg immediate-release melatonin 2h before target bedtime. Avoid driving if you feel drowsy.`
        : `Take ${profile.melatoninDoseMg} mg melatonin 45 min before target sleep to ease sleep onset in the new zone.`,
      scienceNote:
        profile.melatoninDoseMg <= 1
          ? 'Low physiological doses (0.5–1 mg) bind MT1/MT2 receptors to shift the circadian clock just as effectively as 3–5 mg, with minimal next-day grogginess (Burgess et al.).'
          : 'Higher doses (3 mg) add a stronger soporific effect for sleep initiation; consider 0.5 mg if you notice morning grogginess.',
      intensity: `${profile.melatoninDoseMg} mg`,
      inFlight: melInFlight,
      contextTimeZone,
      priority: 2,
    });
  }

  // 5. Caffeine Window & Cutoff
  if (profile.useCaffeine) {
    const cafStartMs = wakeMs + hoursToMs(1.0);
    const cafCutoffMs = nextSleepStartMs - hoursToMs(profile.caffeineCutoffHours);

    if (emitMorningPhase && cafCutoffMs > cafStartMs + hoursToMs(0.75)) {
      cues.push({
        id: `d${dayIndex}-caffeine-window`,
        dayIndex,
        category: 'caffeine-window',
        title: 'Strategic Caffeine Window',
        shortLabel: 'Caffeine OK',
        startMs: cafStartMs,
        endMs: cafCutoffMs,
        guidance:
          'Use moderate caffeine (75–150 mg) early in this window to stay alert through daytime troughs. Avoid energy drinks late in the window.',
        scienceNote:
          'Delaying first caffeine ~60 min after waking respects your natural cortisol awakening response while blocking adenosine receptors during biological low points.',
        intensity: '75–150 mg max',
        inFlight: overlapsAnyFlight(cafStartMs, cafCutoffMs, flights),
        contextTimeZone,
        priority: 3,
      });
    }

    if (emitEveningPhase) {
      cues.push({
        id: `d${dayIndex}-caffeine-cutoff`,
        dayIndex,
        category: 'caffeine-cutoff',
        title: 'Caffeine Cutoff',
        shortLabel: 'No Caffeine',
        startMs: cafCutoffMs,
        endMs: cafCutoffMs + 15 * 60_000,
        isPointEvent: true,
        guidance: `Switch to water, herbal tea, or decaf starting now — ${profile.caffeineCutoffHours} hours before target sleep.`,
        scienceNote: `Caffeine has a ~5-hour plasma half-life; stopping ${profile.caffeineCutoffHours}h before bedtime preserves deep slow-wave sleep architecture.`,
        intensity: `${profile.caffeineCutoffHours}h before bed`,
        inFlight: overlapsAnyFlight(cafCutoffMs, cafCutoffMs + 15 * 60_000, flights),
        contextTimeZone,
        priority: 2,
      });
    }
  }

  // 6. Strategic Naps (on travel, arrival, or high-shift days)
  if (
    emitMorningPhase &&
    profile.useNaps &&
    !isZeroShift &&
    (isTravelDay || isArrivalDay || Math.abs(remainingAfter) >= 2.5)
  ) {
    const napStartMs = wakeMs + hoursToMs(6.25);
    const napDurMs = hoursToMs(isTravelDay ? 0.42 : 0.35);
    const napEndMs = napStartMs + napDurMs;

    if (nextSleepStartMs - napEndMs >= hoursToMs(5.5)) {
      cues.push({
        id: `d${dayIndex}-nap`,
        dayIndex,
        category: 'nap',
        title: isTravelDay ? 'Travel Recovery Nap' : 'Strategic Power Nap',
        shortLabel: 'Power Nap',
        startMs: napStartMs,
        endMs: napEndMs,
        guidance:
          'Keep strictly to 20–25 minutes (set an alarm). Avoid napping longer so you wake before deep slow-wave sleep inertia.',
        scienceNote:
          'Timed during the natural mid-day alertness trough and well outside the evening wake-maintenance zone so tonight’s sleep drive stays intact.',
        intensity: '20–25 min',
        inFlight: overlapsAnyFlight(napStartMs, napEndMs, flights),
        contextTimeZone,
        priority: 3,
      });
    }
  }

  // 7. Meal Timing / Peripheral Clock Fasting-Feasting
  if (profile.useMealTiming) {
    // Anchor meal: never schedule destination breakfast before landing on arrival day,
    // and keep outside core sleep!
    let mealAnchorStartMs: number;
    let mealTitle: string;

    if (isArrivalDay && !isZeroShift) {
      const targetDestBreakfastMs = zonedDateAndHourToUtcMs(
        spec.dateStr,
        normalizeHour(profile.habitualWakeHour + 0.75),
        destination.timeZone,
      );
      if (outboundArrivalMs <= targetDestBreakfastMs) {
        mealAnchorStartMs = targetDestBreakfastMs;
        mealTitle = 'Destination Breakfast Anchor';
      } else {
        // Landed afternoon/evening: only schedule post-landing meal if there is room before sleep
        const earliestPostLandingMs = outboundArrivalMs + hoursToMs(0.5);
        const latestPreSleepMs = nextSleepStartMs - hoursToMs(1.25);
        if (earliestPostLandingMs <= latestPreSleepMs) {
          mealAnchorStartMs = Math.min(outboundArrivalMs + hoursToMs(0.75), latestPreSleepMs);
          mealTitle = 'Post-Landing Meal Anchor';
        } else {
          mealAnchorStartMs = -1;
          mealTitle = '';
        }
      }
    } else if (emitMorningPhase) {
      mealAnchorStartMs = wakeMs + hoursToMs(0.75);
      mealTitle = 'Circadian Breakfast Anchor';
    } else {
      mealAnchorStartMs = -1;
      mealTitle = '';
    }

    if (mealAnchorStartMs > 0) {
      const bEndMs = mealAnchorStartMs + 45 * 60_000;
      const bInFlight = overlapsAnyFlight(mealAnchorStartMs, bEndMs, flights);
      cues.push({
        id: `d${dayIndex}-meal-anchor`,
        dayIndex,
        category: 'meal-anchor',
        title: mealTitle,
        shortLabel: 'Meal Anchor',
        startMs: mealAnchorStartMs,
        endMs: bEndMs,
        guidance:
          'Eat a protein-rich, balanced meal right at this anchor time (eggs, yogurt, nuts, whole grains) to reset gut and liver clocks.',
        scienceNote:
          'Food-entrainable oscillators in the liver and digestive tract shift rapidly to your first post-fast meal, accelerating full-body synchronization (Fuller et al.).',
        intensity: 'High-protein meal',
        inFlight: bInFlight,
        contextTimeZone,
        priority: 2,
      });
    }

    // Overnight metabolic fast bounded cleanly to tomorrow's wake + 0.75h (never overlaps tomorrow's breakfast!)
    if (emitEveningPhase && !isZeroShift && (isTravelDay || isArrivalDay || needsShift)) {
      const fStartMs = nextSleepStartMs - hoursToMs(3.0);
      const nextMorningAnchorMs = nextSleepEndMs + hoursToMs(0.75);
      const fEndMs = Math.max(fStartMs + hoursToMs(10), nextMorningAnchorMs);
      const fastHours = Math.round((fEndMs - fStartMs) / HOUR_MS);
      const fInFlight = overlapsAnyFlight(fStartMs, fEndMs, flights);

      cues.push({
        id: `d${dayIndex}-meal-fast`,
        dayIndex,
        category: 'meal-fast',
        title: fInFlight ? 'In-Flight Fasting Window' : 'Overnight Metabolic Fast',
        shortLabel: 'Fast Window',
        startMs: fStartMs,
        endMs: fEndMs,
        guidance: fInFlight
          ? 'Skip late cabin meals and stick to water, sparkling water, or herbal tea until your destination meal anchor.'
          : 'Finish dinner before this window begins; water and non-caloric herbal tea only overnight.',
        scienceNote: `A ${fastHours}-hour fast amplifies the phase-resetting signal of tomorrow's breakfast and prevents insulin spikes during biological night.`,
        intensity: `${fastHours}h fast`,
        inFlight: fInFlight,
        contextTimeZone,
        priority: 3,
      });
    }
  }

  // 8. Exercise Timing (Human Exercise PRC — Youngstedt et al. 2019)
  if (profile.useExercise) {
    const isDelayShift = activeDir === 'delay' && needsShift;
    const shouldEmit = isDelayShift ? emitEveningPhase : emitMorningPhase;

    if (shouldEmit) {
      const eStartMs = isDelayShift
        ? nextSleepStartMs - hoursToMs(4.5)
        : wakeMs + hoursToMs(2.0);
      const eEndMs = eStartMs + hoursToMs(1.0);
      const eInFlight = overlapsAnyFlight(eStartMs, eEndMs, flights);

      if (!eInFlight && (!sharesCycleWithPrev || eStartMs >= outboundArrivalMs)) {
        cues.push({
          id: `d${dayIndex}-exercise`,
          dayIndex,
          category: 'exercise',
          title: isDelayShift
            ? 'Evening Movement (Delay Boost)'
            : 'Morning Aerobic Movement (Advance Boost)',
          shortLabel: 'Exercise',
          startMs: eStartMs,
          endMs: eEndMs,
          guidance: isDelayShift
            ? '30–45 min brisk walk, jog, or gym session. Finish at least 3.5h before sleep so core temperature can cool down.'
            : '30–45 min outdoor walk, run, or cycling — combines morning exercise PRC with natural daylight for a dual zeitgeber effect.',
          scienceNote:
            'Youngstedt et al. (2019) demonstrated a clear human exercise PRC: morning/early-afternoon exercise advances phase, whereas evening exercise (7–10 PM biological) delays phase.',
          intensity: '30–45 min moderate',
          inFlight: false,
          contextTimeZone,
          priority: 3,
        });
      }
    }
  }

  cues.sort((a, b) => a.startMs - b.startMs || a.priority - b.priority);
  return cues;
}

function directionLabelForMaintenance(
  activeDir: ShiftDirection,
  isZeroShift: boolean,
  adaptationPercent: number,
  originCity: string,
  destCity: string,
): string {
  if (isZeroShift) {
    return 'Morning Daylight Anchor';
  }
  if (activeDir === 'stay-home') {
    return `Anchor Light (${originCity} Rhythm)`;
  }
  if (adaptationPercent >= 90) {
    return `Morning Anchor Light (${destCity})`;
  }
  return 'Morning Daylight Anchor';
}

const PHYSIOLOGICAL_RANK: Record<CueCategory, number> = {
  sleep: 0,
  'avoid-light': 1,
  'seek-light': 2,
  melatonin: 3,
  nap: 4,
  'meal-anchor': 5,
  exercise: 6,
  'caffeine-cutoff': 7,
  flight: 8,
  'caffeine-window': 9,
  'meal-fast': 10,
};

/**
 * Determine the current active cue, next cue, and circadian UI atmosphere at a given timestamp.
 * Prioritizes physiological cues (sleep/light) over flight blocks so atmosphere and primary cue match.
 */
export function getLiveCircadianState(
  plan: ProtocolPlan,
  nowMs: number,
): {
  atmosphere: CircadianAtmosphere;
  activeCues: CircadianCue[];
  primaryCue: CircadianCue | null;
  nextCue: CircadianCue | null;
  activeDayIndex: number;
} {
  const activeCues = plan.allCues.filter((c) => nowMs >= c.startMs && nowMs <= c.endMs);
  activeCues.sort(
    (a, b) =>
      (PHYSIOLOGICAL_RANK[a.category] ?? 99) - (PHYSIOLOGICAL_RANK[b.category] ?? 99) ||
      a.startMs - b.startMs,
  );

  const primaryCue = activeCues[0] ?? null;
  const nextCue = plan.allCues.find((c) => c.startMs > nowMs) ?? null;

  // Determine active day index closest to nowMs
  let activeDayIndex = 0;
  if (primaryCue) {
    activeDayIndex = primaryCue.dayIndex;
  } else {
    for (const day of plan.days) {
      const firstCue = day.cues[0];
      if (firstCue && firstCue.startMs <= nowMs + 6 * HOUR_MS) {
        activeDayIndex = day.dayIndex;
      }
    }
  }

  let atmosphere: CircadianAtmosphere = 'amber';
  if (activeCues.some((c) => c.category === 'sleep')) {
    atmosphere = 'night';
  } else if (activeCues.some((c) => c.category === 'avoid-light' || c.category === 'melatonin')) {
    atmosphere = 'dusk';
  } else if (activeCues.some((c) => c.category === 'seek-light' || c.category === 'exercise')) {
    atmosphere = 'solar';
  } else {
    atmosphere = 'amber';
  }

  return {
    atmosphere,
    activeCues,
    primaryCue,
    nextCue,
    activeDayIndex,
  };
}

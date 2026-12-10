export type Chronotype = 'early' | 'moderate-early' | 'intermediate' | 'moderate-late' | 'late';

export type ShiftDirection = 'advance' | 'delay' | 'stay-home';

export type StrategyMode = 'auto' | 'advance' | 'delay' | 'stay-home';

export type CueCategory =
  | 'seek-light'
  | 'avoid-light'
  | 'sleep'
  | 'melatonin'
  | 'caffeine-window'
  | 'caffeine-cutoff'
  | 'nap'
  | 'meal-fast'
  | 'meal-anchor'
  | 'exercise'
  | 'flight';

export type CircadianAtmosphere = 'solar' | 'amber' | 'dusk' | 'night';

export type TimeDisplayMode = 'adaptive' | 'origin' | 'destination' | 'dual';

export interface Airport {
  iata: string;
  city: string;
  country: string;
  name: string;
  timeZone: string;
  lat: number;
  lon: number;
}

export interface UserProfile {
  /** Habitual bedtime in fractional hours (e.g. 23.0 = 11:00 PM) */
  habitualBedHour: number;
  /** Habitual wake time in fractional hours (e.g. 7.0 = 7:00 AM) */
  habitualWakeHour: number;
  chronotype: Chronotype;
  useMelatonin: boolean;
  /** Chronobiotic 0.5mg (recommended) or 1/3mg */
  melatoninDoseMg: 0.5 | 1 | 3;
  useCaffeine: boolean;
  /** Hours before sleep to stop caffeine (typically 8h) */
  caffeineCutoffHours: number;
  useNaps: boolean;
  useMealTiming: boolean;
  useExercise: boolean;
}

export interface FlightLeg {
  id: string;
  fromIata: string;
  toIata: string;
  /** Optional explicit IANA timezone resolved by live API for unlisted airports */
  fromTimeZone?: string;
  toTimeZone?: string;
  fromCity?: string;
  toCity?: string;
  /** ISO local wall-clock string "YYYY-MM-DDTHH:mm" in origin timezone */
  departureLocal: string;
  /** ISO local wall-clock string "YYYY-MM-DDTHH:mm" in destination timezone */
  arrivalLocal: string;
  flightNumber?: string;
  airline?: string;
  aircraft?: string;
  label?: string;
}

export interface TripConfig {
  id: string;
  name: string;
  legs: FlightLeg[];
  /** Number of days before first departure to begin pre-shifting (0..3) */
  preShiftDays: number;
  /** Strategy override or automatic optimal calculation */
  strategy: StrategyMode;
  createdAtIso: string;
}

export type DeviationType =
  | 'missed-light'
  | 'unexpected-light'
  | 'slept-later'
  | 'slept-earlier'
  | 'skipped-melatonin';

export interface DeviationLog {
  id: string;
  dayIndex: number;
  type: DeviationType;
  /** Magnitude in hours (e.g. 1.5h later sleep or 1h unexpected light) */
  hours: number;
  note?: string;
  timestampIso: string;
}

export interface CircadianCue {
  id: string;
  dayIndex: number;
  category: CueCategory;
  title: string;
  shortLabel: string;
  /** Start instant in UTC epoch ms */
  startMs: number;
  /** End instant in UTC epoch ms */
  endMs: number;
  /** Whether this cue is an instantaneous action/threshold */
  isPointEvent?: boolean;
  /** Actionable guidance for the traveler */
  guidance: string;
  /** Chronobiology rationale ("Why this timing?") */
  scienceNote: string;
  /** Intensity / target metadata (e.g. "2,500–10,000 lux", "0.5 mg", "20 min") */
  intensity?: string;
  /** True if this cue overlaps an active flight */
  inFlight?: boolean;
  /** Active timezone context for adaptive display */
  contextTimeZone: string;
  /** Priority for ordering & highlighting (1 = highest) */
  priority: 1 | 2 | 3;
}

export interface PhasePoint {
  dayIndex: number;
  /** Calendar date YYYY-MM-DD in the active context timezone */
  dateLabel: string;
  dayLabel: string;
  isPreShift: boolean;
  isTravelDay: boolean;
  isReturnDay: boolean;
  /** Active shift direction for this day (accounts for return leg) */
  activeDirection: ShiftDirection;
  /** Estimated CBTmin in UTC fractional hours (0..24) */
  cbtMinUtcHour: number;
  /** Estimated CBTmin expressed in destination local fractional hours (0..24) */
  cbtMinDestHour: number;
  /** Estimated CBTmin expressed in origin local fractional hours (0..24) */
  cbtMinOriginHour: number;
  /** Estimated DLMO expressed in destination local fractional hours (0..24) */
  dlmoDestHour: number;
  /** Target CBTmin in destination local fractional hours (0..24) */
  targetCbtMinDestHour: number;
  /** Remaining phase error in signed hours (0 = fully adapted) */
  remainingShiftHours: number;
  /** Daily circadian phase shift achieved on this day in signed hours */
  dailyShiftHours: number;
  /** Adaptation progress percentage (0..100) */
  adaptationPercent: number;
  /** Active context timezone for this day */
  contextTimeZone: string;
  /** Deviation adjustment applied on this day (in hours) */
  deviationAdjustmentHours: number;
  /** Cumulative deviation impact from day 0 through this day */
  cumulativeDeviationHours: number;
}

export interface DayPlan {
  dayIndex: number;
  dateStr: string;
  title: string;
  subtitle: string;
  contextTimeZone: string;
  contextCity: string;
  phase: PhasePoint;
  cues: CircadianCue[];
  flightsOnDay: FlightLeg[];
}

export interface DirectionAnalysis {
  rawEastwardDeltaHours: number;
  advanceHours: number;
  delayHours: number;
  estimatedAdvanceDays: number;
  estimatedDelayDays: number;
  recommendedDirection: ShiftDirection;
  chosenDirection: ShiftDirection;
  stayHomeRecommended: boolean;
  isZeroShift: boolean;
  tripDurationHours: number | null;
  rationale: string;
}

export interface ProtocolPlan {
  trip: TripConfig;
  profile: UserProfile;
  originAirport: Airport;
  destinationAirport: Airport;
  direction: DirectionAnalysis;
  days: DayPlan[];
  allCues: CircadianCue[];
  /** Baseline biological markers in origin local time */
  baseline: {
    dlmoOriginHour: number;
    cbtMinOriginHour: number;
    sleepDurationHours: number;
    dlmoToCbtMinGapHours: number;
  };
  /** Estimated total days to reach >=90% adaptation */
  daysToAdapt: number;
  /** Estimated jetlag reduction vs unassisted travel (percentage) */
  estimatedSymptomReductionPct: number;
  deviations: DeviationLog[];
  /** Non-fatal warnings (e.g., reversed leg timestamps, overlapping legs, unknown IATA) */
  scheduleWarnings: string[];
}

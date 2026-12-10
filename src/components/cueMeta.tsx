import type { ReactNode } from 'react';
import {
  Activity,
  Ban,
  CloudMoon,
  Coffee,
  EyeOff,
  Moon,
  Pill,
  Plane,
  Sun,
  Timer,
  Utensils,
} from 'lucide-react';
import {
  formatDuration,
  formatTimeInZone,
  getTimeZoneShortName,
} from '../engine/timezone';
import type {
  Airport,
  CircadianAtmosphere,
  CircadianCue,
  CueCategory,
  TimeDisplayMode,
} from '../engine/types';

export interface CueVisualMeta {
  color: string;
  label: string;
  group: 'light' | 'sleep' | 'melatonin' | 'caffeine' | 'meals' | 'exercise' | 'flight';
  atmosphere: CircadianAtmosphere;
  icon: (size?: number) => ReactNode;
}

export const CUE_META: Record<CueCategory, CueVisualMeta> = {
  'seek-light': {
    color: 'var(--cue-seek-light)',
    label: 'Bright Light',
    group: 'light',
    atmosphere: 'solar',
    icon: (size = 15) => <Sun size={size} />,
  },
  'avoid-light': {
    color: 'var(--cue-avoid-light)',
    label: 'Avoid Light',
    group: 'light',
    atmosphere: 'dusk',
    icon: (size = 15) => <EyeOff size={size} />,
  },
  sleep: {
    color: 'var(--cue-sleep)',
    label: 'Core Sleep',
    group: 'sleep',
    atmosphere: 'night',
    icon: (size = 15) => <Moon size={size} />,
  },
  melatonin: {
    color: 'var(--cue-melatonin)',
    label: 'Melatonin',
    group: 'melatonin',
    atmosphere: 'dusk',
    icon: (size = 15) => <Pill size={size} />,
  },
  'caffeine-window': {
    color: 'var(--cue-caffeine)',
    label: 'Caffeine OK',
    group: 'caffeine',
    atmosphere: 'solar',
    icon: (size = 15) => <Coffee size={size} />,
  },
  'caffeine-cutoff': {
    color: 'var(--cue-caffeine-cutoff)',
    label: 'No Caffeine',
    group: 'caffeine',
    atmosphere: 'amber',
    icon: (size = 15) => <Ban size={size} />,
  },
  nap: {
    color: 'var(--cue-nap)',
    label: 'Power Nap',
    group: 'sleep',
    atmosphere: 'night',
    icon: (size = 15) => <CloudMoon size={size} />,
  },
  'meal-anchor': {
    color: 'var(--cue-meal)',
    label: 'Meal Anchor',
    group: 'meals',
    atmosphere: 'solar',
    icon: (size = 15) => <Utensils size={size} />,
  },
  'meal-fast': {
    color: 'var(--cue-fast)',
    label: 'Fasting',
    group: 'meals',
    atmosphere: 'amber',
    icon: (size = 15) => <Timer size={size} />,
  },
  exercise: {
    color: 'var(--cue-exercise)',
    label: 'Exercise',
    group: 'exercise',
    atmosphere: 'solar',
    icon: (size = 15) => <Activity size={size} />,
  },
  flight: {
    color: 'var(--cue-flight)',
    label: 'Flight',
    group: 'flight',
    atmosphere: 'amber',
    icon: (size = 15) => <Plane size={size} />,
  },
};

export function formatCueRangeInZone(
  cue: CircadianCue,
  timeZone: string,
  use24h: boolean,
): string {
  const start = formatTimeInZone(cue.startMs, timeZone, use24h);
  const tz = getTimeZoneShortName(cue.startMs, timeZone);
  if (cue.isPointEvent) {
    return `${start} ${tz}`;
  }
  const end = formatTimeInZone(cue.endMs, timeZone, use24h);
  return `${start} – ${end} ${tz}`;
}

export function formatCueTimestamps(
  cue: CircadianCue,
  mode: TimeDisplayMode,
  origin: Airport,
  destination: Airport,
  use24h: boolean,
): { primary: string; secondary: string | null } {
  if (mode === 'origin') {
    return {
      primary: formatCueRangeInZone(cue, origin.timeZone, use24h),
      secondary: cue.isPointEvent ? 'Point cue' : formatDuration(cue.endMs - cue.startMs),
    };
  }
  if (mode === 'destination') {
    return {
      primary: formatCueRangeInZone(cue, destination.timeZone, use24h),
      secondary: cue.isPointEvent ? 'Point cue' : formatDuration(cue.endMs - cue.startMs),
    };
  }
  if (mode === 'dual') {
    return {
      primary: `${origin.iata}: ${formatCueRangeInZone(cue, origin.timeZone, use24h)}`,
      secondary: `${destination.iata}: ${formatCueRangeInZone(cue, destination.timeZone, use24h)}`,
    };
  }

  // Adaptive mode: shows cue's active context timezone + alternate zone subtly
  const altZone =
    cue.contextTimeZone === origin.timeZone ? destination.timeZone : origin.timeZone;
  const altCode = cue.contextTimeZone === origin.timeZone ? destination.iata : origin.iata;

  return {
    primary: formatCueRangeInZone(cue, cue.contextTimeZone, use24h),
    secondary: `${altCode} ${formatTimeInZone(cue.startMs, altZone, use24h)}`,
  };
}

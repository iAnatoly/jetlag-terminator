import type { Airport, TripConfig, UserProfile } from '../engine/types';
import { addCalendarDays, formatDateInZone } from '../engine/timezone';

export const AIRPORTS: Airport[] = [
  { iata: 'SFO', city: 'San Francisco', country: 'USA', name: 'San Francisco Intl', timeZone: 'America/Los_Angeles', lat: 37.62, lon: -122.38 },
  { iata: 'LAX', city: 'Los Angeles', country: 'USA', name: 'Los Angeles Intl', timeZone: 'America/Los_Angeles', lat: 33.94, lon: -118.41 },
  { iata: 'SEA', city: 'Seattle', country: 'USA', name: 'Seattle-Tacoma Intl', timeZone: 'America/Los_Angeles', lat: 47.45, lon: -122.31 },
  { iata: 'DEN', city: 'Denver', country: 'USA', name: 'Denver Intl', timeZone: 'America/Denver', lat: 39.86, lon: -104.67 },
  { iata: 'ORD', city: 'Chicago', country: 'USA', name: "O'Hare Intl", timeZone: 'America/Chicago', lat: 41.98, lon: -87.90 },
  { iata: 'DFW', city: 'Dallas', country: 'USA', name: 'Dallas/Fort Worth Intl', timeZone: 'America/Chicago', lat: 32.90, lon: -97.04 },
  { iata: 'ATL', city: 'Atlanta', country: 'USA', name: 'Hartsfield-Jackson Intl', timeZone: 'America/New_York', lat: 33.64, lon: -84.43 },
  { iata: 'IAD', city: 'Washington, D.C.', country: 'USA', name: 'Dulles Intl', timeZone: 'America/New_York', lat: 38.95, lon: -77.46 },
  { iata: 'PHX', city: 'Phoenix', country: 'USA', name: 'Sky Harbor Intl', timeZone: 'America/Phoenix', lat: 33.44, lon: -112.01 },
  { iata: 'CLT', city: 'Charlotte', country: 'USA', name: 'Charlotte Douglas Intl', timeZone: 'America/New_York', lat: 35.21, lon: -80.94 },
  { iata: 'JFK', city: 'New York', country: 'USA', name: 'John F. Kennedy Intl', timeZone: 'America/New_York', lat: 40.64, lon: -73.78 },
  { iata: 'EWR', city: 'New York / Newark', country: 'USA', name: 'Newark Liberty Intl', timeZone: 'America/New_York', lat: 40.69, lon: -74.17 },
  { iata: 'LGA', city: 'New York', country: 'USA', name: 'LaGuardia', timeZone: 'America/New_York', lat: 40.78, lon: -73.87 },
  { iata: 'BOS', city: 'Boston', country: 'USA', name: 'Logan Intl', timeZone: 'America/New_York', lat: 42.37, lon: -71.01 },
  { iata: 'MIA', city: 'Miami', country: 'USA', name: 'Miami Intl', timeZone: 'America/New_York', lat: 25.80, lon: -80.29 },
  { iata: 'YYZ', city: 'Toronto', country: 'Canada', name: 'Toronto Pearson Intl', timeZone: 'America/Toronto', lat: 43.68, lon: -79.63 },
  { iata: 'YVR', city: 'Vancouver', country: 'Canada', name: 'Vancouver Intl', timeZone: 'America/Vancouver', lat: 49.19, lon: -123.18 },
  { iata: 'MEX', city: 'Mexico City', country: 'Mexico', name: 'Benito Juárez Intl', timeZone: 'America/Mexico_City', lat: 19.44, lon: -99.07 },
  { iata: 'GRU', city: 'São Paulo', country: 'Brazil', name: 'Guarulhos Intl', timeZone: 'America/Sao_Paulo', lat: -23.43, lon: -46.47 },
  { iata: 'EZE', city: 'Buenos Aires', country: 'Argentina', name: 'Ezeiza Intl', timeZone: 'America/Argentina/Buenos_Aires', lat: -34.82, lon: -58.54 },
  { iata: 'HNL', city: 'Honolulu', country: 'USA', name: 'Daniel K. Inouye Intl', timeZone: 'Pacific/Honolulu', lat: 21.32, lon: -157.92 },
  { iata: 'LHR', city: 'London', country: 'UK', name: 'Heathrow', timeZone: 'Europe/London', lat: 51.47, lon: -0.45 },
  { iata: 'DUB', city: 'Dublin', country: 'Ireland', name: 'Dublin Airport', timeZone: 'Europe/Dublin', lat: 53.42, lon: -6.27 },
  { iata: 'CDG', city: 'Paris', country: 'France', name: 'Charles de Gaulle', timeZone: 'Europe/Paris', lat: 49.01, lon: 2.55 },
  { iata: 'AMS', city: 'Amsterdam', country: 'Netherlands', name: 'Schiphol', timeZone: 'Europe/Amsterdam', lat: 52.31, lon: 4.77 },
  { iata: 'FRA', city: 'Frankfurt', country: 'Germany', name: 'Frankfurt Airport', timeZone: 'Europe/Berlin', lat: 50.03, lon: 8.57 },
  { iata: 'MUC', city: 'Munich', country: 'Germany', name: 'Munich Airport', timeZone: 'Europe/Berlin', lat: 48.35, lon: 11.79 },
  { iata: 'ZRH', city: 'Zurich', country: 'Switzerland', name: 'Zurich Airport', timeZone: 'Europe/Zurich', lat: 47.46, lon: 8.55 },
  { iata: 'GVA', city: 'Geneva', country: 'Switzerland', name: 'Geneva Airport', timeZone: 'Europe/Zurich', lat: 46.24, lon: 6.11 },
  { iata: 'VIE', city: 'Vienna', country: 'Austria', name: 'Vienna Intl', timeZone: 'Europe/Vienna', lat: 48.11, lon: 16.57 },
  { iata: 'CPH', city: 'Copenhagen', country: 'Denmark', name: 'Copenhagen Airport', timeZone: 'Europe/Copenhagen', lat: 55.62, lon: 12.66 },
  { iata: 'MAD', city: 'Madrid', country: 'Spain', name: 'Adolfo Suárez Madrid–Barajas', timeZone: 'Europe/Madrid', lat: 40.47, lon: -3.56 },
  { iata: 'BCN', city: 'Barcelona', country: 'Spain', name: 'El Prat', timeZone: 'Europe/Madrid', lat: 41.30, lon: 2.08 },
  { iata: 'LIS', city: 'Lisbon', country: 'Portugal', name: 'Humberto Delgado', timeZone: 'Europe/Lisbon', lat: 38.77, lon: -9.13 },
  { iata: 'MAN', city: 'Manchester', country: 'UK', name: 'Manchester Airport', timeZone: 'Europe/London', lat: 53.35, lon: -2.27 },
  { iata: 'FCO', city: 'Rome', country: 'Italy', name: 'Fiumicino', timeZone: 'Europe/Rome', lat: 41.80, lon: 12.25 },
  { iata: 'IST', city: 'Istanbul', country: 'Turkey', name: 'Istanbul Airport', timeZone: 'Europe/Istanbul', lat: 41.28, lon: 28.75 },
  { iata: 'KEF', city: 'Reykjavik', country: 'Iceland', name: 'Keflavík Intl', timeZone: 'Atlantic/Reykjavik', lat: 63.99, lon: -22.62 },
  { iata: 'DXB', city: 'Dubai', country: 'UAE', name: 'Dubai Intl', timeZone: 'Asia/Dubai', lat: 25.25, lon: 55.36 },
  { iata: 'DOH', city: 'Doha', country: 'Qatar', name: 'Hamad Intl', timeZone: 'Asia/Qatar', lat: 25.27, lon: 51.61 },
  { iata: 'TLV', city: 'Tel Aviv', country: 'Israel', name: 'Ben Gurion', timeZone: 'Asia/Jerusalem', lat: 32.01, lon: 34.89 },
  { iata: 'CAI', city: 'Cairo', country: 'Egypt', name: 'Cairo Intl', timeZone: 'Africa/Cairo', lat: 30.12, lon: 31.41 },
  { iata: 'JNB', city: 'Johannesburg', country: 'South Africa', name: 'O.R. Tambo Intl', timeZone: 'Africa/Johannesburg', lat: -26.14, lon: 28.25 },
  { iata: 'DEL', city: 'New Delhi', country: 'India', name: 'Indira Gandhi Intl', timeZone: 'Asia/Kolkata', lat: 28.56, lon: 77.10 },
  { iata: 'BLR', city: 'Bengaluru', country: 'India', name: 'Kempegowda Intl', timeZone: 'Asia/Kolkata', lat: 13.20, lon: 77.71 },
  { iata: 'BOM', city: 'Mumbai', country: 'India', name: 'Chhatrapati Shivaji Intl', timeZone: 'Asia/Kolkata', lat: 19.09, lon: 72.87 },
  { iata: 'SIN', city: 'Singapore', country: 'Singapore', name: 'Changi', timeZone: 'Asia/Singapore', lat: 1.36, lon: 103.99 },
  { iata: 'BKK', city: 'Bangkok', country: 'Thailand', name: 'Suvarnabhumi', timeZone: 'Asia/Bangkok', lat: 13.69, lon: 100.75 },
  { iata: 'HKG', city: 'Hong Kong', country: 'Hong Kong', name: 'Hong Kong Intl', timeZone: 'Asia/Hong_Kong', lat: 22.31, lon: 113.92 },
  { iata: 'TPE', city: 'Taipei', country: 'Taiwan', name: 'Taoyuan Intl', timeZone: 'Asia/Taipei', lat: 25.08, lon: 121.23 },
  { iata: 'ICN', city: 'Seoul', country: 'South Korea', name: 'Incheon Intl', timeZone: 'Asia/Seoul', lat: 37.46, lon: 126.44 },
  { iata: 'NRT', city: 'Tokyo', country: 'Japan', name: 'Narita Intl', timeZone: 'Asia/Tokyo', lat: 35.76, lon: 140.39 },
  { iata: 'HND', city: 'Tokyo', country: 'Japan', name: 'Haneda', timeZone: 'Asia/Tokyo', lat: 35.55, lon: 139.78 },
  { iata: 'KIX', city: 'Osaka', country: 'Japan', name: 'Kansai Intl', timeZone: 'Asia/Tokyo', lat: 34.43, lon: 135.24 },
  { iata: 'PVG', city: 'Shanghai', country: 'China', name: 'Pudong Intl', timeZone: 'Asia/Shanghai', lat: 31.14, lon: 121.81 },
  { iata: 'PEK', city: 'Beijing', country: 'China', name: 'Capital Intl', timeZone: 'Asia/Shanghai', lat: 40.08, lon: 116.58 },
  { iata: 'SYD', city: 'Sydney', country: 'Australia', name: 'Kingsford Smith', timeZone: 'Australia/Sydney', lat: -33.95, lon: 151.18 },
  { iata: 'MEL', city: 'Melbourne', country: 'Australia', name: 'Melbourne Airport', timeZone: 'Australia/Melbourne', lat: -37.67, lon: 144.84 },
  { iata: 'AKL', city: 'Auckland', country: 'New Zealand', name: 'Auckland Airport', timeZone: 'Pacific/Auckland', lat: -37.01, lon: 174.79 },
];

export const AIRPORT_BY_IATA: Record<string, Airport> = Object.assign(
  Object.create(null) as Record<string, Airport>,
  Object.fromEntries(AIRPORTS.map((a) => [a.iata, a])),
);

export function findAirport(iata: string): Airport | undefined {
  const code = iata.trim().toUpperCase();
  return Object.hasOwn(AIRPORT_BY_IATA, code) ? AIRPORT_BY_IATA[code] : undefined;
}

export function getAirport(
  iata: string,
  fallbackTimeZone?: string,
  fallbackCity?: string,
): Airport {
  const code = iata.trim().toUpperCase() || 'SFO';
  const found = findAirport(code);
  if (found) return found;
  return {
    iata: code,
    city: fallbackCity || code,
    country: '',
    name: fallbackCity ? `${fallbackCity} (${code})` : `${code} Airport`,
    timeZone: fallbackTimeZone || 'UTC',
    lat: 0,
    lon: 0,
  };
}

export const DEFAULT_PROFILE: UserProfile = {
  habitualBedHour: 23.0,
  habitualWakeHour: 7.0,
  chronotype: 'intermediate',
  useMelatonin: true,
  melatoninDoseMg: 0.5,
  useCaffeine: true,
  caffeineCutoffHours: 8,
  useNaps: true,
  useMealTiming: true,
  useExercise: true,
};

export interface PresetTripTemplate {
  id: string;
  label: string;
  tagline: string;
  build: (nowMs?: number) => TripConfig;
}

export const PRESET_TRIPS: PresetTripTemplate[] = [
  {
    id: 'sfo-zrh',
    label: 'SFO → ZRH',
    tagline: 'LX 39 · +9h Eastward Red-Eye · SWISS Nonstop',
    build: (nowMs = Date.now()) => {
      const todaySfo = formatDateInZone(nowMs, 'America/Los_Angeles');
      const depDate = addCalendarDays(todaySfo, 2);
      const arrDate = addCalendarDays(depDate, 1);
      return {
        id: 'preset-sfo-zrh',
        name: 'San Francisco → Zurich',
        preShiftDays: 2,
        strategy: 'auto',
        createdAtIso: new Date(nowMs).toISOString(),
        legs: [
          {
            id: 'leg-1',
            fromIata: 'SFO',
            toIata: 'ZRH',
            departureLocal: `${depDate}T19:35`,
            arrivalLocal: `${arrDate}T15:40`,
            flightNumber: 'LX 39',
            airline: 'SWISS',
            aircraft: 'Boeing 777-300ER',
            label: 'Outbound Transatlantic',
          },
        ],
      };
    },
  },
  {
    id: 'zrh-sfo',
    label: 'ZRH → SFO',
    tagline: 'LX 38 · -9h Westward Delay · SWISS Nonstop',
    build: (nowMs = Date.now()) => {
      const todayZrh = formatDateInZone(nowMs, 'Europe/Zurich');
      const depDate = addCalendarDays(todayZrh, 2);
      return {
        id: 'preset-zrh-sfo',
        name: 'Zurich → San Francisco',
        preShiftDays: 2,
        strategy: 'auto',
        createdAtIso: new Date(nowMs).toISOString(),
        legs: [
          {
            id: 'leg-1',
            fromIata: 'ZRH',
            toIata: 'SFO',
            departureLocal: `${depDate}T13:15`,
            arrivalLocal: `${depDate}T16:25`,
            flightNumber: 'LX 38',
            airline: 'SWISS',
            aircraft: 'Boeing 777-300ER',
            label: 'Westbound Return',
          },
        ],
      };
    },
  },
  {
    id: 'sfo-nyc',
    label: 'SFO → NYC',
    tagline: 'B6 616 · +3h Transcon Advance · SFO → JFK',
    build: (nowMs = Date.now()) => {
      const todaySfo = formatDateInZone(nowMs, 'America/Los_Angeles');
      const depDate = addCalendarDays(todaySfo, 1);
      return {
        id: 'preset-sfo-nyc',
        name: 'San Francisco → New York',
        preShiftDays: 1,
        strategy: 'auto',
        createdAtIso: new Date(nowMs).toISOString(),
        legs: [
          {
            id: 'leg-1',
            fromIata: 'SFO',
            toIata: 'JFK',
            departureLocal: `${depDate}T08:30`,
            arrivalLocal: `${depDate}T17:05`,
            flightNumber: 'B6 616',
            airline: 'JetBlue',
            aircraft: 'Airbus A321 Mint',
            label: 'Eastbound Transcontinental',
          },
        ],
      };
    },
  },
  {
    id: 'nyc-sfo',
    label: 'NYC → SFO',
    tagline: 'B6 115 · -3h Transcon Delay · JFK → SFO',
    build: (nowMs = Date.now()) => {
      const todayNyc = formatDateInZone(nowMs, 'America/New_York');
      const depDate = addCalendarDays(todayNyc, 1);
      return {
        id: 'preset-nyc-sfo',
        name: 'New York → San Francisco',
        preShiftDays: 1,
        strategy: 'auto',
        createdAtIso: new Date(nowMs).toISOString(),
        legs: [
          {
            id: 'leg-1',
            fromIata: 'JFK',
            toIata: 'SFO',
            departureLocal: `${depDate}T08:45`,
            arrivalLocal: `${depDate}T12:25`,
            flightNumber: 'B6 115',
            airline: 'JetBlue',
            aircraft: 'Airbus A321 Mint',
            label: 'Westbound Transcontinental',
          },
        ],
      };
    },
  },
];

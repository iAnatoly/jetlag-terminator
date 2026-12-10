export interface FlightScheduleRecord {
  /** Normalized canonical code, e.g. "LX 39" */
  flightNumber: string;
  airline: string;
  aircraft: string;
  fromIata: string;
  toIata: string;
  /** Scheduled local departure HH:mm */
  depTimeLocal: string;
  /** Scheduled local arrival HH:mm */
  arrTimeLocal: string;
  /** Calendar day offset between departure date (origin local) and arrival date (dest local) */
  arrivalDayOffset: -1 | 0 | 1 | 2;
  /** Approximate block time label */
  durationLabel: string;
}

/**
 * Curated real-world airline schedules for instant offline-first flight lookup.
 * Covers SFO<->ZRH, SFO<->NYC (JFK/EWR), plus major transatlantic & transpacific hubs.
 */
export const FLIGHT_DIRECTORY: FlightScheduleRecord[] = [
  // SFO <-> ZRH (SWISS & United)
  {
    flightNumber: 'LX 39',
    airline: 'SWISS',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'SFO',
    toIata: 'ZRH',
    depTimeLocal: '19:35',
    arrTimeLocal: '15:40',
    arrivalDayOffset: 1,
    durationLabel: '11h 05m',
  },
  {
    flightNumber: 'LX 38',
    airline: 'SWISS',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'ZRH',
    toIata: 'SFO',
    depTimeLocal: '13:15',
    arrTimeLocal: '16:25',
    arrivalDayOffset: 0,
    durationLabel: '12h 10m',
  },
  {
    flightNumber: 'UA 44',
    airline: 'United Airlines',
    aircraft: 'Boeing 777-200ER',
    fromIata: 'SFO',
    toIata: 'ZRH',
    depTimeLocal: '14:10',
    arrTimeLocal: '10:15',
    arrivalDayOffset: 1,
    durationLabel: '11h 05m',
  },
  {
    flightNumber: 'UA 45',
    airline: 'United Airlines',
    aircraft: 'Boeing 777-200ER',
    fromIata: 'ZRH',
    toIata: 'SFO',
    depTimeLocal: '09:50',
    arrTimeLocal: '13:10',
    arrivalDayOffset: 0,
    durationLabel: '12h 20m',
  },

  // SFO <-> NYC (JFK & EWR — JetBlue, Delta, American, United, Alaska)
  {
    flightNumber: 'B6 616',
    airline: 'JetBlue',
    aircraft: 'Airbus A321 Mint',
    fromIata: 'SFO',
    toIata: 'JFK',
    depTimeLocal: '08:30',
    arrTimeLocal: '17:05',
    arrivalDayOffset: 0,
    durationLabel: '5h 35m',
  },
  {
    flightNumber: 'B6 416',
    airline: 'JetBlue',
    aircraft: 'Airbus A321 Mint',
    fromIata: 'SFO',
    toIata: 'JFK',
    depTimeLocal: '21:45',
    arrTimeLocal: '06:15',
    arrivalDayOffset: 1,
    durationLabel: '5h 30m',
  },
  {
    flightNumber: 'B6 115',
    airline: 'JetBlue',
    aircraft: 'Airbus A321 Mint',
    fromIata: 'JFK',
    toIata: 'SFO',
    depTimeLocal: '08:45',
    arrTimeLocal: '12:25',
    arrivalDayOffset: 0,
    durationLabel: '6h 40m',
  },
  {
    flightNumber: 'B6 915',
    airline: 'JetBlue',
    aircraft: 'Airbus A321 Mint',
    fromIata: 'JFK',
    toIata: 'SFO',
    depTimeLocal: '18:30',
    arrTimeLocal: '22:15',
    arrivalDayOffset: 0,
    durationLabel: '6h 45m',
  },
  {
    flightNumber: 'DL 442',
    airline: 'Delta Air Lines',
    aircraft: 'Boeing 767-300ER',
    fromIata: 'SFO',
    toIata: 'JFK',
    depTimeLocal: '13:15',
    arrTimeLocal: '21:55',
    arrivalDayOffset: 0,
    durationLabel: '5h 40m',
  },
  {
    flightNumber: 'DL 461',
    airline: 'Delta Air Lines',
    aircraft: 'Boeing 767-300ER',
    fromIata: 'JFK',
    toIata: 'SFO',
    depTimeLocal: '09:30',
    arrTimeLocal: '13:05',
    arrivalDayOffset: 0,
    durationLabel: '6h 35m',
  },
  {
    flightNumber: 'AA 16',
    airline: 'American Airlines',
    aircraft: 'Airbus A321T',
    fromIata: 'SFO',
    toIata: 'JFK',
    depTimeLocal: '11:00',
    arrTimeLocal: '19:40',
    arrivalDayOffset: 0,
    durationLabel: '5h 40m',
  },
  {
    flightNumber: 'AA 177',
    airline: 'American Airlines',
    aircraft: 'Airbus A321T',
    fromIata: 'JFK',
    toIata: 'SFO',
    depTimeLocal: '15:30',
    arrTimeLocal: '19:05',
    arrivalDayOffset: 0,
    durationLabel: '6h 35m',
  },
  {
    flightNumber: 'UA 1906',
    airline: 'United Airlines',
    aircraft: 'Boeing 757-200',
    fromIata: 'SFO',
    toIata: 'EWR',
    depTimeLocal: '08:00',
    arrTimeLocal: '16:35',
    arrivalDayOffset: 0,
    durationLabel: '5h 35m',
  },
  {
    flightNumber: 'UA 1756',
    airline: 'United Airlines',
    aircraft: 'Boeing 777-200',
    fromIata: 'EWR',
    toIata: 'SFO',
    depTimeLocal: '10:00',
    arrTimeLocal: '13:30',
    arrivalDayOffset: 0,
    durationLabel: '6h 30m',
  },
  {
    flightNumber: 'UA 2180',
    airline: 'United Airlines',
    aircraft: 'Boeing 757-200',
    fromIata: 'SFO',
    toIata: 'EWR',
    depTimeLocal: '22:30',
    arrTimeLocal: '07:00',
    arrivalDayOffset: 1,
    durationLabel: '5h 30m',
  },
  {
    flightNumber: 'AS 18',
    airline: 'Alaska Airlines',
    aircraft: 'Boeing 737 MAX 9',
    fromIata: 'SFO',
    toIata: 'JFK',
    depTimeLocal: '07:15',
    arrTimeLocal: '15:55',
    arrivalDayOffset: 0,
    durationLabel: '5h 40m',
  },
  {
    flightNumber: 'AS 19',
    airline: 'Alaska Airlines',
    aircraft: 'Boeing 737 MAX 9',
    fromIata: 'JFK',
    toIata: 'SFO',
    depTimeLocal: '17:15',
    arrTimeLocal: '20:55',
    arrivalDayOffset: 0,
    durationLabel: '6h 40m',
  },

  // NYC <-> ZRH (SWISS & United)
  {
    flightNumber: 'LX 15',
    airline: 'SWISS',
    aircraft: 'Airbus A330-300',
    fromIata: 'JFK',
    toIata: 'ZRH',
    depTimeLocal: '21:00',
    arrTimeLocal: '10:50',
    arrivalDayOffset: 1,
    durationLabel: '7h 50m',
  },
  {
    flightNumber: 'LX 14',
    airline: 'SWISS',
    aircraft: 'Airbus A330-300',
    fromIata: 'ZRH',
    toIata: 'JFK',
    depTimeLocal: '13:05',
    arrTimeLocal: '16:10',
    arrivalDayOffset: 0,
    durationLabel: '9h 05m',
  },
  {
    flightNumber: 'LX 17',
    airline: 'SWISS',
    aircraft: 'Airbus A330-300',
    fromIata: 'JFK',
    toIata: 'ZRH',
    depTimeLocal: '18:10',
    arrTimeLocal: '08:00',
    arrivalDayOffset: 1,
    durationLabel: '7h 50m',
  },
  {
    flightNumber: 'LX 16',
    airline: 'SWISS',
    aircraft: 'Airbus A330-300',
    fromIata: 'ZRH',
    toIata: 'JFK',
    depTimeLocal: '09:55',
    arrTimeLocal: '13:00',
    arrivalDayOffset: 0,
    durationLabel: '9h 05m',
  },

  // Popular International Routes (LHR, FRA, CDG, NRT, HND, SIN, DEL, SYD)
  {
    flightNumber: 'BA 286',
    airline: 'British Airways',
    aircraft: 'Airbus A380-800',
    fromIata: 'SFO',
    toIata: 'LHR',
    depTimeLocal: '19:15',
    arrTimeLocal: '13:35',
    arrivalDayOffset: 1,
    durationLabel: '10h 20m',
  },
  {
    flightNumber: 'BA 285',
    airline: 'British Airways',
    aircraft: 'Airbus A380-800',
    fromIata: 'LHR',
    toIata: 'SFO',
    depTimeLocal: '11:30',
    arrTimeLocal: '14:35',
    arrivalDayOffset: 0,
    durationLabel: '11h 05m',
  },
  {
    flightNumber: 'UA 901',
    airline: 'United Airlines',
    aircraft: 'Boeing 777-200ER',
    fromIata: 'SFO',
    toIata: 'LHR',
    depTimeLocal: '13:20',
    arrTimeLocal: '07:45',
    arrivalDayOffset: 1,
    durationLabel: '10h 25m',
  },
  {
    flightNumber: 'LH 455',
    airline: 'Lufthansa',
    aircraft: 'Boeing 747-8',
    fromIata: 'SFO',
    toIata: 'FRA',
    depTimeLocal: '14:50',
    arrTimeLocal: '10:40',
    arrivalDayOffset: 1,
    durationLabel: '10h 50m',
  },
  {
    flightNumber: 'LH 454',
    airline: 'Lufthansa',
    aircraft: 'Boeing 747-8',
    fromIata: 'FRA',
    toIata: 'SFO',
    depTimeLocal: '10:25',
    arrTimeLocal: '13:05',
    arrivalDayOffset: 0,
    durationLabel: '11h 40m',
  },
  {
    flightNumber: 'AF 83',
    airline: 'Air France',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'SFO',
    toIata: 'CDG',
    depTimeLocal: '15:40',
    arrTimeLocal: '11:25',
    arrivalDayOffset: 1,
    durationLabel: '10h 45m',
  },
  {
    flightNumber: 'AF 84',
    airline: 'Air France',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'CDG',
    toIata: 'SFO',
    depTimeLocal: '10:30',
    arrTimeLocal: '13:05',
    arrivalDayOffset: 0,
    durationLabel: '11h 35m',
  },
  {
    flightNumber: 'NH 7',
    airline: 'ANA',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'SFO',
    toIata: 'NRT',
    depTimeLocal: '12:10',
    arrTimeLocal: '16:25',
    arrivalDayOffset: 1,
    durationLabel: '11h 15m',
  },
  {
    flightNumber: 'NH 8',
    airline: 'ANA',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'NRT',
    toIata: 'SFO',
    depTimeLocal: '17:00',
    arrTimeLocal: '09:30',
    arrivalDayOffset: 0,
    durationLabel: '9h 30m',
  },
  {
    flightNumber: 'JL 1',
    airline: 'Japan Airlines',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'SFO',
    toIata: 'HND',
    depTimeLocal: '13:05',
    arrTimeLocal: '17:20',
    arrivalDayOffset: 1,
    durationLabel: '11h 15m',
  },
  {
    flightNumber: 'JL 2',
    airline: 'Japan Airlines',
    aircraft: 'Boeing 777-300ER',
    fromIata: 'HND',
    toIata: 'SFO',
    depTimeLocal: '19:45',
    arrTimeLocal: '12:05',
    arrivalDayOffset: 0,
    durationLabel: '9h 20m',
  },
  {
    flightNumber: 'SQ 31',
    airline: 'Singapore Airlines',
    aircraft: 'Airbus A350-900ULR',
    fromIata: 'SFO',
    toIata: 'SIN',
    depTimeLocal: '09:40',
    arrTimeLocal: '19:05',
    arrivalDayOffset: 1,
    durationLabel: '17h 25m',
  },
  {
    flightNumber: 'SQ 32',
    airline: 'Singapore Airlines',
    aircraft: 'Airbus A350-900ULR',
    fromIata: 'SIN',
    toIata: 'SFO',
    depTimeLocal: '09:15',
    arrTimeLocal: '08:15',
    arrivalDayOffset: 0,
    durationLabel: '15h 00m',
  },
  {
    flightNumber: 'AI 102',
    airline: 'Air India',
    aircraft: 'Airbus A350-900',
    fromIata: 'JFK',
    toIata: 'DEL',
    depTimeLocal: '11:55',
    arrTimeLocal: '12:35',
    arrivalDayOffset: 1,
    durationLabel: '14h 10m',
  },
  {
    flightNumber: 'BA 112',
    airline: 'British Airways',
    aircraft: 'Boeing 777-200',
    fromIata: 'JFK',
    toIata: 'LHR',
    depTimeLocal: '18:30',
    arrTimeLocal: '06:30',
    arrivalDayOffset: 1,
    durationLabel: '7h 00m',
  },
  {
    flightNumber: 'QF 12',
    airline: 'Qantas',
    aircraft: 'Airbus A380-800',
    fromIata: 'LAX',
    toIata: 'SYD',
    depTimeLocal: '22:30',
    arrTimeLocal: '08:15',
    arrivalDayOffset: 2,
    durationLabel: '14h 45m',
  },
];

/**
 * Normalize flight code strings like "lx39", "LX 039", "SWR 039", "B6-616" -> "LX39" / "SWR39".
 * Handles 2-char IATA and 3-letter ICAO carrier designators without splitting pure digits.
 */
const FLIGHT_CODE_REGEX = /^([A-Z]{2,3}|[A-Z]\d|\d[A-Z])0*(\d{1,4}[A-Z]?)$/;

export function normalizeFlightKey(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const match = FLIGHT_CODE_REGEX.exec(cleaned);
  if (!match) return cleaned;
  return `${match[1]}${match[2]}`;
}

/**
 * Format canonical flight code with space, e.g. "LX39" -> "LX 39", "SWR39" -> "SWR 39".
 */
export function formatFlightCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const match = FLIGHT_CODE_REGEX.exec(cleaned);
  if (!match) return raw.trim().toUpperCase();
  return `${match[1]} ${match[2]}`;
}

export function findLocalFlight(query: string): FlightScheduleRecord | null {
  const key = normalizeFlightKey(query);
  if (!key) return null;
  return (
    FLIGHT_DIRECTORY.find((f) => normalizeFlightKey(f.flightNumber) === key) ?? null
  );
}

export function findFlightsForRoute(fromIata: string, toIata: string): FlightScheduleRecord[] {
  const from = fromIata.trim().toUpperCase();
  const to = toIata.trim().toUpperCase();
  return FLIGHT_DIRECTORY.filter((f) => f.fromIata === from && f.toIata === to);
}

export function searchLocalFlights(query: string, limit = 8): FlightScheduleRecord[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return FLIGHT_DIRECTORY.slice(0, limit);
  const normKey = normalizeFlightKey(query).toLowerCase();

  return FLIGHT_DIRECTORY.filter((f) => {
    const fnNorm = normalizeFlightKey(f.flightNumber).toLowerCase();
    const haystack = `${f.flightNumber} ${f.airline} ${f.fromIata} ${f.toIata} ${f.fromIata}-${f.toIata}`.toLowerCase();
    return fnNorm.includes(normKey) || haystack.includes(trimmed);
  }).slice(0, limit);
}

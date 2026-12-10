import Foundation

public struct FlightScheduleRecord: Codable, Hashable, Sendable, Identifiable {
    public var id: String { flightNumber }
    public let flightNumber: String
    public let airline: String
    public let aircraft: String
    public let fromIata: String
    public let toIata: String
    public let depTimeLocal: String
    public let arrTimeLocal: String
    public let arrivalDayOffset: Int
    public let durationLabel: String
}

public struct PresetTripTemplate: Sendable, Identifiable {
    public let id: String
    public let label: String
    public let tagline: String
    public let build: @Sendable (Date) -> TripConfig
}

public enum AirportCatalog {
    public static let all: [Airport] = [
        Airport(iata: "SFO", city: "San Francisco", country: "USA", name: "San Francisco Intl", timeZoneIdentifier: "America/Los_Angeles", lat: 37.62, lon: -122.38),
        Airport(iata: "LAX", city: "Los Angeles", country: "USA", name: "Los Angeles Intl", timeZoneIdentifier: "America/Los_Angeles", lat: 33.94, lon: -118.41),
        Airport(iata: "SEA", city: "Seattle", country: "USA", name: "Seattle-Tacoma Intl", timeZoneIdentifier: "America/Los_Angeles", lat: 47.45, lon: -122.31),
        Airport(iata: "DEN", city: "Denver", country: "USA", name: "Denver Intl", timeZoneIdentifier: "America/Denver", lat: 39.86, lon: -104.67),
        Airport(iata: "ORD", city: "Chicago", country: "USA", name: "O'Hare Intl", timeZoneIdentifier: "America/Chicago", lat: 41.98, lon: -87.90),
        Airport(iata: "DFW", city: "Dallas", country: "USA", name: "Dallas/Fort Worth Intl", timeZoneIdentifier: "America/Chicago", lat: 32.90, lon: -97.04),
        Airport(iata: "ATL", city: "Atlanta", country: "USA", name: "Hartsfield-Jackson Intl", timeZoneIdentifier: "America/New_York", lat: 33.64, lon: -84.43),
        Airport(iata: "IAD", city: "Washington, D.C.", country: "USA", name: "Dulles Intl", timeZoneIdentifier: "America/New_York", lat: 38.95, lon: -77.46),
        Airport(iata: "JFK", city: "New York", country: "USA", name: "John F. Kennedy Intl", timeZoneIdentifier: "America/New_York", lat: 40.64, lon: -73.78),
        Airport(iata: "EWR", city: "New York / Newark", country: "USA", name: "Newark Liberty Intl", timeZoneIdentifier: "America/New_York", lat: 40.69, lon: -74.17),
        Airport(iata: "LGA", city: "New York", country: "USA", name: "LaGuardia", timeZoneIdentifier: "America/New_York", lat: 40.78, lon: -73.87),
        Airport(iata: "BOS", city: "Boston", country: "USA", name: "Logan Intl", timeZoneIdentifier: "America/New_York", lat: 42.37, lon: -71.01),
        Airport(iata: "MIA", city: "Miami", country: "USA", name: "Miami Intl", timeZoneIdentifier: "America/New_York", lat: 25.80, lon: -80.29),
        Airport(iata: "YYZ", city: "Toronto", country: "Canada", name: "Toronto Pearson Intl", timeZoneIdentifier: "America/Toronto", lat: 43.68, lon: -79.63),
        Airport(iata: "YVR", city: "Vancouver", country: "Canada", name: "Vancouver Intl", timeZoneIdentifier: "America/Vancouver", lat: 49.19, lon: -123.18),
        Airport(iata: "MEX", city: "Mexico City", country: "Mexico", name: "Benito Juárez Intl", timeZoneIdentifier: "America/Mexico_City", lat: 19.44, lon: -99.07),
        Airport(iata: "GRU", city: "São Paulo", country: "Brazil", name: "Guarulhos Intl", timeZoneIdentifier: "America/Sao_Paulo", lat: -23.43, lon: -46.47),
        Airport(iata: "HNL", city: "Honolulu", country: "USA", name: "Daniel K. Inouye Intl", timeZoneIdentifier: "Pacific/Honolulu", lat: 21.32, lon: -157.92),
        Airport(iata: "LHR", city: "London", country: "UK", name: "Heathrow", timeZoneIdentifier: "Europe/London", lat: 51.47, lon: -0.45),
        Airport(iata: "DUB", city: "Dublin", country: "Ireland", name: "Dublin Airport", timeZoneIdentifier: "Europe/Dublin", lat: 53.42, lon: -6.27),
        Airport(iata: "CDG", city: "Paris", country: "France", name: "Charles de Gaulle", timeZoneIdentifier: "Europe/Paris", lat: 49.01, lon: 2.55),
        Airport(iata: "AMS", city: "Amsterdam", country: "Netherlands", name: "Schiphol", timeZoneIdentifier: "Europe/Amsterdam", lat: 52.31, lon: 4.77),
        Airport(iata: "FRA", city: "Frankfurt", country: "Germany", name: "Frankfurt Airport", timeZoneIdentifier: "Europe/Berlin", lat: 50.03, lon: 8.57),
        Airport(iata: "MUC", city: "Munich", country: "Germany", name: "Munich Airport", timeZoneIdentifier: "Europe/Berlin", lat: 48.35, lon: 11.79),
        Airport(iata: "ZRH", city: "Zurich", country: "Switzerland", name: "Zurich Airport", timeZoneIdentifier: "Europe/Zurich", lat: 47.46, lon: 8.55),
        Airport(iata: "GVA", city: "Geneva", country: "Switzerland", name: "Geneva Airport", timeZoneIdentifier: "Europe/Zurich", lat: 46.24, lon: 6.11),
        Airport(iata: "VIE", city: "Vienna", country: "Austria", name: "Vienna Intl", timeZoneIdentifier: "Europe/Vienna", lat: 48.11, lon: 16.57),
        Airport(iata: "CPH", city: "Copenhagen", country: "Denmark", name: "Copenhagen Airport", timeZoneIdentifier: "Europe/Copenhagen", lat: 55.62, lon: 12.66),
        Airport(iata: "MAD", city: "Madrid", country: "Spain", name: "Madrid–Barajas", timeZoneIdentifier: "Europe/Madrid", lat: 40.47, lon: -3.56),
        Airport(iata: "BCN", city: "Barcelona", country: "Spain", name: "El Prat", timeZoneIdentifier: "Europe/Madrid", lat: 41.30, lon: 2.08),
        Airport(iata: "LIS", city: "Lisbon", country: "Portugal", name: "Humberto Delgado", timeZoneIdentifier: "Europe/Lisbon", lat: 38.77, lon: -9.13),
        Airport(iata: "FCO", city: "Rome", country: "Italy", name: "Fiumicino", timeZoneIdentifier: "Europe/Rome", lat: 41.80, lon: 12.25),
        Airport(iata: "IST", city: "Istanbul", country: "Turkey", name: "Istanbul Airport", timeZoneIdentifier: "Europe/Istanbul", lat: 41.28, lon: 28.75),
        Airport(iata: "DXB", city: "Dubai", country: "UAE", name: "Dubai Intl", timeZoneIdentifier: "Asia/Dubai", lat: 25.25, lon: 55.36),
        Airport(iata: "DOH", city: "Doha", country: "Qatar", name: "Hamad Intl", timeZoneIdentifier: "Asia/Qatar", lat: 25.27, lon: 51.61),
        Airport(iata: "TLV", city: "Tel Aviv", country: "Israel", name: "Ben Gurion", timeZoneIdentifier: "Asia/Jerusalem", lat: 32.01, lon: 34.89),
        Airport(iata: "DEL", city: "New Delhi", country: "India", name: "Indira Gandhi Intl", timeZoneIdentifier: "Asia/Kolkata", lat: 28.56, lon: 77.10),
        Airport(iata: "BLR", city: "Bengaluru", country: "India", name: "Kempegowda Intl", timeZoneIdentifier: "Asia/Kolkata", lat: 13.20, lon: 77.71),
        Airport(iata: "SIN", city: "Singapore", country: "Singapore", name: "Changi", timeZoneIdentifier: "Asia/Singapore", lat: 1.36, lon: 103.99),
        Airport(iata: "BKK", city: "Bangkok", country: "Thailand", name: "Suvarnabhumi", timeZoneIdentifier: "Asia/Bangkok", lat: 13.69, lon: 100.75),
        Airport(iata: "HKG", city: "Hong Kong", country: "Hong Kong", name: "Hong Kong Intl", timeZoneIdentifier: "Asia/Hong_Kong", lat: 22.31, lon: 113.92),
        Airport(iata: "TPE", city: "Taipei", country: "Taiwan", name: "Taoyuan Intl", timeZoneIdentifier: "Asia/Taipei", lat: 25.08, lon: 121.23),
        Airport(iata: "ICN", city: "Seoul", country: "South Korea", name: "Incheon Intl", timeZoneIdentifier: "Asia/Seoul", lat: 37.46, lon: 126.44),
        Airport(iata: "NRT", city: "Tokyo", country: "Japan", name: "Narita Intl", timeZoneIdentifier: "Asia/Tokyo", lat: 35.76, lon: 140.39),
        Airport(iata: "HND", city: "Tokyo", country: "Japan", name: "Haneda", timeZoneIdentifier: "Asia/Tokyo", lat: 35.55, lon: 139.78),
        Airport(iata: "SYD", city: "Sydney", country: "Australia", name: "Kingsford Smith", timeZoneIdentifier: "Australia/Sydney", lat: -33.95, lon: 151.18),
        Airport(iata: "MEL", city: "Melbourne", country: "Australia", name: "Melbourne Airport", timeZoneIdentifier: "Australia/Melbourne", lat: -37.67, lon: 144.84),
        Airport(iata: "AKL", city: "Auckland", country: "New Zealand", name: "Auckland Airport", timeZoneIdentifier: "Pacific/Auckland", lat: -37.01, lon: 174.79),
    ]

    public static let byIata: [String: Airport] = Dictionary(
        uniqueKeysWithValues: all.map { ($0.iata, $0) }
    )

    public static func airport(for iata: String) -> Airport {
        let code = iata.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if let found = byIata[code] { return found }
        return Airport(iata: code.isEmpty ? "SFO" : code, city: code, country: "", name: "\(code) Airport", timeZoneIdentifier: "UTC", lat: 0, lon: 0)
    }

    public static let commonNonstops: [FlightScheduleRecord] = [
        FlightScheduleRecord(flightNumber: "LX 39", airline: "SWISS", aircraft: "Boeing 777-300ER", fromIata: "SFO", toIata: "ZRH", depTimeLocal: "19:35", arrTimeLocal: "15:40", arrivalDayOffset: 1, durationLabel: "11h 05m"),
        FlightScheduleRecord(flightNumber: "UA 44", airline: "United", aircraft: "Boeing 777-200ER", fromIata: "SFO", toIata: "ZRH", depTimeLocal: "14:10", arrTimeLocal: "10:15", arrivalDayOffset: 1, durationLabel: "11h 05m"),
        FlightScheduleRecord(flightNumber: "LX 38", airline: "SWISS", aircraft: "Boeing 777-300ER", fromIata: "ZRH", toIata: "SFO", depTimeLocal: "13:15", arrTimeLocal: "16:25", arrivalDayOffset: 0, durationLabel: "12h 10m"),
        FlightScheduleRecord(flightNumber: "UA 45", airline: "United", aircraft: "Boeing 777-200ER", fromIata: "ZRH", toIata: "SFO", depTimeLocal: "09:50", arrTimeLocal: "13:10", arrivalDayOffset: 0, durationLabel: "12h 20m"),
        FlightScheduleRecord(flightNumber: "B6 616", airline: "JetBlue", aircraft: "A321 Mint", fromIata: "SFO", toIata: "JFK", depTimeLocal: "08:30", arrTimeLocal: "17:05", arrivalDayOffset: 0, durationLabel: "5h 35m"),
        FlightScheduleRecord(flightNumber: "DL 442", airline: "Delta", aircraft: "Boeing 767-300ER", fromIata: "SFO", toIata: "JFK", depTimeLocal: "13:15", arrTimeLocal: "21:55", arrivalDayOffset: 0, durationLabel: "5h 40m"),
        FlightScheduleRecord(flightNumber: "AA 16", airline: "American", aircraft: "A321T", fromIata: "SFO", toIata: "JFK", depTimeLocal: "11:00", arrTimeLocal: "19:40", arrivalDayOffset: 0, durationLabel: "5h 40m"),
        FlightScheduleRecord(flightNumber: "B6 416", airline: "JetBlue", aircraft: "A321 Mint", fromIata: "SFO", toIata: "JFK", depTimeLocal: "21:45", arrTimeLocal: "06:15", arrivalDayOffset: 1, durationLabel: "5h 30m"),
        FlightScheduleRecord(flightNumber: "B6 115", airline: "JetBlue", aircraft: "A321 Mint", fromIata: "JFK", toIata: "SFO", depTimeLocal: "08:45", arrTimeLocal: "12:25", arrivalDayOffset: 0, durationLabel: "6h 40m"),
        FlightScheduleRecord(flightNumber: "DL 461", airline: "Delta", aircraft: "Boeing 767-300ER", fromIata: "JFK", toIata: "SFO", depTimeLocal: "09:30", arrTimeLocal: "13:05", arrivalDayOffset: 0, durationLabel: "6h 35m"),
        FlightScheduleRecord(flightNumber: "AA 177", airline: "American", aircraft: "A321T", fromIata: "JFK", toIata: "SFO", depTimeLocal: "15:30", arrTimeLocal: "19:05", arrivalDayOffset: 0, durationLabel: "6h 35m"),
        FlightScheduleRecord(flightNumber: "UA 1906", airline: "United", aircraft: "Boeing 757-200", fromIata: "SFO", toIata: "EWR", depTimeLocal: "08:00", arrTimeLocal: "16:35", arrivalDayOffset: 0, durationLabel: "5h 35m"),
        FlightScheduleRecord(flightNumber: "UA 1756", airline: "United", aircraft: "Boeing 777-200", fromIata: "EWR", toIata: "SFO", depTimeLocal: "10:00", arrTimeLocal: "13:30", arrivalDayOffset: 0, durationLabel: "6h 30m"),
        FlightScheduleRecord(flightNumber: "LX 15", airline: "SWISS", aircraft: "A330-300", fromIata: "JFK", toIata: "ZRH", depTimeLocal: "21:00", arrTimeLocal: "10:50", arrivalDayOffset: 1, durationLabel: "7h 50m"),
        FlightScheduleRecord(flightNumber: "LX 14", airline: "SWISS", aircraft: "A330-300", fromIata: "ZRH", toIata: "JFK", depTimeLocal: "13:05", arrTimeLocal: "16:10", arrivalDayOffset: 0, durationLabel: "9h 05m"),
        FlightScheduleRecord(flightNumber: "BA 286", airline: "British Airways", aircraft: "A380", fromIata: "SFO", toIata: "LHR", depTimeLocal: "19:15", arrTimeLocal: "13:35", arrivalDayOffset: 1, durationLabel: "10h 20m"),
        FlightScheduleRecord(flightNumber: "NH 7", airline: "ANA", aircraft: "Boeing 777-300ER", fromIata: "SFO", toIata: "NRT", depTimeLocal: "12:10", arrTimeLocal: "16:25", arrivalDayOffset: 1, durationLabel: "11h 15m"),
    ]

    public static func nonstops(from: String, to: String) -> [FlightScheduleRecord] {
        let f = from.uppercased()
        let t = to.uppercased()
        return commonNonstops.filter { $0.fromIata == f && $0.toIata == t }
    }

    public static let presets: [PresetTripTemplate] = [
        PresetTripTemplate(
            id: "sfo-zrh",
            label: "SFO → ZRH",
            tagline: "LX 39 · +9h Eastward Advance",
            build: { now in
                let tz = TimeZone(identifier: "America/Los_Angeles") ?? .gmt
                let dep = TimezoneMath.addCalendarDays(TimezoneMath.formatDateString(now, in: tz), days: 2)
                let arr = TimezoneMath.addCalendarDays(dep, days: 1)
                return TripConfig(
                    id: "preset-sfo-zrh",
                    name: "San Francisco → Zurich",
                    legs: [
                        FlightLeg(
                            id: "leg-1", fromIata: "SFO", toIata: "ZRH",
                            departureLocal: "\(dep)T19:35", arrivalLocal: "\(arr)T15:40",
                            flightNumber: "LX 39", airline: "SWISS", aircraft: "Boeing 777-300ER"
                        )
                    ],
                    preShiftDays: 2,
                    strategy: .auto
                )
            }
        ),
        PresetTripTemplate(
            id: "zrh-sfo",
            label: "ZRH → SFO",
            tagline: "LX 38 · −9h Westward Delay",
            build: { now in
                let tz = TimeZone(identifier: "Europe/Zurich") ?? .gmt
                let dep = TimezoneMath.addCalendarDays(TimezoneMath.formatDateString(now, in: tz), days: 2)
                return TripConfig(
                    id: "preset-zrh-sfo",
                    name: "Zurich → San Francisco",
                    legs: [
                        FlightLeg(
                            id: "leg-1", fromIata: "ZRH", toIata: "SFO",
                            departureLocal: "\(dep)T13:15", arrivalLocal: "\(dep)T16:25",
                            flightNumber: "LX 38", airline: "SWISS", aircraft: "Boeing 777-300ER"
                        )
                    ],
                    preShiftDays: 2,
                    strategy: .auto
                )
            }
        ),
        PresetTripTemplate(
            id: "sfo-nyc",
            label: "SFO → NYC",
            tagline: "B6 616 · +3h Transcon Advance",
            build: { now in
                let tz = TimeZone(identifier: "America/Los_Angeles") ?? .gmt
                let dep = TimezoneMath.addCalendarDays(TimezoneMath.formatDateString(now, in: tz), days: 1)
                return TripConfig(
                    id: "preset-sfo-nyc",
                    name: "San Francisco → New York",
                    legs: [
                        FlightLeg(
                            id: "leg-1", fromIata: "SFO", toIata: "JFK",
                            departureLocal: "\(dep)T08:30", arrivalLocal: "\(dep)T17:05",
                            flightNumber: "B6 616", airline: "JetBlue", aircraft: "A321 Mint"
                        )
                    ],
                    preShiftDays: 1,
                    strategy: .auto
                )
            }
        ),
        PresetTripTemplate(
            id: "nyc-sfo",
            label: "NYC → SFO",
            tagline: "B6 115 · −3h Transcon Delay",
            build: { now in
                let tz = TimeZone(identifier: "America/New_York") ?? .gmt
                let dep = TimezoneMath.addCalendarDays(TimezoneMath.formatDateString(now, in: tz), days: 1)
                return TripConfig(
                    id: "preset-nyc-sfo",
                    name: "New York → San Francisco",
                    legs: [
                        FlightLeg(
                            id: "leg-1", fromIata: "JFK", toIata: "SFO",
                            departureLocal: "\(dep)T08:45", arrivalLocal: "\(dep)T12:25",
                            flightNumber: "B6 115", airline: "JetBlue", aircraft: "A321 Mint"
                        )
                    ],
                    preShiftDays: 1,
                    strategy: .auto
                )
            }
        ),
    ]
}

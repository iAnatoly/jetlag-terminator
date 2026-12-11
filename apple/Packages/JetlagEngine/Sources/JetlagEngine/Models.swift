import Foundation

public enum Chronotype: String, Codable, CaseIterable, Sendable, Identifiable {
    case early
    case moderateEarly = "moderate-early"
    case intermediate
    case moderateLate = "moderate-late"
    case late

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .early: return "Early Lark"
        case .moderateEarly: return "Mild Early"
        case .intermediate: return "Balanced"
        case .moderateLate: return "Mild Owl"
        case .late: return "Night Owl"
        }
    }

    public var phaseOffsetHours: Double {
        switch self {
        case .early: return -0.4
        case .moderateEarly: return -0.2
        case .intermediate: return 0.0
        case .moderateLate: return 0.25
        case .late: return 0.5
        }
    }
}

public enum ShiftDirection: String, Codable, Sendable {
    case advance
    case delay
    case stayHome = "stay-home"
}

public enum StrategyMode: String, Codable, CaseIterable, Sendable, Identifiable {
    case auto
    case advance
    case delay
    case stayHome = "stay-home"

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .auto: return "Auto Optimal"
        case .advance: return "Force Phase Advance"
        case .delay: return "Force Phase Delay"
        case .stayHome: return "Stay on Home Time"
        }
    }
}

public enum CueCategory: String, Codable, CaseIterable, Sendable, Identifiable {
    case seekLight = "seek-light"
    case avoidLight = "avoid-light"
    case sleep
    case melatonin
    case caffeineWindow = "caffeine-window"
    case caffeineCutoff = "caffeine-cutoff"
    case nap
    case mealFast = "meal-fast"
    case mealAnchor = "meal-anchor"
    case exercise
    case flight

    public var id: String { rawValue }

    public var sfSymbol: String {
        switch self {
        case .seekLight: return "sun.max.fill"
        case .avoidLight: return "sunglasses.fill"
        case .sleep: return "moon.zzz.fill"
        case .melatonin: return "pills.fill"
        case .caffeineWindow: return "cup.and.saucer.fill"
        case .caffeineCutoff: return "nosign"
        case .nap: return "cloud.moon.fill"
        case .mealFast: return "timer"
        case .mealAnchor: return "fork.knife"
        case .exercise: return "figure.run"
        case .flight: return "airplane"
        }
    }

    public var atmosphere: CircadianAtmosphere {
        switch self {
        case .seekLight, .caffeineWindow, .mealAnchor, .exercise:
            return .solar
        case .avoidLight, .melatonin:
            return .dusk
        case .sleep, .nap:
            return .night
        case .caffeineCutoff, .mealFast, .flight:
            return .amber
        }
    }

    public var physiologicalRank: Int {
        switch self {
        case .sleep: return 0
        case .avoidLight: return 1
        case .seekLight: return 2
        case .melatonin: return 3
        case .nap: return 4
        case .mealAnchor: return 5
        case .exercise: return 6
        case .caffeineCutoff: return 7
        case .flight: return 8
        case .caffeineWindow: return 9
        case .mealFast: return 10
        }
    }
}

public enum CircadianAtmosphere: String, Codable, CaseIterable, Sendable, Identifiable {
    case solar
    case amber
    case dusk
    case night

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .solar: return "Solar · Seek Bright Light"
        case .amber: return "Transition · Steady Rhythm"
        case .dusk: return "Dusk Shield · Avoid Light"
        case .night: return "Deep Night · Core Sleep"
        }
    }
}

public enum TimeDisplayMode: String, Codable, CaseIterable, Sendable, Identifiable {
    case adaptive
    case origin
    case destination
    case dual

    public var id: String { rawValue }
}

public struct Airport: Codable, Hashable, Sendable, Identifiable {
    public var id: String { iata }
    public let iata: String
    public let city: String
    public let country: String
    public let name: String
    public let timeZoneIdentifier: String
    public let lat: Double
    public let lon: Double

    public var timeZone: TimeZone {
        TimeZone(identifier: timeZoneIdentifier) ?? .gmt
    }

    public init(
        iata: String,
        city: String,
        country: String,
        name: String,
        timeZoneIdentifier: String,
        lat: Double,
        lon: Double
    ) {
        self.iata = iata
        self.city = city
        self.country = country
        self.name = name
        self.timeZoneIdentifier = timeZoneIdentifier
        self.lat = lat
        self.lon = lon
    }
}

public struct UserProfile: Codable, Equatable, Sendable {
    public var habitualBedHour: Double
    public var habitualWakeHour: Double
    public var chronotype: Chronotype
    public var useMelatonin: Bool
    public var melatoninDoseMg: Double
    public var useCaffeine: Bool
    public var caffeineCutoffHours: Double
    public var useNaps: Bool
    public var useMealTiming: Bool
    public var useExercise: Bool

    public static let `default` = UserProfile(
        habitualBedHour: 23.0,
        habitualWakeHour: 7.0,
        chronotype: .intermediate,
        useMelatonin: true,
        melatoninDoseMg: 0.5,
        useCaffeine: true,
        caffeineCutoffHours: 8.0,
        useNaps: true,
        useMealTiming: true,
        useExercise: true
    )

    public init(
        habitualBedHour: Double,
        habitualWakeHour: Double,
        chronotype: Chronotype,
        useMelatonin: Bool,
        melatoninDoseMg: Double,
        useCaffeine: Bool,
        caffeineCutoffHours: Double,
        useNaps: Bool,
        useMealTiming: Bool,
        useExercise: Bool
    ) {
        self.habitualBedHour = habitualBedHour
        self.habitualWakeHour = habitualWakeHour
        self.chronotype = chronotype
        self.useMelatonin = useMelatonin
        self.melatoninDoseMg = melatoninDoseMg
        self.useCaffeine = useCaffeine
        self.caffeineCutoffHours = caffeineCutoffHours
        self.useNaps = useNaps
        self.useMealTiming = useMealTiming
        self.useExercise = useExercise
    }
}

public struct FlightLeg: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var fromIata: String
    public var toIata: String
    /// Local wall-clock ISO string "YYYY-MM-DDTHH:mm" in origin timezone
    public var departureLocal: String
    /// Local wall-clock ISO string "YYYY-MM-DDTHH:mm" in destination timezone
    public var arrivalLocal: String
    public var flightNumber: String?
    public var airline: String?
    public var aircraft: String?

    public init(
        id: String = UUID().uuidString,
        fromIata: String,
        toIata: String,
        departureLocal: String,
        arrivalLocal: String,
        flightNumber: String? = nil,
        airline: String? = nil,
        aircraft: String? = nil
    ) {
        self.id = id
        self.fromIata = fromIata
        self.toIata = toIata
        self.departureLocal = departureLocal
        self.arrivalLocal = arrivalLocal
        self.flightNumber = flightNumber
        self.airline = airline
        self.aircraft = aircraft
    }
}

public struct TripConfig: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var legs: [FlightLeg]
    public var preShiftDays: Int
    public var strategy: StrategyMode

    public init(
        id: String = UUID().uuidString,
        name: String,
        legs: [FlightLeg],
        preShiftDays: Int = 2,
        strategy: StrategyMode = .auto
    ) {
        self.id = id
        self.name = name
        self.legs = legs
        self.preShiftDays = preShiftDays
        self.strategy = strategy
    }
}

public enum DeviationType: String, Codable, CaseIterable, Sendable, Identifiable {
    case unexpectedLight = "unexpected-light"
    case missedLight = "missed-light"
    case sleptLater = "slept-later"
    case sleptEarlier = "slept-earlier"
    case skippedMelatonin = "skipped-melatonin"

    public var id: String { rawValue }

    public var title: String {
        switch self {
        case .unexpectedLight: return "Unexpected bright light"
        case .missedLight: return "Missed scheduled light"
        case .sleptLater: return "Slept later than planned"
        case .sleptEarlier: return "Slept earlier than planned"
        case .skippedMelatonin: return "Skipped melatonin"
        }
    }

    public var defaultHours: Double {
        switch self {
        case .unexpectedLight: return 1.5
        case .missedLight: return 2.0
        case .sleptLater: return 1.5
        case .sleptEarlier: return 1.5
        case .skippedMelatonin: return 1.0
        }
    }
}

public struct DeviationLog: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var dayIndex: Int
    public var type: DeviationType
    public var hours: Double
    public var note: String?
    public var timestamp: Date

    public init(
        id: String = UUID().uuidString,
        dayIndex: Int,
        type: DeviationType,
        hours: Double,
        note: String? = nil,
        timestamp: Date = Date()
    ) {
        self.id = id
        self.dayIndex = dayIndex
        self.type = type
        self.hours = hours
        self.note = note
        self.timestamp = timestamp
    }
}

public struct CircadianCue: Codable, Equatable, Sendable, Identifiable {
    public let id: String
    public let dayIndex: Int
    public let category: CueCategory
    public let title: String
    public let shortLabel: String
    public let startDate: Date
    public let endDate: Date
    public let isPointEvent: Bool
    public let guidance: String
    public let scienceNote: String
    public let intensity: String?
    public let inFlight: Bool
    public let contextTimeZoneIdentifier: String
    public let priority: Int

    public var contextTimeZone: TimeZone {
        TimeZone(identifier: contextTimeZoneIdentifier) ?? .gmt
    }
}

public struct PhasePoint: Codable, Equatable, Sendable {
    public let dayIndex: Int
    public let dateLabel: String
    public let dayLabel: String
    public let isPreShift: Bool
    public let isTravelDay: Bool
    public let isReturnDay: Bool
    public let activeDirection: ShiftDirection
    public let cbtMinUtcHour: Double
    public let cbtMinDestHour: Double
    public let cbtMinOriginHour: Double
    public let dlmoDestHour: Double
    public let targetCbtMinDestHour: Double
    public let remainingShiftHours: Double
    public let dailyShiftHours: Double
    public let adaptationPercent: Int
    public let contextTimeZoneIdentifier: String
    public let deviationAdjustmentHours: Double
    public let cumulativeDeviationHours: Double
}

public struct DayPlan: Codable, Equatable, Sendable, Identifiable {
    public var id: Int { dayIndex }
    public let dayIndex: Int
    public let dateStr: String
    public let title: String
    public let subtitle: String
    public let contextTimeZoneIdentifier: String
    public let contextCity: String
    public let phase: PhasePoint
    public let cues: [CircadianCue]
    public let flightsOnDay: [FlightLeg]
}

public struct DirectionAnalysis: Codable, Equatable, Sendable {
    public let rawEastwardDeltaHours: Double
    public let advanceHours: Double
    public let delayHours: Double
    public let estimatedAdvanceDays: Double
    public let estimatedDelayDays: Double
    public let recommendedDirection: ShiftDirection
    public let chosenDirection: ShiftDirection
    public let stayHomeRecommended: Bool
    public let isZeroShift: Bool
    public let tripDurationHours: Double?
    public let rationale: String
}

public struct BaselineMarkers: Codable, Equatable, Sendable {
    public let dlmoOriginHour: Double
    public let cbtMinOriginHour: Double
    public let sleepDurationHours: Double
    public let dlmoToCbtMinGapHours: Double
}

public struct ProtocolPlan: Codable, Equatable, Sendable {
    public let trip: TripConfig
    public let profile: UserProfile
    public let originAirport: Airport
    public let destinationAirport: Airport
    public let direction: DirectionAnalysis
    public let days: [DayPlan]
    public let allCues: [CircadianCue]
    public let baseline: BaselineMarkers
    public let daysToAdapt: Int
    public let estimatedSymptomReductionPct: Int
    public let deviations: [DeviationLog]
    public let scheduleWarnings: [String]
}

public struct LiveCircadianState: Equatable, Sendable {
    public let atmosphere: CircadianAtmosphere
    public let activeCues: [CircadianCue]
    public let primaryCue: CircadianCue?
    public let upcomingSteps: [CircadianCue]
    public let activeDayIndex: Int
    public let adaptationPercent: Int
}

/// Compact per-day phase marker for rendering the CBTmin/DLMO trajectory in Widgets & Apple Watch.
public struct PhaseCurveDaySample: Codable, Equatable, Sendable, Identifiable {
    public var id: Int { dayIndex }
    public let dayIndex: Int
    public let dayLabel: String
    public let date: Date
    public let cbtMinDestHour: Double
    public let dlmoDestHour: Double
    public let targetCbtMinDestHour: Double
    public let adaptationPercent: Int
    public let isTravelDay: Bool

    public init(
        dayIndex: Int,
        dayLabel: String,
        date: Date,
        cbtMinDestHour: Double,
        dlmoDestHour: Double,
        targetCbtMinDestHour: Double,
        adaptationPercent: Int,
        isTravelDay: Bool
    ) {
        self.dayIndex = dayIndex
        self.dayLabel = dayLabel
        self.date = date
        self.cbtMinDestHour = cbtMinDestHour
        self.dlmoDestHour = dlmoDestHour
        self.targetCbtMinDestHour = targetCbtMinDestHour
        self.adaptationPercent = adaptationPercent
        self.isTravelDay = isTravelDay
    }
}

/// Compact snapshot synced to App Group UserDefaults & WatchConnectivity for Widgets & Apple Watch.
public struct WidgetSnapshot: Codable, Equatable, Sendable {
    public let updatedAt: Date
    public let tripName: String
    public let originIata: String
    public let destinationIata: String
    public let destinationTimeZoneIdentifier: String
    public let chosenDirection: ShiftDirection
    public let strategyBadge: String
    public let adaptationPercent: Int
    public let cbtMinDestHour: Double
    public let targetCbtMinDestHour: Double
    public let cbtMinDestLabel: String
    public let remainingShiftHours: Double
    public let phaseSeries: [PhaseCurveDaySample]
    /// Next 48 hours of cues so WidgetKit TimelineProviders can schedule exact per-minute transitions
    public let cues: [CircadianCue]
    public let completedCueIds: [String]

    public var destinationTimeZone: TimeZone {
        TimeZone(identifier: destinationTimeZoneIdentifier) ?? .gmt
    }

    public init(
        updatedAt: Date,
        tripName: String,
        originIata: String,
        destinationIata: String,
        destinationTimeZoneIdentifier: String = "UTC",
        chosenDirection: ShiftDirection = .advance,
        strategyBadge: String,
        adaptationPercent: Int,
        cbtMinDestHour: Double = 4.5,
        targetCbtMinDestHour: Double = 4.5,
        cbtMinDestLabel: String,
        remainingShiftHours: Double,
        phaseSeries: [PhaseCurveDaySample] = [],
        cues: [CircadianCue],
        completedCueIds: [String]
    ) {
        self.updatedAt = updatedAt
        self.tripName = tripName
        self.originIata = originIata
        self.destinationIata = destinationIata
        self.destinationTimeZoneIdentifier = destinationTimeZoneIdentifier
        self.chosenDirection = chosenDirection
        self.strategyBadge = strategyBadge
        self.adaptationPercent = adaptationPercent
        self.cbtMinDestHour = cbtMinDestHour
        self.targetCbtMinDestHour = targetCbtMinDestHour
        self.cbtMinDestLabel = cbtMinDestLabel
        self.remainingShiftHours = remainingShiftHours
        self.phaseSeries = phaseSeries
        self.cues = cues
        self.completedCueIds = completedCueIds
    }

    private enum CodingKeys: String, CodingKey {
        case updatedAt, tripName, originIata, destinationIata, destinationTimeZoneIdentifier
        case chosenDirection, strategyBadge, adaptationPercent
        case cbtMinDestHour, targetCbtMinDestHour, cbtMinDestLabel, remainingShiftHours
        case phaseSeries, cues, completedCueIds
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        updatedAt = try c.decode(Date.self, forKey: .updatedAt)
        tripName = try c.decode(String.self, forKey: .tripName)
        originIata = try c.decode(String.self, forKey: .originIata)
        destinationIata = try c.decode(String.self, forKey: .destinationIata)
        destinationTimeZoneIdentifier = try c.decodeIfPresent(String.self, forKey: .destinationTimeZoneIdentifier) ?? "UTC"
        chosenDirection = try c.decodeIfPresent(ShiftDirection.self, forKey: .chosenDirection) ?? .advance
        strategyBadge = try c.decode(String.self, forKey: .strategyBadge)
        adaptationPercent = try c.decode(Int.self, forKey: .adaptationPercent)
        cbtMinDestHour = try c.decodeIfPresent(Double.self, forKey: .cbtMinDestHour) ?? 4.5
        targetCbtMinDestHour = try c.decodeIfPresent(Double.self, forKey: .targetCbtMinDestHour) ?? 4.5
        cbtMinDestLabel = try c.decode(String.self, forKey: .cbtMinDestLabel)
        remainingShiftHours = try c.decode(Double.self, forKey: .remainingShiftHours)
        phaseSeries = try c.decodeIfPresent([PhaseCurveDaySample].self, forKey: .phaseSeries) ?? []
        cues = try c.decode([CircadianCue].self, forKey: .cues)
        completedCueIds = try c.decode([String].self, forKey: .completedCueIds)
    }

    /// Signed hours relative to today's CBTmin in [-12, +12) for positioning the live NOW vertical line on the PRC curve.
    public func relativeHourFromCbtMin(at date: Date) -> Double {
        let activeCbt = activeCbtMinDestHour(at: date)
        let destHour = TimezoneMath.fractionalHour(of: date, in: destinationTimeZone)
        var rel = destHour - activeCbt
        while rel >= 12.0 { rel -= 24.0 }
        while rel < -12.0 { rel += 24.0 }
        return rel
    }

    public func activeCbtMinDestHour(at date: Date) -> Double {
        guard !phaseSeries.isEmpty else { return cbtMinDestHour }
        // Nearest sample in phaseSeries to `date`
        if let nearest = phaseSeries.min(by: { abs($0.date.timeIntervalSince(date)) < abs($1.date.timeIntervalSince(date)) }) {
            return nearest.cbtMinDestHour
        }
        return cbtMinDestHour
    }

    /// Fractional position [0, 1] of `date` across the multi-day phase trajectory.
    public func tripProgressFraction(at date: Date) -> Double {
        guard let first = phaseSeries.first, let last = phaseSeries.last,
              last.date > first.date
        else { return 0.0 }
        let span = last.date.timeIntervalSince(first.date)
        let raw = date.timeIntervalSince(first.date) / span
        return min(1.0, max(0.0, raw))
    }

    public func liveState(at date: Date) -> LiveCircadianState {
        let completed = Set(completedCueIds)
        let active = cues
            .filter { date >= $0.startDate && date <= $0.endDate && !completed.contains($0.id) }
            .sorted {
                if $0.category.physiologicalRank != $1.category.physiologicalRank {
                    return $0.category.physiologicalRank < $1.category.physiologicalRank
                }
                return $0.startDate < $1.startDate
            }

        let upcoming = cues
            .filter { $0.startDate > date && !completed.contains($0.id) }
            .sorted { $0.startDate < $1.startDate }

        let atmosphere: CircadianAtmosphere
        if active.contains(where: { $0.category == .sleep }) {
            atmosphere = .night
        } else if active.contains(where: { $0.category == .avoidLight || $0.category == .melatonin }) {
            atmosphere = .dusk
        } else if active.contains(where: { $0.category == .seekLight || $0.category == .exercise }) {
            atmosphere = .solar
        } else {
            atmosphere = active.first?.category.atmosphere ?? upcoming.first?.category.atmosphere ?? .amber
        }

        return LiveCircadianState(
            atmosphere: atmosphere,
            activeCues: active,
            primaryCue: active.first,
            upcomingSteps: Array(upcoming.prefix(6)),
            activeDayIndex: active.first?.dayIndex ?? upcoming.first?.dayIndex ?? 0,
            adaptationPercent: adaptationPercent
        )
    }
}

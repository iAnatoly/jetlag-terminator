import Foundation

public struct PersistedAppState: Codable, Equatable, Sendable {
    public var profile: UserProfile
    public var trip: TripConfig
    public var deviations: [DeviationLog]
    public var completedCueIds: [String]
    public var timeDisplayMode: TimeDisplayMode
    public var use24hClock: Bool

    public static func defaultState(now: Date = Date()) -> PersistedAppState {
        PersistedAppState(
            profile: .default,
            trip: AirportCatalog.presets[0].build(now),
            deviations: [],
            completedCueIds: [],
            timeDisplayMode: .adaptive,
            use24hClock: false
        )
    }

    public init(
        profile: UserProfile,
        trip: TripConfig,
        deviations: [DeviationLog],
        completedCueIds: [String],
        timeDisplayMode: TimeDisplayMode,
        use24hClock: Bool
    ) {
        self.profile = profile
        self.trip = trip
        self.deviations = deviations
        self.completedCueIds = completedCueIds
        self.timeDisplayMode = timeDisplayMode
        self.use24hClock = use24hClock
    }
}

/// Shared App Group persistence powering iPhone App, iOS Widgets, Apple Watch App, and Watch Widgets.
public enum SharedStore {
    public static let appGroupIdentifier = "group.dev.toly.jetlagterminator"
    private static let stateKey = "jetlag.state.v1"
    private static let snapshotKey = "jetlag.widget.snapshot.v1"

    private static var defaults: UserDefaults {
        UserDefaults(suiteName: appGroupIdentifier) ?? .standard
    }

    public static func loadState(now: Date = Date()) -> PersistedAppState {
        guard let data = defaults.data(forKey: stateKey) else {
            return .defaultState(now: now)
        }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        guard let decoded = try? decoder.decode(PersistedAppState.self, from: data),
              !decoded.trip.legs.isEmpty
        else {
            return .defaultState(now: now)
        }
        return decoded
    }

    public static func saveState(_ state: PersistedAppState, snapshot: WidgetSnapshot) {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        if let stateData = try? encoder.encode(state) {
            defaults.set(stateData, forKey: stateKey)
        }
        if let snapData = try? encoder.encode(snapshot) {
            defaults.set(snapData, forKey: snapshotKey)
        }
    }

    public static func saveSnapshot(_ snapshot: WidgetSnapshot) {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        if let data = try? encoder.encode(snapshot) {
            defaults.set(data, forKey: snapshotKey)
        }
    }

    public static func loadSnapshot(now: Date = Date()) -> WidgetSnapshot {
        if let data = defaults.data(forKey: snapshotKey) {
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .iso8601
            if let snap = try? decoder.decode(WidgetSnapshot.self, from: data) {
                return snap
            }
        }
        // Fallback: synthesize a live snapshot from saved or default state so widgets are never blank
        let state = loadState(now: now)
        let plan = CircadianEngine.generateProtocol(
            trip: state.trip,
            profile: state.profile,
            deviations: state.deviations,
            now: now
        )
        return CircadianEngine.buildWidgetSnapshot(
            from: plan,
            completedCueIds: state.completedCueIds,
            now: now
        )
    }

    public static func loadSnapshot(presetId: String?, now: Date = Date()) -> WidgetSnapshot {
        guard let presetId, !presetId.isEmpty,
              let preset = AirportCatalog.presets.first(where: { $0.id == presetId })
        else {
            return loadSnapshot(now: now)
        }
        let trip = preset.build(now)
        let plan = CircadianEngine.generateProtocol(
            trip: trip,
            profile: .default,
            deviations: [],
            now: now
        )
        return CircadianEngine.buildWidgetSnapshot(
            from: plan,
            completedCueIds: [],
            now: now
        )
    }

    public static func encodeSnapshotPayload(_ snapshot: WidgetSnapshot) -> Data? {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return try? encoder.encode(snapshot)
    }

    public static func decodeSnapshotPayload(_ data: Data) -> WidgetSnapshot? {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(WidgetSnapshot.self, from: data)
    }
}

import Foundation
import Observation
import WidgetKit
import JetlagEngine

@MainActor
@Observable
final class AppStore {
    var state: PersistedAppState
    var selectedDayIndex: Int = 0
    var atmosphereOverride: CircadianAtmosphere? = nil
    var notificationsEnabled: Bool = false

    private(set) var plan: ProtocolPlan
    private(set) var liveState: LiveCircadianState

    init() {
        let now = Date()
        let loaded = SharedStore.loadState(now: now)
        self.state = loaded
        let initialPlan = CircadianEngine.generateProtocol(
            trip: loaded.trip,
            profile: loaded.profile,
            deviations: loaded.deviations,
            now: now
        )
        self.plan = initialPlan
        let live = CircadianEngine.liveState(
            for: initialPlan,
            at: now,
            completedCueIds: Set(loaded.completedCueIds)
        )
        self.liveState = live
        self.selectedDayIndex = live.activeDayIndex

        WatchSyncManager.shared.onWatchCueCompleted = { [weak self] cueId in
            Task { @MainActor in
                self?.toggleCueCompleted(cueId)
            }
        }
        WatchSyncManager.shared.onWatchDeviationLogged = { [weak self] dev in
            Task { @MainActor in
                self?.addDeviation(dev)
            }
        }
        WatchSyncManager.shared.activate()
        syncOutputs(now: now)
    }

    var effectiveAtmosphere: CircadianAtmosphere {
        atmosphereOverride ?? liveState.atmosphere
    }

    var selectedDay: DayPlan {
        let idx = min(max(0, selectedDayIndex), max(0, plan.days.count - 1))
        return plan.days[idx]
    }

    func rebuildAndPersist(resetProgress: Bool = false) {
        let now = Date()
        if resetProgress {
            state.deviations = []
            state.completedCueIds = []
            selectedDayIndex = 0
        }
        plan = CircadianEngine.generateProtocol(
            trip: state.trip,
            profile: state.profile,
            deviations: state.deviations,
            now: now
        )
        liveState = CircadianEngine.liveState(
            for: plan,
            at: now,
            completedCueIds: Set(state.completedCueIds)
        )
        if selectedDayIndex >= plan.days.count {
            selectedDayIndex = max(0, plan.days.count - 1)
        }
        syncOutputs(now: now)
    }

    func selectPreset(_ presetId: String) {
        guard let template = AirportCatalog.presets.first(where: { $0.id == presetId }) else { return }
        state.trip = template.build(Date())
        rebuildAndPersist(resetProgress: true)
    }

    func toggleCueCompleted(_ cueId: String) {
        if let idx = state.completedCueIds.firstIndex(of: cueId) {
            state.completedCueIds.remove(at: idx)
        } else {
            state.completedCueIds.append(cueId)
        }
        rebuildAndPersist()
    }

    func addDeviation(_ deviation: DeviationLog) {
        state.deviations.append(deviation)
        rebuildAndPersist()
    }

    func removeDeviation(_ id: String) {
        state.deviations.removeAll { $0.id == id }
        rebuildAndPersist()
    }

    func enableNotifications() {
        NotificationScheduler.requestPermissionIfNeeded()
        notificationsEnabled = true
        NotificationScheduler.scheduleUpcoming(for: plan)
    }

    func exportIcsURL() -> URL? {
        let ics = ICSExporter.generate(for: plan)
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("jetlag-terminator-\(plan.originAirport.iata.lowercased())-\(plan.destinationAirport.iata.lowercased()).ics")
        try? ics.write(to: url, atomically: true, encoding: .utf8)
        return url
    }

    func resetAll() {
        state = .defaultState()
        atmosphereOverride = nil
        rebuildAndPersist(resetProgress: true)
    }

    private func syncOutputs(now: Date) {
        let snapshot = CircadianEngine.buildWidgetSnapshot(
            from: plan,
            completedCueIds: state.completedCueIds,
            now: now
        )
        SharedStore.saveState(state, snapshot: snapshot)
        WidgetCenter.shared.reloadAllTimelines()
        WatchSyncManager.shared.pushSnapshot(snapshot)
        if notificationsEnabled {
            NotificationScheduler.scheduleUpcoming(for: plan, now: now)
        }
    }
}

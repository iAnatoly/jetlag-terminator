import Foundation
import Observation
import WatchConnectivity
import WidgetKit
import JetlagEngine

@MainActor
@Observable
final class WatchStore: NSObject, WCSessionDelegate {
    var snapshot: WidgetSnapshot

    override init() {
        self.snapshot = SharedStore.loadSnapshot()
        super.init()
        activateSession()
    }

    var liveState: LiveCircadianState {
        snapshot.liveState(at: Date())
    }

    func activateSession() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        session.activate()
    }

    func toggleCueDone(_ cueId: String) {
        var ids = snapshot.completedCueIds
        if let idx = ids.firstIndex(of: cueId) {
            ids.remove(at: idx)
        } else {
            ids.append(cueId)
        }
        let updated = WidgetSnapshot(
            updatedAt: Date(),
            tripName: snapshot.tripName,
            originIata: snapshot.originIata,
            destinationIata: snapshot.destinationIata,
            destinationTimeZoneIdentifier: snapshot.destinationTimeZoneIdentifier,
            chosenDirection: snapshot.chosenDirection,
            strategyBadge: snapshot.strategyBadge,
            adaptationPercent: snapshot.adaptationPercent,
            cbtMinDestHour: snapshot.cbtMinDestHour,
            targetCbtMinDestHour: snapshot.targetCbtMinDestHour,
            cbtMinDestLabel: snapshot.cbtMinDestLabel,
            remainingShiftHours: snapshot.remainingShiftHours,
            phaseSeries: snapshot.phaseSeries,
            cues: snapshot.cues,
            completedCueIds: ids
        )
        snapshot = updated
        SharedStore.saveSnapshot(updated)
        WidgetCenter.shared.reloadAllTimelines()

        if WCSession.isSupported(), WCSession.default.activationState == .activated {
            WCSession.default.transferUserInfo(["toggleCueId": cueId])
        }
    }

    // MARK: - WCSessionDelegate

    nonisolated func session(
        _ session: WCSession,
        activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {}

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        applyPayload(applicationContext)
    }

    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        applyPayload(userInfo)
    }

    private nonisolated func applyPayload(_ payload: [String: Any]) {
        guard let data = payload["snapshot"] as? Data,
              let decoded = SharedStore.decodeSnapshotPayload(data)
        else { return }
        SharedStore.saveSnapshot(decoded)
        WidgetCenter.shared.reloadAllTimelines()
        Task { @MainActor in
            self.snapshot = decoded
        }
    }
}

import Foundation
import WatchConnectivity
import JetlagEngine

/// Bridges WidgetSnapshot updates from iPhone -> Apple Watch and receives quick cue check-offs back.
final class WatchSyncManager: NSObject, WCSessionDelegate, @unchecked Sendable {
    static let shared = WatchSyncManager()

    var onWatchCueCompleted: (@Sendable (String) -> Void)?
    var onWatchDeviationLogged: (@Sendable (DeviationLog) -> Void)?

    private override init() {
        super.init()
    }

    func activate() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        session.activate()
    }

    func pushSnapshot(_ snapshot: WidgetSnapshot) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated,
              let data = SharedStore.encodeSnapshotPayload(snapshot)
        else { return }

        let payload: [String: Any] = [
            "snapshot": data,
            "updatedAt": snapshot.updatedAt.timeIntervalSince1970,
        ]
        try? session.updateApplicationContext(payload)

        if session.isComplicationEnabled {
            session.transferCurrentComplicationUserInfo(payload)
        }
    }

    // MARK: - WCSessionDelegate

    func session(
        _ session: WCSession,
        activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {}

    #if os(iOS)
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }
    #endif

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        handleIncoming(message)
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        handleIncoming(userInfo)
    }

    private func handleIncoming(_ payload: [String: Any]) {
        if let cueId = payload["toggleCueId"] as? String {
            onWatchCueCompleted?(cueId)
        }
        if let devData = payload["deviation"] as? Data {
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .iso8601
            if let dev = try? decoder.decode(DeviationLog.self, from: devData) {
                onWatchDeviationLogged?(dev)
            }
        }
    }
}

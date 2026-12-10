import Foundation
import UserNotifications
import JetlagEngine

enum NotificationScheduler {
    static func requestPermissionIfNeeded() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
    }

    static func scheduleUpcoming(for plan: ProtocolPlan, now: Date = Date()) {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()

        let upcoming = plan.allCues
            .filter { cue in
                cue.startDate > now.addingTimeInterval(60) &&
                (cue.priority == 1 || cue.category == .melatonin || cue.category == .caffeineCutoff)
            }
            .prefix(32)

        for cue in upcoming {
            let content = UNMutableNotificationContent()
            content.title = cue.title
            content.body = cue.guidance
            content.sound = .default

            let fireDate = max(now.addingTimeInterval(15), cue.startDate.addingTimeInterval(-600))
            let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fireDate)
            let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
            let request = UNNotificationRequest(identifier: "jt-\(cue.id)", content: content, trigger: trigger)
            center.add(request)
        }
    }
}

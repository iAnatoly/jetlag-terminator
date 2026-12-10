import SwiftUI
import WidgetKit
import JetlagEngine

struct WatchCircadianEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
    let live: LiveCircadianState
}

/// Schedules exact per-transition entries across the next 24 hours so Apple Watch complications
/// and Smart Stack widgets flip right when each circadian adjustment step begins.
struct JetlagWatchTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> WatchCircadianEntry {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)
        return WatchCircadianEntry(date: now, snapshot: snap, live: snap.liveState(at: now))
    }

    func getSnapshot(in context: Context, completion: @escaping (WatchCircadianEntry) -> Void) {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)
        completion(WatchCircadianEntry(date: now, snapshot: snap, live: snap.liveState(at: now)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WatchCircadianEntry>) -> Void) {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)
        let horizon = now.addingTimeInterval(24 * 3600)

        var dates: Set<Date> = [now]
        for cue in snap.cues {
            if cue.startDate > now && cue.startDate <= horizon {
                dates.insert(cue.startDate)
            }
            if cue.endDate > now && cue.endDate <= horizon {
                dates.insert(cue.endDate.addingTimeInterval(1))
            }
        }

        let entries = dates.sorted().prefix(24).map { d in
            WatchCircadianEntry(date: d, snapshot: snap, live: snap.liveState(at: d))
        }
        let refresh = now.addingTimeInterval(4 * 3600)
        completion(Timeline(entries: entries, policy: .after(refresh)))
    }
}

struct JetlagWatchWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WatchCircadianEntry

    var body: some View {
        switch family {
        case .accessoryRectangular:
            rectangularSmartStackView
        case .accessoryCircular:
            circularComplicationView
        case .accessoryCorner:
            cornerComplicationView
        case .accessoryInline:
            inlineComplicationView
        default:
            rectangularSmartStackView
        }
    }

    /// Primary Apple Watch Smart Stack / Modular Face widget showing NOW + Next 2 Adjustment Steps.
    private var rectangularSmartStackView: some View {
        VStack(alignment: .leading, spacing: 2.5) {
            HStack(spacing: 4) {
                Text("\(entry.snapshot.originIata)→\(entry.snapshot.destinationIata)")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(.secondary)
                Spacer(minLength: 2)
                Text("\(entry.snapshot.adaptationPercent)%")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(.orange)
            }

            // Active Step ("NOW")
            if let primary = entry.live.primaryCue {
                HStack(spacing: 4) {
                    Image(systemName: primary.category.sfSymbol)
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(colorFor(primary.category))
                    Text(primary.shortLabel)
                        .font(.caption.weight(.bold))
                        .lineLimit(1)
                    Spacer(minLength: 2)
                    Text("NOW")
                        .font(.system(size: 9, weight: .bold, design: .monospaced))
                        .foregroundStyle(colorFor(primary.category))
                }
            }

            // Next Adjustment Steps
            let nextSteps = Array(entry.live.upcomingSteps.prefix(entry.live.primaryCue == nil ? 3 : 2))
            ForEach(nextSteps) { step in
                HStack(spacing: 4) {
                    Image(systemName: step.category.sfSymbol)
                        .font(.system(size: 10))
                        .foregroundStyle(colorFor(step.category))
                        .frame(width: 12)
                    Text(step.shortLabel)
                        .font(.system(size: 11, weight: .medium))
                        .lineLimit(1)
                    Spacer(minLength: 2)
                    Text(TimezoneMath.formatTime(step.startDate, in: step.contextTimeZone))
                        .font(.system(size: 10, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
            }
        }
        .containerBackground(.clear, for: .widget)
    }

    private var circularComplicationView: some View {
        let icon = entry.live.primaryCue?.category.sfSymbol
            ?? entry.live.upcomingSteps.first?.category.sfSymbol
            ?? "sun.max.fill"
        return Gauge(value: Double(entry.snapshot.adaptationPercent), in: 0...100) {
            Image(systemName: icon)
        } currentValueLabel: {
            Text("\(entry.snapshot.adaptationPercent)%")
                .font(.system(size: 11, weight: .bold, design: .monospaced))
        }
        .gaugeStyle(.accessoryCircular)
        .tint(Gradient(colors: [.orange, .cyan]))
        .containerBackground(.clear, for: .widget)
    }

    private var cornerComplicationView: some View {
        let next = entry.live.upcomingSteps.first ?? entry.live.primaryCue
        let icon = next?.category.sfSymbol ?? "sun.max.fill"
        let timeLabel = next.map { TimezoneMath.formatTime($0.startDate, in: $0.contextTimeZone) } ?? "\(entry.snapshot.adaptationPercent)%"
        return Image(systemName: icon)
            .font(.title3)
            .foregroundStyle(next.map { colorFor($0.category) } ?? .orange)
            .widgetLabel {
                Text("\(next?.shortLabel ?? "Synced") \(timeLabel)")
            }
            .containerBackground(.clear, for: .widget)
    }

    private var inlineComplicationView: some View {
        let primary = entry.live.primaryCue
        let next = entry.live.upcomingSteps.first
        let label: String
        if let p = primary, let n = next {
            label = "\(p.shortLabel) · Next: \(n.shortLabel) \(TimezoneMath.formatTime(n.startDate, in: n.contextTimeZone))"
        } else if let n = next {
            label = "Next: \(n.shortLabel) at \(TimezoneMath.formatTime(n.startDate, in: n.contextTimeZone))"
        } else {
            label = "\(entry.snapshot.originIata)→\(entry.snapshot.destinationIata) · \(entry.snapshot.adaptationPercent)%"
        }
        return Label(label, systemImage: primary?.category.sfSymbol ?? next?.category.sfSymbol ?? "sun.max.fill")
            .containerBackground(.clear, for: .widget)
    }

    private func colorFor(_ cat: CueCategory) -> Color {
        switch cat {
        case .seekLight, .caffeineWindow: return .orange
        case .avoidLight, .melatonin: return .purple
        case .sleep, .nap: return .indigo
        case .caffeineCutoff: return .red
        case .mealAnchor, .mealFast: return .green
        case .exercise: return .pink
        case .flight: return .cyan
        }
    }
}

@main
struct JetlagWatchWidgetBundle: WidgetBundle {
    var body: some Widget {
        JetlagWatchWidget()
    }
}

struct JetlagWatchWidget: Widget {
    let kind: String = "JetlagWatchWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: JetlagWatchTimelineProvider()) { entry in
            JetlagWatchWidgetView(entry: entry)
        }
        .configurationDisplayName("Next Adjustment Steps")
        .description("Shows your active circadian cue and next jet lag adjustment steps on Apple Watch.")
        .supportedFamilies([
            .accessoryRectangular,
            .accessoryCircular,
            .accessoryCorner,
            .accessoryInline,
        ])
    }
}

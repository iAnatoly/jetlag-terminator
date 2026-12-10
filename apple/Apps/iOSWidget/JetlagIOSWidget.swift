import SwiftUI
import WidgetKit
import JetlagEngine

struct CircadianTimelineEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
    let live: LiveCircadianState
}

struct JetlagIOSTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> CircadianTimelineEntry {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)
        return CircadianTimelineEntry(date: now, snapshot: snap, live: snap.liveState(at: now))
    }

    func getSnapshot(in context: Context, completion: @escaping (CircadianTimelineEntry) -> Void) {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)
        completion(CircadianTimelineEntry(date: now, snapshot: snap, live: snap.liveState(at: now)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CircadianTimelineEntry>) -> Void) {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)

        // Schedule exact timeline entries at every cue start/end transition over the next 24h
        let horizon = now.addingTimeInterval(24 * 3600)
        var transitionDates: Set<Date> = [now]
        for cue in snap.cues {
            if cue.startDate > now && cue.startDate <= horizon {
                transitionDates.insert(cue.startDate)
            }
            if cue.endDate > now && cue.endDate <= horizon {
                transitionDates.insert(cue.endDate.addingTimeInterval(1))
            }
        }

        let sortedDates = transitionDates.sorted().prefix(24)
        let entries = sortedDates.map { d in
            CircadianTimelineEntry(date: d, snapshot: snap, live: snap.liveState(at: d))
        }
        let nextRefresh = now.addingTimeInterval(6 * 3600)
        completion(Timeline(entries: entries, policy: .after(nextRefresh)))
    }
}

struct JetlagIOSWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: CircadianTimelineEntry

    var body: some View {
        switch family {
        case .systemSmall:
            smallView
        case .systemMedium:
            mediumView
        case .accessoryRectangular:
            lockScreenRectangular
        case .accessoryCircular:
            lockScreenCircular
        default:
            smallView
        }
    }

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("\(entry.snapshot.originIata)→\(entry.snapshot.destinationIata)")
                    .font(.caption2.monospaced().weight(.bold))
                    .foregroundStyle(.secondary)
                Spacer()
                Text("\(entry.snapshot.adaptationPercent)%")
                    .font(.caption2.monospaced().weight(.bold))
                    .foregroundStyle(.orange)
            }

            if let primary = entry.live.primaryCue {
                Image(systemName: primary.category.sfSymbol)
                    .font(.title3)
                    .foregroundStyle(colorFor(primary.category))
                Text(primary.shortLabel)
                    .font(.headline)
                    .lineLimit(1)
                Text("Until \(TimezoneMath.formatTime(primary.endDate, in: primary.contextTimeZone))")
                    .font(.caption2.monospaced())
                    .foregroundStyle(.secondary)
            }

            Spacer(minLength: 0)

            if let next = entry.live.upcomingSteps.first {
                Divider()
                HStack(spacing: 4) {
                    Image(systemName: next.category.sfSymbol)
                        .font(.caption2)
                        .foregroundStyle(colorFor(next.category))
                    Text("Next: \(next.shortLabel)")
                        .font(.caption2.weight(.medium))
                        .lineLimit(1)
                }
                Text(TimezoneMath.formatTime(next.startDate, in: next.contextTimeZone))
                    .font(.caption2.monospaced())
                    .foregroundStyle(.secondary)
            }
        }
        .containerBackground(.fill.tertiary, for: .widget)
    }

    private var mediumView: some View {
        HStack(spacing: 12) {
            // Left: Active Now
            VStack(alignment: .leading, spacing: 6) {
                Text("\(entry.snapshot.originIata) → \(entry.snapshot.destinationIata)")
                    .font(.caption2.monospaced().weight(.bold))
                    .foregroundStyle(.secondary)
                if let primary = entry.live.primaryCue {
                    Label(primary.shortLabel, systemImage: primary.category.sfSymbol)
                        .font(.headline)
                        .foregroundStyle(colorFor(primary.category))
                    Text(primary.guidance)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .lineLimit(3)
                } else {
                    Text(entry.snapshot.strategyBadge)
                        .font(.headline)
                }
                Spacer(minLength: 0)
                Text("Adapted \(entry.snapshot.adaptationPercent)% · CBTmin \(entry.snapshot.cbtMinDestLabel)")
                    .font(.caption2.monospaced())
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Divider()

            // Right: Next 3 Adjustment Steps
            VStack(alignment: .leading, spacing: 6) {
                Text("NEXT STEPS")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.secondary)
                ForEach(entry.live.upcomingSteps.prefix(3)) { step in
                    HStack(spacing: 6) {
                        Image(systemName: step.category.sfSymbol)
                            .font(.caption)
                            .foregroundStyle(colorFor(step.category))
                            .frame(width: 14)
                        Text(step.shortLabel)
                            .font(.caption.weight(.medium))
                            .lineLimit(1)
                        Spacer(minLength: 2)
                        Text(TimezoneMath.formatTime(step.startDate, in: step.contextTimeZone))
                            .font(.caption2.monospaced())
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .containerBackground(.fill.tertiary, for: .widget)
    }

    private var lockScreenRectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let primary = entry.live.primaryCue {
                Label("NOW: \(primary.shortLabel)", systemImage: primary.category.sfSymbol)
                    .font(.caption.weight(.bold))
                    .lineLimit(1)
            }
            ForEach(entry.live.upcomingSteps.prefix(2)) { step in
                HStack(spacing: 4) {
                    Image(systemName: step.category.sfSymbol)
                        .font(.caption2)
                    Text(step.shortLabel)
                        .font(.caption2)
                        .lineLimit(1)
                    Spacer(minLength: 2)
                    Text(TimezoneMath.formatTime(step.startDate, in: step.contextTimeZone))
                        .font(.caption2.monospaced())
                }
            }
        }
        .containerBackground(.clear, for: .widget)
    }

    private var lockScreenCircular: some View {
        let icon = entry.live.primaryCue?.category.sfSymbol ?? entry.live.upcomingSteps.first?.category.sfSymbol ?? "sun.max.fill"
        return Gauge(value: Double(entry.snapshot.adaptationPercent), in: 0...100) {
            Image(systemName: icon)
        } currentValueLabel: {
            Text("\(entry.snapshot.adaptationPercent)%")
                .font(.caption2.monospaced())
        }
        .gaugeStyle(.accessoryCircular)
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
struct JetlagIOSWidgetBundle: WidgetBundle {
    var body: some Widget {
        JetlagIOSWidget()
    }
}

struct JetlagIOSWidget: Widget {
    let kind: String = "JetlagIOSWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: JetlagIOSTimelineProvider()) { entry in
            JetlagIOSWidgetView(entry: entry)
        }
        .configurationDisplayName("Jetlag Terminator")
        .description("See your active circadian cue and next adjustment steps at a glance.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
    }
}

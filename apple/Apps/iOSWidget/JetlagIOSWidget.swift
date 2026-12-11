import SwiftUI
import WidgetKit
import AppIntents
import JetlagEngine

enum WidgetRouteOption: String, AppEnum {
    case synced
    case sfoZrh = "sfo-zrh"
    case zrhSfo = "zrh-sfo"
    case sfoNyc = "sfo-nyc"
    case nycSfo = "nyc-sfo"

    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Route")
    static let caseDisplayRepresentations: [WidgetRouteOption: DisplayRepresentation] = [
        .synced: "Synced from App",
        .sfoZrh: "SFO → ZRH",
        .zrhSfo: "ZRH → SFO",
        .sfoNyc: "SFO → NYC",
        .nycSfo: "NYC → SFO",
    ]

    var presetId: String? {
        self == .synced ? nil : rawValue
    }
}

struct SelectJetlagRouteIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Jetlag Route"
    static let description = IntentDescription("Choose synced trip or a quick preset route.")

    @Parameter(title: "Route", default: .synced)
    var route: WidgetRouteOption
}

struct CircadianTimelineEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
    let live: LiveCircadianState
}

struct JetlagIOSTimelineProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> CircadianTimelineEntry {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)
        return CircadianTimelineEntry(date: now, snapshot: snap, live: snap.liveState(at: now))
    }

    func snapshot(for configuration: SelectJetlagRouteIntent, in context: Context) async -> CircadianTimelineEntry {
        let now = Date()
        let snap = SharedStore.loadSnapshot(presetId: configuration.route.presetId, now: now)
        return CircadianTimelineEntry(date: now, snapshot: snap, live: snap.liveState(at: now))
    }

    func timeline(for configuration: SelectJetlagRouteIntent, in context: Context) async -> Timeline<CircadianTimelineEntry> {
        let now = Date()
        let snap = SharedStore.loadSnapshot(presetId: configuration.route.presetId, now: now)

        // Schedule 30-minute ticks + exact cue transitions over the next 12h so the NOW line moves smoothly
        let horizon = now.addingTimeInterval(12 * 3600)
        var transitionDates: Set<Date> = [now]
        for step in 1...24 {
            let tick = now.addingTimeInterval(Double(step) * 30 * 60)
            if tick <= horizon { transitionDates.insert(tick) }
        }
        for cue in snap.cues {
            if cue.startDate > now && cue.startDate <= horizon {
                transitionDates.insert(cue.startDate)
            }
            if cue.endDate > now && cue.endDate <= horizon {
                transitionDates.insert(cue.endDate.addingTimeInterval(1))
            }
        }

        let sortedDates = transitionDates.sorted().prefix(32)
        let entries = sortedDates.map { d in
            CircadianTimelineEntry(date: d, snapshot: snap, live: snap.liveState(at: d))
        }
        let nextRefresh = now.addingTimeInterval(4 * 3600)
        return Timeline(entries: entries, policy: .after(nextRefresh))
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
        let cue = entry.live.primaryCue ?? entry.live.upcomingSteps.first
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("\(entry.snapshot.originIata)→\(entry.snapshot.destinationIata)")
                    .font(.caption2.monospaced().weight(.bold))
                    .foregroundStyle(.secondary)
                Spacer()
                Text("\(entry.snapshot.adaptationPercent)%")
                    .font(.caption2.monospaced().weight(.bold))
                    .foregroundStyle(.cyan)
            }

            LightPRCCurveView(
                snapshot: entry.snapshot,
                now: entry.date,
                compact: true,
                showFooterLabels: true
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            if let cue {
                HStack(spacing: 4) {
                    Image(systemName: cue.category.sfSymbol)
                        .font(.caption2)
                        .foregroundStyle(colorFor(cue.category))
                    Text(cue.shortLabel)
                        .font(.caption2.weight(.semibold))
                        .lineLimit(1)
                    Spacer(minLength: 2)
                    Text(entry.live.primaryCue != nil ? "NOW" : TimezoneMath.formatTime(cue.startDate, in: cue.contextTimeZone))
                        .font(.caption2.monospaced())
                        .foregroundStyle(.secondary)
                }
            }
        }
        .containerBackground(.fill.tertiary, for: .widget)
    }

    private var mediumView: some View {
        let primary = entry.live.primaryCue
        let next = entry.live.upcomingSteps.first
        let rel = entry.snapshot.relativeHourFromCbtMin(at: entry.date)
        let relStr = String(format: "%+.1fh", rel)

        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Text("\(entry.snapshot.originIata) → \(entry.snapshot.destinationIata)")
                    .font(.caption.monospaced().weight(.bold))
                Text("· \(entry.snapshot.strategyBadge)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer()
                HStack(spacing: 4) {
                    Circle().fill(.cyan).frame(width: 6, height: 6)
                    Text("NOW \(TimezoneMath.formatTime(entry.date, in: entry.snapshot.destinationTimeZone))")
                        .font(.caption2.monospaced().weight(.semibold))
                        .foregroundStyle(.cyan)
                }
            }

            LightPRCCurveView(
                snapshot: entry.snapshot,
                now: entry.date,
                compact: false,
                showFooterLabels: true
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            HStack(spacing: 10) {
                if let primary {
                    Label("NOW: \(primary.shortLabel)", systemImage: primary.category.sfSymbol)
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(colorFor(primary.category))
                        .lineLimit(1)
                } else if let next {
                    Label("Next: \(next.shortLabel) \(TimezoneMath.formatTime(next.startDate, in: next.contextTimeZone))", systemImage: next.category.sfSymbol)
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(colorFor(next.category))
                        .lineLimit(1)
                }
                Spacer()
                Text("CBT \(relStr) · \(entry.snapshot.adaptationPercent)%")
                    .font(.caption2.monospaced())
                    .foregroundStyle(.secondary)
            }
        }
        .containerBackground(.fill.tertiary, for: .widget)
    }

    private var lockScreenRectangular: some View {
        let cue = entry.live.primaryCue ?? entry.live.upcomingSteps.first
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Text("\(entry.snapshot.originIata)→\(entry.snapshot.destinationIata)")
                    .font(.caption2.monospaced().weight(.bold))
                if let cue {
                    Text("· \(cue.shortLabel)")
                        .font(.caption2.weight(.semibold))
                        .lineLimit(1)
                }
                Spacer()
                Text("\(entry.snapshot.adaptationPercent)%")
                    .font(.caption2.monospaced())
            }

            LightPRCCurveView(
                snapshot: entry.snapshot,
                now: entry.date,
                compact: true,
                showFooterLabels: false
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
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
        AppIntentConfiguration(
            kind: kind,
            intent: SelectJetlagRouteIntent.self,
            provider: JetlagIOSTimelineProvider()
        ) { entry in
            JetlagIOSWidgetView(entry: entry)
        }
        .configurationDisplayName("Circadian Phase Curve")
        .description("Live circadian phase curve with current time line and optimal light windows.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
    }
}

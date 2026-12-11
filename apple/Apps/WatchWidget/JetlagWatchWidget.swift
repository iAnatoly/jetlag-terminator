import SwiftUI
import WidgetKit
import AppIntents
import JetlagEngine

enum WatchWidgetRouteOption: String, AppEnum {
    case synced
    case sfoZrh = "sfo-zrh"
    case zrhSfo = "zrh-sfo"
    case sfoNyc = "sfo-nyc"
    case nycSfo = "nyc-sfo"

    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Route")
    static let caseDisplayRepresentations: [WatchWidgetRouteOption: DisplayRepresentation] = [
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

struct SelectWatchRouteIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Jetlag Route"
    static let description = IntentDescription("Choose synced trip or a quick preset route.")

    @Parameter(title: "Route", default: .synced)
    var route: WatchWidgetRouteOption
}

struct WatchCircadianEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
    let live: LiveCircadianState
}

/// Schedules 30-minute ticks + exact cue transitions over the next 12 hours so the vertical NOW
/// line glides smoothly across the circadian phase curve all day.
struct JetlagWatchTimelineProvider: AppIntentTimelineProvider {
    func recommendations() -> [AppIntentRecommendation<SelectWatchRouteIntent>] {
        let options: [(WatchWidgetRouteOption, String)] = [
            (.synced, "Circadian Phase Curve"),
            (.sfoZrh, "SFO → ZRH Phase"),
            (.zrhSfo, "ZRH → SFO Phase"),
            (.sfoNyc, "SFO → NYC Phase"),
            (.nycSfo, "NYC → SFO Phase"),
        ]
        return options.map { option, desc in
            let intent = SelectWatchRouteIntent()
            intent.route = option
            return AppIntentRecommendation(intent: intent, description: desc)
        }
    }

    func placeholder(in context: Context) -> WatchCircadianEntry {
        let now = Date()
        let snap = SharedStore.loadSnapshot(now: now)
        return WatchCircadianEntry(date: now, snapshot: snap, live: snap.liveState(at: now))
    }

    func snapshot(for configuration: SelectWatchRouteIntent, in context: Context) async -> WatchCircadianEntry {
        let now = Date()
        let snap = SharedStore.loadSnapshot(presetId: configuration.route.presetId, now: now)
        return WatchCircadianEntry(date: now, snapshot: snap, live: snap.liveState(at: now))
    }

    func timeline(for configuration: SelectWatchRouteIntent, in context: Context) async -> Timeline<WatchCircadianEntry> {
        let now = Date()
        let snap = SharedStore.loadSnapshot(presetId: configuration.route.presetId, now: now)
        let horizon = now.addingTimeInterval(12 * 3600)

        var dates: Set<Date> = [now]
        // 30-minute ticks so the vertical NOW line smoothly tracks the clock
        for step in 1...24 {
            let tick = now.addingTimeInterval(Double(step) * 30 * 60)
            if tick <= horizon { dates.insert(tick) }
        }
        // Exact cue transition timestamps
        for cue in snap.cues {
            if cue.startDate > now && cue.startDate <= horizon {
                dates.insert(cue.startDate)
            }
            if cue.endDate > now && cue.endDate <= horizon {
                dates.insert(cue.endDate.addingTimeInterval(1))
            }
        }

        let entries = dates.sorted().prefix(32).map { d in
            WatchCircadianEntry(date: d, snapshot: snap, live: snap.liveState(at: d))
        }
        let refresh = now.addingTimeInterval(4 * 3600)
        return Timeline(entries: entries, policy: .after(refresh))
    }
}

struct JetlagWatchWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WatchCircadianEntry

    var body: some View {
        switch family {
        case .accessoryRectangular:
            rectangularPhaseCurveView
        case .accessoryCircular:
            circularComplicationView
        case .accessoryCorner:
            cornerComplicationView
        case .accessoryInline:
            inlineComplicationView
        default:
            rectangularPhaseCurveView
        }
    }

    /// Primary Apple Watch Smart Stack / Modular Face widget: Circadian Phase Curve + live NOW vertical line.
    private var rectangularPhaseCurveView: some View {
        let activeCue = entry.live.primaryCue ?? entry.live.upcomingSteps.first
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Text("\(entry.snapshot.originIata)→\(entry.snapshot.destinationIata)")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(.secondary)
                if let cue = activeCue {
                    Text(cue.shortLabel)
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(colorFor(cue.category))
                        .lineLimit(1)
                }
                Spacer(minLength: 2)
                Text("\(entry.snapshot.adaptationPercent)%")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(.cyan)
            }

            LightPRCCurveView(
                snapshot: entry.snapshot,
                now: entry.date,
                compact: true,
                showFooterLabels: true
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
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
        .tint(Gradient(colors: [.purple, .pink, .orange, .cyan]))
        .containerBackground(.clear, for: .widget)
    }

    private var cornerComplicationView: some View {
        let rel = entry.snapshot.relativeHourFromCbtMin(at: entry.date)
        let relStr = String(format: "%+.1fh", rel)
        let next = entry.live.primaryCue ?? entry.live.upcomingSteps.first
        let icon = next?.category.sfSymbol ?? "waveform.path.ecg"
        return Image(systemName: icon)
            .font(.title3)
            .foregroundStyle(next.map { colorFor($0.category) } ?? .cyan)
            .widgetLabel {
                Text("CBT \(relStr) · \(next?.shortLabel ?? "Synced")")
            }
            .containerBackground(.clear, for: .widget)
    }

    private var inlineComplicationView: some View {
        let rel = entry.snapshot.relativeHourFromCbtMin(at: entry.date)
        let relStr = String(format: "%+.1fh", rel)
        let cue = entry.live.primaryCue ?? entry.live.upcomingSteps.first
        let label = "\(entry.snapshot.originIata)→\(entry.snapshot.destinationIata) · CBT \(relStr)\(cue.map { " · \($0.shortLabel)" } ?? "")"
        return Label(label, systemImage: cue?.category.sfSymbol ?? "sun.max.fill")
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
        AppIntentConfiguration(
            kind: kind,
            intent: SelectWatchRouteIntent.self,
            provider: JetlagWatchTimelineProvider()
        ) { entry in
            JetlagWatchWidgetView(entry: entry)
        }
        .configurationDisplayName("Circadian Phase Curve")
        .description("Live circadian phase curve with current time line and light-shift windows.")
        .supportedFamilies([
            .accessoryRectangular,
            .accessoryCircular,
            .accessoryCorner,
            .accessoryInline,
        ])
    }
}

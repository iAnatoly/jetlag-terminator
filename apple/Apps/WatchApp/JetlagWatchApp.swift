import SwiftUI
import JetlagEngine

@main
struct JetlagWatchApp: App {
    @State private var store = WatchStore()

    var body: some Scene {
        WindowGroup {
            WatchContentView()
                .environment(store)
        }
    }
}

struct WatchContentView: View {
    @Environment(WatchStore.self) private var store

    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { context in
            let now = context.date
            let snap = store.snapshot
            let live = snap.liveState(at: now)
            let rel = snap.relativeHourFromCbtMin(at: now)
            let relStr = String(format: "%+.1fh", rel)

            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 10) {
                        // 1. Live Circadian Phase Curve Card (Hero with glowing NOW vertical line)
                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 4) {
                                Text("\(snap.originIata) → \(snap.destinationIata)")
                                    .font(.caption2.monospaced().weight(.bold))
                                    .foregroundStyle(.secondary)
                                Spacer()
                                Text("\(snap.adaptationPercent)%")
                                    .font(.caption2.monospaced().weight(.bold))
                                    .foregroundStyle(.orange)
                            }

                            LightPRCCurveView(
                                snapshot: snap,
                                now: now,
                                compact: false,
                                showFooterLabels: true
                            )
                            .frame(height: 86)

                            HStack(spacing: 4) {
                                Circle()
                                    .fill(.cyan)
                                    .frame(width: 6, height: 6)
                                Text("NOW \(TimezoneMath.formatTime(now, in: snap.destinationTimeZone))")
                                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                                    .foregroundStyle(.cyan)
                                Spacer()
                                Text("CBT \(relStr)")
                                    .font(.system(size: 10, design: .monospaced))
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .padding(8)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))

                        // 2. Active / Next Cue Status Strip
                        if let primary = live.primaryCue {
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Label(primary.shortLabel, systemImage: primary.category.sfSymbol)
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(tint(primary.category))
                                    Spacer()
                                    Button {
                                        store.toggleCueDone(primary.id)
                                    } label: {
                                        Image(systemName: "checkmark.circle.fill")
                                            .font(.caption)
                                            .foregroundStyle(.green)
                                    }
                                    .buttonStyle(.plain)
                                }
                                Text("Until \(TimezoneMath.formatTime(primary.endDate, in: primary.contextTimeZone))")
                                    .font(.caption2.monospaced())
                                    .foregroundStyle(.secondary)
                            }
                            .padding(8)
                            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                        } else if let next = live.upcomingSteps.first {
                            HStack(spacing: 6) {
                                Image(systemName: next.category.sfSymbol)
                                    .foregroundStyle(tint(next.category))
                                VStack(alignment: .leading, spacing: 1) {
                                    Text("Next: \(next.shortLabel)")
                                        .font(.caption2.weight(.semibold))
                                        .lineLimit(1)
                                    Text(TimezoneMath.formatTime(next.startDate, in: next.contextTimeZone))
                                        .font(.caption2.monospaced())
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                            }
                            .padding(8)
                            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                        }

                        // 3. Multi-Day CBTmin Migration Trajectory with NOW vertical line
                        if snap.phaseSeries.count >= 2 {
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text("ADAPTATION")
                                        .font(.system(size: 9, weight: .bold, design: .monospaced))
                                        .foregroundStyle(.secondary)
                                    Spacer()
                                    Text(snap.strategyBadge)
                                        .font(.system(size: 9, weight: .semibold))
                                        .foregroundStyle(.pink)
                                }
                                MultiDayPhaseTrajectoryView(
                                    snapshot: snap,
                                    now: now,
                                    compact: true
                                )
                                .frame(height: 66)
                            }
                            .padding(8)
                            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                        }
                    }
                    .padding(.horizontal, 4)
                }
                .navigationTitle("Phase Curve")
            }
        }
    }

    private func tint(_ cat: CueCategory) -> Color {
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

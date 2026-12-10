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
        let live = store.liveState
        let snap = store.snapshot

        NavigationStack {
            List {
                // Current Circadian Step
                Section {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text("\(snap.originIata) → \(snap.destinationIata)")
                                .font(.caption2.monospaced().weight(.bold))
                                .foregroundStyle(.secondary)
                            Spacer()
                            Text("\(snap.adaptationPercent)%")
                                .font(.caption2.monospaced().weight(.bold))
                                .foregroundStyle(.orange)
                        }

                        if let primary = live.primaryCue {
                            Label(primary.shortLabel, systemImage: primary.category.sfSymbol)
                                .font(.headline)
                                .foregroundStyle(tint(primary.category))
                            Text(primary.guidance)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                                .lineLimit(3)
                            Button {
                                store.toggleCueDone(primary.id)
                            } label: {
                                Label("Mark Done", systemImage: "checkmark.circle")
                                    .font(.caption2.weight(.semibold))
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(.green)
                        } else {
                            Text(snap.strategyBadge)
                                .font(.headline)
                            Text("CBTmin: \(snap.cbtMinDestLabel)")
                                .font(.caption2.monospaced())
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 4)
                } header: {
                    Text("Now")
                }

                // Next Adjustment Steps
                Section("Next Adjustment Steps") {
                    if live.upcomingSteps.isEmpty {
                        Text("All caught up — synced with destination clock.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(live.upcomingSteps.prefix(5)) { step in
                            HStack(spacing: 8) {
                                Image(systemName: step.category.sfSymbol)
                                    .foregroundStyle(tint(step.category))
                                    .frame(width: 18)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(step.shortLabel)
                                        .font(.caption.weight(.semibold))
                                        .lineLimit(1)
                                    Text(TimezoneMath.formatTime(step.startDate, in: step.contextTimeZone))
                                        .font(.caption2.monospaced())
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Button {
                                    store.toggleCueDone(step.id)
                                } label: {
                                    Image(systemName: "circle")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Jetlag")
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

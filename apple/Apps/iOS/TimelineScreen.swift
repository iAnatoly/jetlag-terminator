import SwiftUI
import JetlagEngine

struct TimelineScreen: View {
    @Environment(AppStore.self) private var store
    let palette: CircadianPalette
    let onOpenRecalibrate: () -> Void
    let onOpenPlanner: () -> Void

    @State private var expandedCueIds: Set<String> = []
    @State private var selectedCategoryFilter: CueCategory? = nil

    var body: some View {
        let day = store.selectedDay
        let plan = store.plan
        let completed = Set(store.state.completedCueIds)
        let spotlight = (store.selectedDayIndex == store.liveState.activeDayIndex ? store.liveState.primaryCue : nil)
            ?? day.cues.first { $0.category == .seekLight || $0.category == .avoidLight }
            ?? day.cues.first

        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // Hero Circadian Status Card
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Label(store.effectiveAtmosphere.label, systemImage: "sparkles")
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(palette.accent.opacity(0.16), in: Capsule())
                            .foregroundStyle(palette.accent)
                        Spacer()
                        Text("\(plan.originAirport.iata) → \(plan.destinationAirport.iata)")
                            .font(.caption.monospaced().weight(.semibold))
                            .foregroundStyle(palette.textSecondary)
                    }

                    Text(spotlight?.title ?? plan.trip.name)
                        .font(.system(.title2, design: .serif))
                        .foregroundStyle(palette.textPrimary)

                    if let cue = spotlight {
                        Text(cue.guidance)
                            .font(.subheadline)
                            .foregroundStyle(palette.textSecondary)
                    }

                    // Adaptation progress
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text("Biological Alignment")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(palette.textSecondary)
                            Spacer()
                            Text("\(day.phase.adaptationPercent)% adapted")
                                .font(.caption.monospaced().weight(.semibold))
                                .foregroundStyle(palette.textPrimary)
                        }
                        ProgressView(value: Double(day.phase.adaptationPercent), total: 100)
                            .tint(palette.accent)
                    }

                    // Key Biomarkers
                    HStack(spacing: 10) {
                        metricChip(
                            label: "CBTmin (\(plan.destinationAirport.iata))",
                            value: TimezoneMath.formatFractionalHour(day.phase.cbtMinDestHour, use24h: store.state.use24hClock)
                        )
                        metricChip(
                            label: "DLMO",
                            value: TimezoneMath.formatFractionalHour(day.phase.dlmoDestHour, use24h: store.state.use24hClock)
                        )
                        metricChip(
                            label: "Remaining",
                            value: "\(String(format: "%.1f", abs(day.phase.remainingShiftHours)))h"
                        )
                    }

                    // Action Buttons
                    HStack(spacing: 10) {
                        Button(action: onOpenRecalibrate) {
                            Label("I Deviated", systemImage: "arrow.triangle.2.circlepath")
                                .font(.caption.weight(.semibold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(palette.accent)

                        if let icsURL = store.exportIcsURL() {
                            ShareLink(item: icsURL) {
                                Label(".ics", systemImage: "calendar.badge.plus")
                                    .font(.caption.weight(.semibold))
                            }
                            .buttonStyle(.bordered)
                        }

                        Button(action: onOpenPlanner) {
                            Image(systemName: "slider.horizontal.3")
                        }
                        .buttonStyle(.bordered)
                        .accessibilityLabel("Edit trip")
                    }
                }
                .padding(16)
                .background(palette.surface, in: RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(palette.border, lineWidth: 1))

                // Next Adjustment Steps Preview (mirrors Apple Watch Widget)
                if !store.liveState.upcomingSteps.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("NEXT ADJUSTMENT STEPS")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(palette.textSecondary)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 10) {
                                ForEach(store.liveState.upcomingSteps.prefix(4)) { step in
                                    HStack(spacing: 8) {
                                        Image(systemName: step.category.sfSymbol)
                                            .foregroundStyle(step.category.tintColor)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(step.shortLabel)
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(palette.textPrimary)
                                            Text(TimezoneMath.formatTime(step.startDate, in: step.contextTimeZone, use24h: store.state.use24hClock))
                                                .font(.caption2.monospaced())
                                                .foregroundStyle(palette.textSecondary)
                                        }
                                    }
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 8)
                                    .background(palette.surface, in: RoundedRectangle(cornerRadius: 12))
                                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(palette.border, lineWidth: 1))
                                }
                            }
                        }
                    }
                }

                // Day Strip Selector
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(plan.days) { d in
                            let isSel = d.dayIndex == day.dayIndex
                            Button {
                                store.selectedDayIndex = d.dayIndex
                            } label: {
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(spacing: 4) {
                                        Text(d.phase.dayLabel)
                                            .font(.caption2.monospaced())
                                        if !d.flightsOnDay.isEmpty {
                                            Image(systemName: "airplane")
                                                .font(.caption2)
                                                .foregroundStyle(.cyan)
                                        }
                                    }
                                    Text(d.title)
                                        .font(.caption.weight(.semibold))
                                        .lineLimit(1)
                                    Text("\(d.contextCity) · \(d.phase.adaptationPercent)%")
                                        .font(.caption2)
                                        .foregroundStyle(palette.textSecondary)
                                }
                                .padding(10)
                                .frame(minWidth: 126, alignment: .leading)
                                .background(isSel ? palette.accent.opacity(0.18) : palette.surface, in: RoundedRectangle(cornerRadius: 14))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 14)
                                        .stroke(isSel ? palette.accent : palette.border, lineWidth: isSel ? 1.5 : 1)
                                )
                            }
                            .buttonStyle(.plain)
                            .foregroundStyle(palette.textPrimary)
                        }
                    }
                }

                // Cue List for Selected Day
                VStack(spacing: 10) {
                    let filtered = day.cues.filter { selectedCategoryFilter == nil || $0.category == selectedCategoryFilter }
                    ForEach(filtered) { cue in
                        let isDone = completed.contains(cue.id)
                        let isExpanded = expandedCueIds.contains(cue.id)
                        VStack(alignment: .leading, spacing: 8) {
                            HStack(alignment: .top, spacing: 10) {
                                Image(systemName: cue.category.sfSymbol)
                                    .font(.headline)
                                    .foregroundStyle(cue.category.tintColor)
                                    .frame(width: 28, height: 28)
                                    .background(cue.category.tintColor.opacity(0.16), in: RoundedRectangle(cornerRadius: 8))

                                VStack(alignment: .leading, spacing: 3) {
                                    Text(cue.title)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(palette.textPrimary)
                                    Text(formatCueRange(cue))
                                        .font(.caption.monospaced())
                                        .foregroundStyle(palette.textSecondary)
                                }
                                Spacer()
                                Button {
                                    store.toggleCueCompleted(cue.id)
                                } label: {
                                    Image(systemName: isDone ? "checkmark.circle.fill" : "circle")
                                        .foregroundStyle(isDone ? .green : palette.textSecondary)
                                }
                                .buttonStyle(.plain)
                            }

                            Text(cue.guidance)
                                .font(.caption)
                                .foregroundStyle(palette.textSecondary)

                            if isExpanded {
                                Text("Science: \(cue.scienceNote)")
                                    .font(.caption2)
                                    .foregroundStyle(palette.textSecondary)
                                    .padding(10)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(palette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 10))
                            }

                            Button(isExpanded ? "Hide rationale" : "Why this timing?") {
                                if isExpanded { expandedCueIds.remove(cue.id) }
                                else { expandedCueIds.insert(cue.id) }
                            }
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(palette.accent)
                        }
                        .padding(14)
                        .opacity(isDone ? 0.55 : 1.0)
                        .background(palette.surface, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(palette.border, lineWidth: 1)
                        )
                    }
                }
            }
            .padding(16)
        }
        .background(palette.background.ignoresSafeArea())
        .navigationTitle("Jetlag Terminator")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button("Auto Atmosphere") { store.atmosphereOverride = nil }
                    Divider()
                    ForEach(CircadianAtmosphere.allCases) { atmo in
                        Button(atmo.label) { store.atmosphereOverride = atmo }
                    }
                    Divider()
                    Button("Enable Cue Alerts") { store.enableNotifications() }
                } label: {
                    Image(systemName: "sun.horizon")
                }
            }
        }
    }

    private func metricChip(label: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.caption2)
                .foregroundStyle(palette.textSecondary)
                .lineLimit(1)
            Text(value)
                .font(.caption.monospaced().weight(.bold))
                .foregroundStyle(palette.textPrimary)
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(palette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 10))
    }

    private func formatCueRange(_ cue: CircadianCue) -> String {
        let start = TimezoneMath.formatTime(cue.startDate, in: cue.contextTimeZone, use24h: store.state.use24hClock)
        let tzAbbr = cue.contextTimeZone.abbreviation(for: cue.startDate) ?? ""
        if cue.isPointEvent { return "\(start) \(tzAbbr)" }
        let end = TimezoneMath.formatTime(cue.endDate, in: cue.contextTimeZone, use24h: store.state.use24hClock)
        return "\(start) – \(end) \(tzAbbr)"
    }
}

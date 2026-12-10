import SwiftUI
import Charts
import JetlagEngine

struct PhaseCurveScreen: View {
    @Environment(AppStore.self) private var store
    let palette: CircadianPalette
    let onOpenRecalibrate: () -> Void

    private struct PRCPoint: Identifiable {
        let id: Int
        let relHour: Double
        let shiftHours: Double
    }

    private var prcSamples: [PRCPoint] {
        stride(from: -12.0, through: 12.0, by: 0.5).enumerated().map { idx, rel in
            PRCPoint(id: idx, relHour: rel, shiftHours: CircadianEngine.prcAmplitude(relHourFromCbtMin: rel))
        }
    }

    var body: some View {
        let plan = store.plan
        let activeDay = store.selectedDay

        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // 1. Multi-Day CBTmin & DLMO Migration Chart (Swift Charts)
                VStack(alignment: .leading, spacing: 10) {
                    Text("BIOLOGICAL PHASE MIGRATION · \(plan.destinationAirport.city.uppercased())")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(palette.textSecondary)
                    Text("CBTmin & Melatonin Onset")
                        .font(.system(.title3, design: .serif))
                        .foregroundStyle(palette.textPrimary)

                    Chart {
                        RuleMark(y: .value("Target CBTmin", activeDay.phase.targetCbtMinDestHour))
                            .foregroundStyle(.green.opacity(0.75))
                            .lineStyle(StrokeStyle(lineWidth: 1.5, dash: [5, 4]))

                        ForEach(plan.days) { day in
                            LineMark(
                                x: .value("Day", day.phase.dayLabel),
                                y: .value("CBTmin", day.phase.cbtMinDestHour)
                            )
                            .foregroundStyle(.pink)
                            .lineStyle(StrokeStyle(lineWidth: 2.8))

                            PointMark(
                                x: .value("Day", day.phase.dayLabel),
                                y: .value("CBTmin", day.phase.cbtMinDestHour)
                            )
                            .foregroundStyle(day.phase.deviationAdjustmentHours != 0 ? .orange : .pink)
                        }
                    }
                    .chartYScale(domain: 0...24)
                    .frame(height: 220)

                    HStack(spacing: 14) {
                        Label("CBTmin", systemImage: "circle.fill").font(.caption2).foregroundStyle(.pink)
                        Label("Target \(plan.destinationAirport.iata)", systemImage: "line.diagonal").font(.caption2).foregroundStyle(.green)
                    }
                }
                .padding(16)
                .background(palette.surface, in: RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(palette.border, lineWidth: 1))

                // 2. Human Light Phase Response Curve (Khalsa et al.)
                VStack(alignment: .leading, spacing: 10) {
                    Text("KHALSA ET AL. LIGHT PRC")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(palette.textSecondary)
                    Text("Why Light Timing Flips at CBTmin")
                        .font(.system(.title3, design: .serif))
                        .foregroundStyle(palette.textPrimary)

                    Chart {
                        RuleMark(x: .value("CBTmin", 0))
                            .foregroundStyle(.pink.opacity(0.8))
                            .lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                        RuleMark(y: .value("Zero", 0))
                            .foregroundStyle(palette.border)

                        ForEach(prcSamples) { pt in
                            LineMark(
                                x: .value("Hours from CBTmin", pt.relHour),
                                y: .value("Phase Shift (h)", pt.shiftHours)
                            )
                            .foregroundStyle(palette.textPrimary)
                            .lineStyle(StrokeStyle(lineWidth: 2.5))
                        }
                    }
                    .chartXScale(domain: -12...12)
                    .chartYScale(domain: -2.8...2.5)
                    .frame(height: 185)

                    Text("Light after CBTmin shifts your clock earlier (advance); light before CBTmin pushes it later (delay).")
                        .font(.caption)
                        .foregroundStyle(palette.textSecondary)
                }
                .padding(16)
                .background(palette.surface, in: RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(palette.border, lineWidth: 1))

                // 3. Deviation Log
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("Recalibration Log")
                            .font(.headline)
                            .foregroundStyle(palette.textPrimary)
                        Spacer()
                        Button("Log Deviation", action: onOpenRecalibrate)
                            .buttonStyle(.borderedProminent)
                            .controlSize(.small)
                            .tint(palette.accent)
                    }

                    if plan.deviations.isEmpty {
                        Text("No deviations logged — protocol running at optimal velocity.")
                            .font(.caption)
                            .foregroundStyle(palette.textSecondary)
                    } else {
                        ForEach(plan.deviations) { dev in
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("\(dev.type.title) · \(String(format: "%.1f", dev.hours))h")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(palette.textPrimary)
                                    Text("Day \(dev.dayIndex + 1)")
                                        .font(.caption2)
                                        .foregroundStyle(palette.textSecondary)
                                }
                                Spacer()
                                Button(role: .destructive) {
                                    store.removeDeviation(dev.id)
                                } label: {
                                    Image(systemName: "trash")
                                }
                                .buttonStyle(.borderless)
                            }
                            .padding(10)
                            .background(palette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 10))
                        }
                    }
                }
                .padding(16)
                .background(palette.surface, in: RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(palette.border, lineWidth: 1))
            }
            .padding(16)
        }
        .background(palette.background.ignoresSafeArea())
        .navigationTitle("Phase Curve")
    }
}

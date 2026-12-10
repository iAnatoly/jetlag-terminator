import SwiftUI
import JetlagEngine

struct RecalibrateSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let palette: CircadianPalette

    @State private var selectedDayIndex: Int = 0
    @State private var deviationType: DeviationType = .unexpectedLight
    @State private var hours: Double = 1.5
    @State private var note: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("When did this happen?") {
                    Picker("Protocol Day", selection: $selectedDayIndex) {
                        ForEach(store.plan.days) { day in
                            Text("\(day.phase.dayLabel) — \(day.title)").tag(day.dayIndex)
                        }
                    }
                }

                Section("What changed?") {
                    Picker("Deviation", selection: $deviationType) {
                        ForEach(DeviationType.allCases) { t in
                            Text(t.title).tag(t)
                        }
                    }
                    .onChange(of: deviationType) { _, newVal in
                        hours = newVal.defaultHours
                    }

                    if deviationType != .skippedMelatonin {
                        VStack(alignment: .leading) {
                            Text("Magnitude: \(String(format: "%.1f", hours)) hours")
                                .font(.caption.monospaced())
                            Slider(value: $hours, in: 0.5...4.0, step: 0.5)
                                .tint(palette.accent)
                        }
                    }

                    TextField("Optional note (e.g. bright terminal)", text: $note)
                }
            }
            .navigationTitle("Recalibrate")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Recalculate") {
                        store.addDeviation(DeviationLog(
                            dayIndex: selectedDayIndex,
                            type: deviationType,
                            hours: hours,
                            note: note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : note
                        ))
                        dismiss()
                    }
                    .fontWeight(.semibold)
                }
            }
            .onAppear {
                selectedDayIndex = store.selectedDayIndex
            }
        }
    }
}

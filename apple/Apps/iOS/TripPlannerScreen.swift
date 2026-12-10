import SwiftUI
import JetlagEngine

struct TripPlannerScreen: View {
    @Environment(AppStore.self) private var store
    let palette: CircadianPalette
    let onViewTimeline: () -> Void

    var body: some View {
        @Bindable var bindableStore = store

        Form {
            Section("Quick-Start Route Presets") {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(AirportCatalog.presets) { preset in
                            Button {
                                store.selectPreset(preset.id)
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(preset.label)
                                        .font(.caption.monospaced().weight(.bold))
                                    Text(preset.tagline)
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                                .padding(10)
                                .background(
                                    store.state.trip.id == "preset-\(preset.id)"
                                        ? palette.accent.opacity(0.2)
                                        : palette.surfaceSubtle,
                                    in: RoundedRectangle(cornerRadius: 12)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.vertical, 4)
                }
            }

            ForEach(Array(store.state.trip.legs.enumerated()), id: \.element.id) { idx, leg in
                let fromAirport = AirportCatalog.airport(for: leg.fromIata)
                let toAirport = AirportCatalog.airport(for: leg.toIata)
                let est = FlightEstimator.estimate(from: fromAirport, to: toAirport)
                let nonstops = AirportCatalog.nonstops(from: leg.fromIata, to: leg.toIata)

                Section("Flight Leg \(idx + 1) · Great-Circle ETA") {
                    Picker("Origin", selection: Binding(
                        get: { leg.fromIata },
                        set: { newIata in
                            updateAirport(legIndex: idx, fromIata: newIata, toIata: leg.toIata)
                        }
                    )) {
                        ForEach(AirportCatalog.all) { a in
                            Text("\(a.iata) — \(a.city)").tag(a.iata)
                        }
                    }

                    Picker("Destination", selection: Binding(
                        get: { leg.toIata },
                        set: { newIata in
                            updateAirport(legIndex: idx, fromIata: leg.fromIata, toIata: newIata)
                        }
                    )) {
                        ForEach(AirportCatalog.all) { a in
                            Text("\(a.iata) — \(a.city)").tag(a.iata)
                        }
                    }

                    // Distance + Wind ETA summary + +/- 15m nudge
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            let dur = FlightEstimator.legDurationMinutes(leg: leg) ?? est.durationMinutes
                            Text("\(TimezoneMath.formatDuration(minutes: dur)) · \(est.distanceKm.formatted()) km")
                                .font(.caption.monospaced().weight(.semibold))
                            Text(est.windLabel)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button("-15m") { nudgeDuration(legIndex: idx, deltaMin: -15) }
                            .buttonStyle(.bordered)
                            .controlSize(.mini)
                        Button("+15m") { nudgeDuration(legIndex: idx, deltaMin: 15) }
                            .buttonStyle(.bordered)
                            .controlSize(.mini)
                    }

                    DatePicker(
                        "Departure (\(fromAirport.iata))",
                        selection: Binding(
                            get: { TimezoneMath.localIsoToDate(leg.departureLocal, in: fromAirport.timeZone) ?? Date() },
                            set: { newDate in
                                let depIso = TimezoneMath.dateToLocalIso(newDate, in: fromAirport.timeZone)
                                let dur = FlightEstimator.legDurationMinutes(leg: leg) ?? est.durationMinutes
                                let arrIso = FlightEstimator.computeArrivalLocal(
                                    from: fromAirport, to: toAirport,
                                    departureLocal: depIso, durationMinutes: dur
                                )
                                store.state.trip.legs[idx].departureLocal = depIso
                                store.state.trip.legs[idx].arrivalLocal = arrIso
                                store.rebuildAndPersist()
                            }
                        ),
                        displayedComponents: [.date, .hourAndMinute]
                    )

                    DatePicker(
                        "Arrival (\(toAirport.iata) Auto ETA)",
                        selection: Binding(
                            get: { TimezoneMath.localIsoToDate(leg.arrivalLocal, in: toAirport.timeZone) ?? Date() },
                            set: { newDate in
                                store.state.trip.legs[idx].arrivalLocal = TimezoneMath.dateToLocalIso(newDate, in: toAirport.timeZone)
                                store.rebuildAndPersist()
                            }
                        ),
                        displayedComponents: [.date, .hourAndMinute]
                    )

                    if !nonstops.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) {
                                ForEach(nonstops) { rec in
                                    Button("\(rec.flightNumber) \(rec.depTimeLocal)") {
                                        applyNonstop(legIndex: idx, record: rec)
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.mini)
                                }
                            }
                        }
                    }
                }
            }

            Section("Strategy") {
                Picker("Direction", selection: $bindableStore.state.trip.strategy) {
                    ForEach(StrategyMode.allCases) { mode in
                        Text(mode.displayName).tag(mode)
                    }
                }
                .onChange(of: store.state.trip.strategy) { _, _ in store.rebuildAndPersist() }

                Stepper("Pre-Shift Days: \(store.state.trip.preShiftDays)", value: $bindableStore.state.trip.preShiftDays, in: 0...3)
                    .onChange(of: store.state.trip.preShiftDays) { _, _ in store.rebuildAndPersist() }
            }

            Section("Chronotype & 6 Zeitgebers") {
                Picker("Chronotype", selection: $bindableStore.state.profile.chronotype) {
                    ForEach(Chronotype.allCases) { c in
                        Text(c.displayName).tag(c)
                    }
                }
                .onChange(of: store.state.profile.chronotype) { _, _ in store.rebuildAndPersist() }

                Toggle("Melatonin (0.5 mg Chronobiotic)", isOn: $bindableStore.state.profile.useMelatonin)
                    .onChange(of: store.state.profile.useMelatonin) { _, _ in store.rebuildAndPersist() }
                Toggle("Caffeine Window & 8h Cutoff", isOn: $bindableStore.state.profile.useCaffeine)
                    .onChange(of: store.state.profile.useCaffeine) { _, _ in store.rebuildAndPersist() }
                Toggle("Meal Anchors & Overnight Fast", isOn: $bindableStore.state.profile.useMealTiming)
                    .onChange(of: store.state.profile.useMealTiming) { _, _ in store.rebuildAndPersist() }
                Toggle("Exercise PRC Windows", isOn: $bindableStore.state.profile.useExercise)
                    .onChange(of: store.state.profile.useExercise) { _, _ in store.rebuildAndPersist() }
                Toggle("Strategic Power Naps", isOn: $bindableStore.state.profile.useNaps)
                    .onChange(of: store.state.profile.useNaps) { _, _ in store.rebuildAndPersist() }
            }

            Section {
                Button("View Protocol Timeline", action: onViewTimeline)
                    .frame(maxWidth: .infinity)
                    .foregroundStyle(palette.accent)
                Button("Reset to Defaults", role: .destructive) { store.resetAll() }
                    .frame(maxWidth: .infinity)
            }
        }
        .navigationTitle("Trip & Profile")
    }

    private func updateAirport(legIndex: Int, fromIata: String, toIata: String) {
        let from = AirportCatalog.airport(for: fromIata)
        let to = AirportCatalog.airport(for: toIata)
        let est = FlightEstimator.estimate(from: from, to: to)
        let dep = store.state.trip.legs[legIndex].departureLocal
        let arr = FlightEstimator.computeArrivalLocal(from: from, to: to, departureLocal: dep, durationMinutes: est.durationMinutes)
        store.state.trip.legs[legIndex].fromIata = fromIata
        store.state.trip.legs[legIndex].toIata = toIata
        store.state.trip.legs[legIndex].arrivalLocal = arr
        store.state.trip.legs[legIndex].flightNumber = nil
        store.state.trip.name = "\(from.city) → \(to.city)"
        store.state.trip.id = "custom-\(Int(Date().timeIntervalSince1970))"
        store.rebuildAndPersist()
    }

    private func nudgeDuration(legIndex: Int, deltaMin: Int) {
        let leg = store.state.trip.legs[legIndex]
        let from = AirportCatalog.airport(for: leg.fromIata)
        let to = AirportCatalog.airport(for: leg.toIata)
        let current = FlightEstimator.legDurationMinutes(leg: leg) ?? FlightEstimator.estimate(from: from, to: to).durationMinutes
        let next = max(45, min(24 * 60, current + deltaMin))
        store.state.trip.legs[legIndex].arrivalLocal = FlightEstimator.computeArrivalLocal(
            from: from, to: to, departureLocal: leg.departureLocal, durationMinutes: next
        )
        store.rebuildAndPersist()
    }

    private func applyNonstop(legIndex: Int, record: FlightScheduleRecord) {
        let depDate = String(store.state.trip.legs[legIndex].departureLocal.prefix(10))
        let arrDate = TimezoneMath.addCalendarDays(depDate, days: record.arrivalDayOffset)
        store.state.trip.legs[legIndex].flightNumber = record.flightNumber
        store.state.trip.legs[legIndex].airline = record.airline
        store.state.trip.legs[legIndex].aircraft = record.aircraft
        store.state.trip.legs[legIndex].departureLocal = "\(depDate)T\(record.depTimeLocal)"
        store.state.trip.legs[legIndex].arrivalLocal = "\(arrDate)T\(record.arrTimeLocal)"
        store.rebuildAndPersist()
    }
}

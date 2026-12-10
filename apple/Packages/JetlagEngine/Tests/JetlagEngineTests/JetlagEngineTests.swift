import Foundation
import Testing
@testable import JetlagEngine

@Suite("JetlagEngine Swift Core")
struct JetlagEngineTests {
    private let fixedNow = Date(timeIntervalSince1970: 1_796_853_600) // 2026-12-09T22:00:00Z

    @Test("DST spring-forward monotonicity")
    func dstSpringForward() throws {
        let la = try #require(TimeZone(identifier: "America/Los_Angeles"))
        let before = try #require(TimezoneMath.localIsoToDate("2026-03-08T01:45", in: la))
        let inside = try #require(TimezoneMath.localIsoToDate("2026-03-08T02:30", in: la))
        let after = try #require(TimezoneMath.localIsoToDate("2026-03-08T03:45", in: la))
        #expect(inside > before)
        #expect(after > inside)
    }

    @Test("Great-circle distance and jet-stream wind asymmetry")
    func flightEstimatorAsymmetry() {
        let sfo = AirportCatalog.airport(for: "SFO")
        let zrh = AirportCatalog.airport(for: "ZRH")
        let sfoToZrh = FlightEstimator.estimate(from: sfo, to: zrh)
        let zrhToSfo = FlightEstimator.estimate(from: zrh, to: sfo)

        #expect(sfoToZrh.distanceKm > 9200 && sfoToZrh.distanceKm < 9550)
        #expect(sfoToZrh.windBias == .tailwind)
        #expect(zrhToSfo.windBias == .headwind)
        #expect(zrhToSfo.durationMinutes > sfoToZrh.durationMinutes + 45)
    }

    @Test("SFO -> ZRH (+9h) phase advance with all 6 modalities & deduplicated flight")
    func sfoToZrhAdvance() {
        let trip = AirportCatalog.presets[0].build(fixedNow)
        let plan = CircadianEngine.generateProtocol(trip: trip, profile: .default, now: fixedNow)

        #expect(plan.direction.chosenDirection == .advance)
        #expect(plan.direction.advanceHours == 9.0)
        #expect(plan.allCues.filter { $0.category == .flight }.count == 1)

        let cats = Set(plan.allCues.map { $0.category })
        #expect(cats.contains(.seekLight))
        #expect(cats.contains(.avoidLight))
        #expect(cats.contains(.sleep))
        #expect(cats.contains(.melatonin))
        #expect(cats.contains(.caffeineCutoff))
        #expect(cats.contains(.mealAnchor))
        #expect(cats.contains(.exercise))
    }

    @Test("ZRH -> SFO westbound arrival day is never skipped")
    func zrhToSfoArrivalDay() {
        let trip = AirportCatalog.presets[1].build(fixedNow)
        let plan = CircadianEngine.generateProtocol(trip: trip, profile: .default, now: fixedNow)

        #expect(plan.direction.chosenDirection == .delay)
        #expect(plan.days.contains { $0.title == "Arrival in San Francisco" })
    }

    @Test("JFK -> DEL antidromic trap auto-selects delay with continuous sleep windows")
    func jfkToDelContinuousSleep() {
        let trip = TripConfig(
            id: "jfk-del",
            name: "New York → New Delhi",
            legs: [
                FlightLeg(
                    id: "leg-1", fromIata: "JFK", toIata: "DEL",
                    departureLocal: "2026-12-11T21:30", arrivalLocal: "2026-12-12T22:15"
                )
            ],
            preShiftDays: 0,
            strategy: .auto
        )
        let plan = CircadianEngine.generateProtocol(trip: trip, profile: .default, now: fixedNow)
        #expect(plan.direction.chosenDirection == .delay)

        let sleeps = plan.allCues.filter { $0.category == .sleep }.sorted { $0.startDate < $1.startDate }
        #expect(sleeps.count >= 5)
        for i in 1..<sleeps.count {
            let spacingH = sleeps[i].startDate.timeIntervalSince(sleeps[i - 1].startDate) / 3600.0
            #expect(sleeps[i].startDate > sleeps[i - 1].endDate)
            #expect(spacingH >= 20 && spacingH <= 28)
        }
    }

    @Test("Deviation recalibration shifts downstream adaptation")
    func deviationRecalibration() {
        let trip = AirportCatalog.presets[0].build(fixedNow)
        let base = CircadianEngine.generateProtocol(trip: trip, profile: .default, now: fixedNow)
        let dev = DeviationLog(dayIndex: 2, type: .unexpectedLight, hours: 2.5)
        let recal = CircadianEngine.generateProtocol(trip: trip, profile: .default, deviations: [dev], now: fixedNow)

        #expect(abs(recal.days[2].phase.remainingShiftHours) > abs(base.days[2].phase.remainingShiftHours))
        #expect(recal.days[2].phase.adaptationPercent < base.days[2].phase.adaptationPercent)
    }

    @Test("WidgetSnapshot exposes active cue and next adjustment steps for Apple Watch")
    func widgetSnapshotNextSteps() throws {
        let trip = AirportCatalog.presets[0].build(fixedNow)
        let plan = CircadianEngine.generateProtocol(trip: trip, profile: .default, now: fixedNow)
        let firstSeek = try #require(plan.allCues.first { $0.category == .seekLight })
        let probeDate = firstSeek.startDate.addingTimeInterval(1800)

        let snap = CircadianEngine.buildWidgetSnapshot(from: plan, now: probeDate)
        let live = snap.liveState(at: probeDate)

        #expect(live.atmosphere == .solar)
        #expect(live.primaryCue?.category == .seekLight)
        #expect(!live.upcomingSteps.isEmpty)
        #expect(live.upcomingSteps.allSatisfy { $0.startDate > probeDate })
    }

    @Test("ICS export obeys 75-octet RFC 5545 line folding")
    func icsFolding() {
        let trip = AirportCatalog.presets[0].build(fixedNow)
        let plan = CircadianEngine.generateProtocol(trip: trip, profile: .default, now: fixedNow)
        let ics = ICSExporter.generate(for: plan, now: fixedNow)

        #expect(ics.contains("BEGIN:VCALENDAR"))
        #expect(ics.contains("END:VCALENDAR"))
        for line in ics.components(separatedBy: "\r\n") {
            #expect(line.utf8.count <= 75)
        }
    }
}

import Foundation

public enum CircadianEngine {
    private static let hourSec: TimeInterval = 3600
    private static let daySec: TimeInterval = 86_400

    public static func computeBaselineMarkers(profile: UserProfile) -> BaselineMarkers {
        let bed = profile.habitualBedHour.isFinite ? profile.habitualBedHour : 23.0
        let wake = profile.habitualWakeHour.isFinite ? profile.habitualWakeHour : 7.0
        let rawSleep = TimezoneMath.normalizeHour(wake - bed)
        let sleepDur = max(5.5, min(10.5, rawSleep == 0 ? 8.0 : rawSleep))
        let offset = profile.chronotype.phaseOffsetHours

        let dlmo = TimezoneMath.normalizeHour(bed - 2.0 + offset)
        let cbtMin = TimezoneMath.normalizeHour(wake - 2.5 + offset)
        let gap = TimezoneMath.normalizeHour(cbtMin - dlmo)

        return BaselineMarkers(
            dlmoOriginHour: dlmo,
            cbtMinOriginHour: cbtMin,
            sleepDurationHours: sleepDur,
            dlmoToCbtMinGapHours: gap
        )
    }

    public static func computeDailyShiftRates(profile: UserProfile) -> (advanceRate: Double, delayRate: Double) {
        var adv = 1.15
        var del = 1.75
        if profile.useMelatonin { adv += 0.25; del += 0.10 }
        if profile.useExercise { adv += 0.10; del += 0.10 }
        if profile.useMealTiming { adv += 0.05; del += 0.05 }

        switch profile.chronotype {
        case .early, .moderateEarly:
            adv += 0.10; del -= 0.05
        case .late, .moderateLate:
            adv -= 0.10; del += 0.15
        case .intermediate:
            break
        }
        return ((adv * 100).rounded() / 100, (del * 100).rounded() / 100)
    }

    /// Smooth continuous Khalsa et al. human light PRC model relative to CBTmin (-12...+12h).
    public static func prcAmplitude(relHourFromCbtMin r: Double) -> Double {
        let delayLobe = -2.45 * exp(-pow((r + 3.1) / 3.3, 2))
        let advanceLobe = 1.95 * exp(-pow((r - 2.7) / 3.0, 2))
        let crossover = tanh(r / 1.05)
        return abs(crossover) * (r < 0 ? delayLobe : advanceLobe)
    }

    private struct ResolvedLeg {
        let leg: FlightLeg
        let from: Airport
        let to: Airport
        let depDate: Date
        let arrDate: Date
    }

    private struct DaySpec {
        let dateStr: String
        let contextTimeZone: TimeZone
        let contextCity: String
        let isPreShift: Bool
        let isDepartureDay: Bool
        let isArrivalDay: Bool
        let inDestinationContext: Bool
        let isAfterReturnArrival: Bool
        let sharesCycleWithPrev: Bool
        let destDayNumber: Int
        let preShiftDaysRemaining: Int
    }

    public static func generateProtocol(
        trip: TripConfig,
        profile: UserProfile,
        deviations: [DeviationLog] = [],
        now: Date = Date()
    ) -> ProtocolPlan {
        let safeLegs = trip.legs.isEmpty ? AirportCatalog.presets[0].build(now).legs : trip.legs
        var warnings: [String] = []

        var resolved: [ResolvedLeg] = safeLegs.enumerated().map { idx, leg in
            let from = AirportCatalog.airport(for: leg.fromIata)
            let to = AirportCatalog.airport(for: leg.toIata)
            let dep = TimezoneMath.localIsoToDate(leg.departureLocal, in: from.timeZone)
                ?? now.addingTimeInterval(Double(idx + 1) * daySec)
            let rawArr = TimezoneMath.localIsoToDate(leg.arrivalLocal, in: to.timeZone)
                ?? dep.addingTimeInterval(6 * hourSec)
            let arr: Date
            if rawArr <= dep {
                warnings.append("Leg \(idx + 1) (\(from.iata) → \(to.iata)): Arrival is before departure.")
                arr = dep.addingTimeInterval(2 * hourSec)
            } else {
                arr = rawArr
            }
            return ResolvedLeg(leg: leg, from: from, to: to, depDate: dep, arrDate: arr)
        }
        resolved.sort { $0.depDate < $1.depDate }

        let first = resolved[0]
        let last = resolved[resolved.count - 1]
        let origin = first.from
        let isRoundTrip = resolved.count >= 2 && last.to.iata == origin.iata

        let destination: Airport
        let outboundArrival: Date
        let returnDep: Date?
        let finalReturnLeg: ResolvedLeg?
        let returnLegIds: Set<String>
        let tripDurationHours: Double?

        if isRoundTrip {
            var primaryIdx = 0
            var longestStay = -Double.infinity
            for i in 0..<(resolved.count - 1) {
                let stay = resolved[i + 1].depDate.timeIntervalSince(resolved[i].arrDate)
                if stay > longestStay {
                    longestStay = stay
                    primaryIdx = i
                }
            }
            destination = resolved[primaryIdx].to
            outboundArrival = resolved[primaryIdx].arrDate
            returnDep = resolved[primaryIdx + 1].depDate
            finalReturnLeg = last
            returnLegIds = Set(resolved[(primaryIdx + 1)...].map { $0.leg.id })
            tripDurationHours = max(0, resolved[primaryIdx + 1].depDate.timeIntervalSince(outboundArrival) / hourSec)
        } else {
            destination = last.to
            outboundArrival = last.arrDate
            returnDep = nil
            finalReturnLeg = nil
            returnLegIds = []
            tripDurationHours = nil
        }

        let baseline = computeBaselineMarkers(profile: profile)
        let direction = analyzeDirection(
            origin: origin,
            destination: destination,
            firstDep: first.depDate,
            outboundArrival: outboundArrival,
            tripDurationHours: tripDurationHours,
            profile: profile,
            strategy: trip.strategy
        )

        let rates = computeDailyShiftRates(profile: profile)
        let preShiftDays: Int
        if direction.isZeroShift {
            preShiftDays = 0
        } else if direction.chosenDirection == .stayHome {
            preShiftDays = min(1, max(0, trip.preShiftDays))
        } else {
            preShiftDays = max(0, min(3, trip.preShiftDays))
        }

        let targetSignedShift: Double = {
            switch direction.chosenDirection {
            case .stayHome: return 0
            case .advance: return -direction.advanceHours
            case .delay: return direction.delayHours
            }
        }()

        let estimatedActiveDays: Int = {
            if direction.isZeroShift { return 2 }
            if direction.chosenDirection == .stayHome {
                return max(2, Int(ceil((tripDurationHours ?? 48) / 24.0)) + 1)
            }
            let rate = direction.chosenDirection == .advance ? rates.advanceRate : rates.delayRate
            return min(9, max(4, Int(ceil(abs(targetSignedShift) / rate)) + 2))
        }()

        let firstDepDateOrigin = TimezoneMath.formatDateString(first.depDate, in: origin.timeZone)
        let startDateOrigin = TimezoneMath.addCalendarDays(firstDepDateOrigin, days: -preShiftDays)
        let day0CbtMinDate = TimezoneMath.zonedDateAndHour(startDateOrigin, hour: baseline.cbtMinOriginHour, in: origin.timeZone)

        let approxPreShiftCum: Double = {
            switch direction.chosenDirection {
            case .advance: return -min(direction.advanceHours, Double(preShiftDays) * rates.advanceRate * 0.72)
            case .delay: return min(direction.delayHours, Double(preShiftDays) * rates.delayRate * 0.72)
            case .stayHome: return 0
            }
        }()
        let approxDepCbtMin = day0CbtMinDate.addingTimeInterval(Double(preShiftDays) * daySec + approxPreShiftCum * hourSec)
        let approxDepSleepStart = approxDepCbtMin.addingTimeInterval((24.0 + 2.5 - baseline.sleepDurationHours) * hourSec)
        let isDaytimeSameCycleArrival =
            outboundArrival < approxDepSleepStart.addingTimeInterval(2.5 * hourSec) &&
            outboundArrival.timeIntervalSince(first.depDate) < 18 * hourSec

        let specs = buildDaySpecs(
            origin: origin,
            destination: destination,
            firstDep: first.depDate,
            outboundArrival: outboundArrival,
            returnDep: returnDep,
            finalReturnLeg: finalReturnLeg,
            preShiftDays: preShiftDays,
            estimatedActiveDays: estimatedActiveDays,
            isDaytimeSameCycleArrival: isDaytimeSameCycleArrival
        )

        var days: [DayPlan] = []
        var allCuesById: [String: CircadianCue] = [:]
        var emittedFlightIds: Set<String> = []

        var cumulativeShift = 0.0
        var cumulativeDeviation = 0.0
        var daysToAdapt = 0
        var adaptedReached = abs(targetSignedShift) < 0.5
        var cycleIndex = 0

        for d in 0..<specs.count {
            let spec = specs[d]
            let prevSpec = d > 0 ? specs[d - 1] : nil
            if d > 0 {
                if spec.sharesCycleWithPrev {
                    // Same continuous biological cycle
                } else if let prev = prevSpec, prev.contextTimeZone == spec.contextTimeZone {
                    cycleIndex += max(1, TimezoneMath.diffCalendarDays(from: prev.dateStr, to: spec.dateStr))
                } else {
                    cycleIndex += 1
                }
            }

            let dayStart = TimezoneMath.zonedDateAndHour(spec.dateStr, hour: 0, in: spec.contextTimeZone)
            let dayEnd = TimezoneMath.zonedDateAndHour(
                TimezoneMath.addCalendarDays(spec.dateStr, days: 1),
                hour: 0,
                in: spec.contextTimeZone
            )
            let dayMid = dayStart.addingTimeInterval(dayEnd.timeIntervalSince(dayStart) / 2.0)

            let flightsOnDay = resolved.filter { $0.depDate < dayEnd && $0.arrDate > dayStart }
            let isTravelDay = !flightsOnDay.isEmpty
            let isReturnDay = flightsOnDay.contains { returnLegIds.contains($0.leg.id) }

            let activeTarget = spec.isAfterReturnArrival ? 0.0 : targetSignedShift
            let remainingBefore = activeTarget - cumulativeShift

            let activeDir: ShiftDirection
            if direction.isZeroShift {
                activeDir = .stayHome
            } else if direction.chosenDirection == .stayHome && abs(remainingBefore) < 0.4 {
                activeDir = .stayHome
            } else if remainingBefore < -0.15 {
                activeDir = .advance
            } else if remainingBefore > 0.15 {
                activeDir = .delay
            } else {
                activeDir = .stayHome
            }

            let maxRate = activeDir == .advance ? rates.advanceRate : rates.delayRate
            let dayFactor: Double = spec.sharesCycleWithPrev ? 0.45 : (spec.isPreShift ? 0.72 : (isTravelDay ? 0.85 : 1.0))
            let maxStep = maxRate * dayFactor

            var plannedStep = 0.0
            if activeDir == .advance {
                plannedStep = -min(abs(remainingBefore), maxStep)
            } else if activeDir == .delay {
                plannedStep = min(abs(remainingBefore), maxStep)
            }

            let dayDevs = deviations.filter { $0.dayIndex == d }
            let devAdj = computeDeviationEffect(deviations: dayDevs, direction: activeDir)
            cumulativeDeviation = ((cumulativeDeviation + devAdj) * 100).rounded() / 100

            var netStep = max(-2.6, min(3.2, plannedStep + devAdj))
            if activeDir == .advance && netStep < 0 && cumulativeShift + netStep < activeTarget && devAdj <= 0 {
                netStep = activeTarget - cumulativeShift
            } else if activeDir == .delay && netStep > 0 && cumulativeShift + netStep > activeTarget && devAdj >= 0 {
                netStep = activeTarget - cumulativeShift
            }

            let actualShift = (netStep * 100).rounded() / 100
            cumulativeShift = ((cumulativeShift + actualShift) * 100).rounded() / 100

            let remainingAfter = ((activeTarget - cumulativeShift) * 100).rounded() / 100
            let totalMag = abs(targetSignedShift)
            let adaptPct: Int = {
                if direction.isZeroShift { return 100 }
                if direction.chosenDirection == .stayHome {
                    return max(0, min(100, Int((100.0 - abs(cumulativeShift) * 18.0).rounded())))
                }
                if totalMag < 0.25 { return 100 }
                return max(0, min(100, Int(((1.0 - abs(remainingAfter) / totalMag) * 100.0).rounded())))
            }()

            if !adaptedReached && !spec.isAfterReturnArrival && adaptPct >= 90 {
                daysToAdapt = max(1, d - preShiftDays + 1)
                adaptedReached = true
            }

            let cycleCbtMinDate = day0CbtMinDate.addingTimeInterval(Double(cycleIndex) * daySec + cumulativeShift * hourSec)
            let originOffH = Double(TimezoneMath.offsetMinutes(at: dayMid, in: origin.timeZone)) / 60.0
            let destOffH = Double(TimezoneMath.offsetMinutes(at: dayMid, in: destination.timeZone)) / 60.0

            let cbtMinUtcH = TimezoneMath.fractionalHour(of: cycleCbtMinDate, in: .gmt)
            let cbtMinOriginH = TimezoneMath.normalizeHour(cbtMinUtcH + originOffH)
            let cbtMinDestH = TimezoneMath.normalizeHour(cbtMinUtcH + destOffH)
            let dlmoDestH = TimezoneMath.normalizeHour(cbtMinDestH - baseline.dlmoToCbtMinGapHours)

            let (title, subtitle) = dayLabels(
                spec: spec,
                origin: origin,
                destination: destination,
                direction: direction,
                isReturnDay: isReturnDay,
                adaptPct: adaptPct,
                remainingAfter: remainingAfter
            )

            let phase = PhasePoint(
                dayIndex: d,
                dateLabel: spec.dateStr,
                dayLabel: TimezoneMath.formatPrettyDate(dayMid, in: spec.contextTimeZone),
                isPreShift: spec.isPreShift,
                isTravelDay: isTravelDay,
                isReturnDay: isReturnDay,
                activeDirection: activeDir,
                cbtMinUtcHour: cbtMinUtcH,
                cbtMinDestHour: cbtMinDestH,
                cbtMinOriginHour: cbtMinOriginH,
                dlmoDestHour: dlmoDestH,
                targetCbtMinDestHour: baseline.cbtMinOriginHour,
                remainingShiftHours: remainingAfter,
                dailyShiftHours: actualShift,
                adaptationPercent: adaptPct,
                contextTimeZoneIdentifier: spec.contextTimeZone.identifier,
                deviationAdjustmentHours: devAdj,
                cumulativeDeviationHours: cumulativeDeviation
            )

            let flightsToEmit = flightsOnDay.filter { fl in
                guard !emittedFlightIds.contains(fl.leg.id) else { return false }
                let depStr = TimezoneMath.formatDateString(fl.depDate, in: spec.contextTimeZone)
                if depStr == spec.dateStr || fl.depDate < dayStart {
                    emittedFlightIds.insert(fl.leg.id)
                    return true
                }
                return false
            }

            let dayCues = buildDayCues(
                dayIndex: d,
                spec: spec,
                cycleCbtMinDate: cycleCbtMinDate,
                outboundArrival: outboundArrival,
                isDaytimeSameCycleArrival: isDaytimeSameCycleArrival,
                activeDir: activeDir,
                isZeroShift: direction.isZeroShift,
                remainingAfter: remainingAfter,
                profile: profile,
                baseline: baseline,
                origin: origin,
                destination: destination,
                isTravelDay: isTravelDay,
                flights: resolved,
                flightsToEmit: flightsToEmit,
                adaptationPercent: adaptPct
            )

            days.append(DayPlan(
                dayIndex: d,
                dateStr: spec.dateStr,
                title: title,
                subtitle: subtitle,
                contextTimeZoneIdentifier: spec.contextTimeZone.identifier,
                contextCity: spec.contextCity,
                phase: phase,
                cues: dayCues,
                flightsOnDay: flightsOnDay.map { $0.leg }
            ))

            for cue in dayCues where allCuesById[cue.id] == nil {
                allCuesById[cue.id] = cue
            }
        }

        if !adaptedReached && !direction.isZeroShift {
            let lastOut = days.reversed().first { !$0.phase.isReturnDay } ?? days.last
            let rem = abs(lastOut?.phase.remainingShiftHours ?? 0)
            let rate = direction.chosenDirection == .advance ? rates.advanceRate : rates.delayRate
            let simDays = max(1, (lastOut?.dayIndex ?? 0) - preShiftDays + 1)
            daysToAdapt = simDays + Int(ceil(rem / max(0.5, rate)))
        }

        let unassisted = max(1.0, min(direction.advanceHours, direction.delayHours))
        let efficiency: Int
        if direction.isZeroShift {
            efficiency = 0
        } else if direction.chosenDirection == .stayHome {
            efficiency = 72
        } else {
            let pct = ((unassisted - max(1.0, Double(daysToAdapt) - Double(preShiftDays) * 0.7)) / unassisted) * 100.0 + 28.0
            efficiency = min(84, max(35, Int(pct.rounded())))
        }

        let allCues = allCuesById.values.sorted {
            if $0.startDate != $1.startDate { return $0.startDate < $1.startDate }
            return $0.priority < $1.priority
        }

        return ProtocolPlan(
            trip: trip,
            profile: profile,
            originAirport: origin,
            destinationAirport: destination,
            direction: direction,
            days: days,
            allCues: allCues,
            baseline: baseline,
            daysToAdapt: daysToAdapt,
            estimatedSymptomReductionPct: efficiency,
            deviations: deviations,
            scheduleWarnings: warnings
        )
    }

    public static func liveState(for plan: ProtocolPlan, at now: Date, completedCueIds: Set<String> = []) -> LiveCircadianState {
        let active = plan.allCues
            .filter { now >= $0.startDate && now <= $0.endDate && !completedCueIds.contains($0.id) }
            .sorted {
                if $0.category.physiologicalRank != $1.category.physiologicalRank {
                    return $0.category.physiologicalRank < $1.category.physiologicalRank
                }
                return $0.startDate < $1.startDate
            }

        let upcoming = plan.allCues
            .filter { $0.startDate > now && !completedCueIds.contains($0.id) }
            .sorted { $0.startDate < $1.startDate }

        let dayIdx: Int = {
            if let p = active.first { return p.dayIndex }
            var best = 0
            for day in plan.days {
                if let firstCue = day.cues.first, firstCue.startDate <= now.addingTimeInterval(6 * hourSec) {
                    best = day.dayIndex
                }
            }
            return best
        }()

        let adaptPct = plan.days.indices.contains(dayIdx) ? plan.days[dayIdx].phase.adaptationPercent : 0

        let atmosphere: CircadianAtmosphere
        if active.contains(where: { $0.category == .sleep }) {
            atmosphere = .night
        } else if active.contains(where: { $0.category == .avoidLight || $0.category == .melatonin }) {
            atmosphere = .dusk
        } else if active.contains(where: { $0.category == .seekLight || $0.category == .exercise }) {
            atmosphere = .solar
        } else {
            atmosphere = active.first?.category.atmosphere ?? .amber
        }

        return LiveCircadianState(
            atmosphere: atmosphere,
            activeCues: active,
            primaryCue: active.first,
            upcomingSteps: Array(upcoming.prefix(6)),
            activeDayIndex: dayIdx,
            adaptationPercent: adaptPct
        )
    }

    public static func buildWidgetSnapshot(
        from plan: ProtocolPlan,
        completedCueIds: [String] = [],
        now: Date = Date()
    ) -> WidgetSnapshot {
        let state = liveState(for: plan, at: now, completedCueIds: Set(completedCueIds))
        let day = plan.days.indices.contains(state.activeDayIndex) ? plan.days[state.activeDayIndex] : plan.days.first
        let badge: String
        if plan.direction.isZeroShift {
            badge = "Same Timezone"
        } else if plan.direction.chosenDirection == .stayHome {
            badge = "Stay on \(plan.originAirport.iata)"
        } else if plan.direction.chosenDirection == .advance {
            badge = "Advance +\(String(format: "%.0f", plan.direction.advanceHours))h"
        } else {
            badge = "Delay −\(String(format: "%.0f", plan.direction.delayHours))h"
        }

        // Keep cues spanning [now - 12h, now + 72h] for exact WidgetKit timeline transitions
        let windowStart = now.addingTimeInterval(-12 * hourSec)
        let windowEnd = now.addingTimeInterval(72 * hourSec)
        let relevant = plan.allCues.filter { $0.endDate >= windowStart && $0.startDate <= windowEnd }
        let cuesForWidget = relevant.isEmpty ? Array(plan.allCues.prefix(18)) : Array(relevant.prefix(24))

        let destTz = plan.destinationAirport.timeZone
        let phaseSeries: [PhaseCurveDaySample] = plan.days.map { d in
            let anchorDate = TimezoneMath.zonedDateAndHour(d.dateStr, hour: 12.0, in: destTz)
            return PhaseCurveDaySample(
                dayIndex: d.dayIndex,
                dayLabel: d.phase.dayLabel,
                date: anchorDate,
                cbtMinDestHour: d.phase.cbtMinDestHour,
                dlmoDestHour: d.phase.dlmoDestHour,
                targetCbtMinDestHour: d.phase.targetCbtMinDestHour,
                adaptationPercent: d.phase.adaptationPercent,
                isTravelDay: d.phase.isTravelDay
            )
        }

        let activeCbt = day?.phase.cbtMinDestHour ?? 4.5
        let targetCbt = day?.phase.targetCbtMinDestHour ?? activeCbt

        return WidgetSnapshot(
            updatedAt: now,
            tripName: plan.trip.name,
            originIata: plan.originAirport.iata,
            destinationIata: plan.destinationAirport.iata,
            destinationTimeZoneIdentifier: plan.destinationAirport.timeZoneIdentifier,
            chosenDirection: plan.direction.chosenDirection,
            strategyBadge: badge,
            adaptationPercent: day?.phase.adaptationPercent ?? 0,
            cbtMinDestHour: activeCbt,
            targetCbtMinDestHour: targetCbt,
            cbtMinDestLabel: TimezoneMath.formatFractionalHour(activeCbt),
            remainingShiftHours: day?.phase.remainingShiftHours ?? 0,
            phaseSeries: phaseSeries,
            cues: cuesForWidget,
            completedCueIds: completedCueIds
        )
    }

    // MARK: - Private Helpers

    private static func analyzeDirection(
        origin: Airport,
        destination: Airport,
        firstDep: Date,
        outboundArrival: Date,
        tripDurationHours: Double?,
        profile: UserProfile,
        strategy: StrategyMode
    ) -> DirectionAnalysis {
        let origMin = TimezoneMath.offsetMinutes(at: firstDep, in: origin.timeZone)
        let destMin = TimezoneMath.offsetMinutes(at: outboundArrival, in: destination.timeZone)
        let rawDelta = Double(destMin - origMin) / 60.0

        let advHours = (TimezoneMath.normalizeHour(rawDelta) * 100).rounded() / 100
        let delHours = advHours == 0 ? 0 : ((24.0 - advHours) * 100).rounded() / 100
        let minShift = min(advHours, delHours)
        let isZero = minShift < 0.1

        let rates = computeDailyShiftRates(profile: profile)
        let estAdv = advHours == 0 ? 0 : ((advHours / rates.advanceRate) * 10).rounded() / 10
        let estDel = delHours == 0 ? 0 : ((delHours / rates.delayRate) * 10).rounded() / 10

        let stayHomeRec = !isZero && (tripDurationHours.map { $0 <= 60 } ?? false) && minShift >= 4
        let recommended: ShiftDirection = (isZero || stayHomeRec) ? .stayHome : (estDel <= estAdv ? .delay : .advance)

        let chosen: ShiftDirection
        if isZero {
            chosen = .stayHome
        } else {
            switch strategy {
            case .auto: chosen = recommended
            case .advance: chosen = .advance
            case .delay: chosen = .delay
            case .stayHome: chosen = .stayHome
            }
        }

        let rationale: String
        if isZero {
            rationale = "\(origin.city) and \(destination.city) share the same UTC offset — no circadian shift needed."
        } else if chosen == .stayHome {
            rationale = "Anchoring on \(origin.city) home time prevents circadian whiplash across a short trip."
        } else if chosen == .delay {
            if advHours < delHours {
                rationale = "Delaying \(delHours)h (~\(estDel)d at \(rates.delayRate)h/d) is faster than advancing \(advHours)h (~\(estAdv)d) and avoids eastward antidromic rebound."
            } else {
                rationale = "Delaying \(delHours)h westward aligns with the human ~24.2h intrinsic clock (~\(estDel)d at \(rates.delayRate)h/d)."
            }
        } else {
            rationale = "Advancing \(advHours)h eastward is the fastest path (~\(estAdv)d at \(rates.advanceRate)h/d) with post-CBTmin morning light and evening darkness."
        }

        return DirectionAnalysis(
            rawEastwardDeltaHours: rawDelta,
            advanceHours: advHours,
            delayHours: delHours,
            estimatedAdvanceDays: estAdv,
            estimatedDelayDays: estDel,
            recommendedDirection: recommended,
            chosenDirection: chosen,
            stayHomeRecommended: stayHomeRec,
            isZeroShift: isZero,
            tripDurationHours: tripDurationHours,
            rationale: rationale
        )
    }

    private static func computeDeviationEffect(deviations: [DeviationLog], direction: ShiftDirection) -> Double {
        var effect = 0.0
        for dev in deviations {
            let mag = max(0.25, min(6.0, dev.hours.isFinite ? dev.hours : 1.0))
            switch dev.type {
            case .missedLight:
                if direction == .advance { effect += mag * 0.4 }
                else if direction == .delay { effect -= mag * 0.4 }
            case .unexpectedLight:
                if direction == .advance { effect += mag * 0.6 }
                else if direction == .delay { effect -= mag * 0.6 }
                else { effect += mag * 0.45 }
            case .sleptLater:
                effect += mag * 0.35
            case .sleptEarlier:
                effect -= mag * 0.35
            case .skippedMelatonin:
                if direction == .advance { effect += 0.25 }
                else if direction == .delay { effect -= 0.15 }
            }
        }
        return (effect * 100).rounded() / 100
    }

    private static func buildDaySpecs(
        origin: Airport,
        destination: Airport,
        firstDep: Date,
        outboundArrival: Date,
        returnDep: Date?,
        finalReturnLeg: ResolvedLeg?,
        preShiftDays: Int,
        estimatedActiveDays: Int,
        isDaytimeSameCycleArrival: Bool
    ) -> [DaySpec] {
        var specs: [DaySpec] = []
        let firstDepDateOrigin = TimezoneMath.formatDateString(firstDep, in: origin.timeZone)
        let arrivalDateDest = TimezoneMath.formatDateString(outboundArrival, in: destination.timeZone)

        for i in stride(from: preShiftDays, through: 0, by: -1) {
            specs.append(DaySpec(
                dateStr: TimezoneMath.addCalendarDays(firstDepDateOrigin, days: -i),
                contextTimeZone: origin.timeZone,
                contextCity: origin.city,
                isPreShift: i > 0,
                isDepartureDay: i == 0,
                isArrivalDay: false,
                inDestinationContext: false,
                isAfterReturnArrival: false,
                sharesCycleWithPrev: false,
                destDayNumber: 0,
                preShiftDaysRemaining: i
            ))
        }

        if let retDep = returnDep {
            let retDepDateDest = TimezoneMath.formatDateString(retDep, in: destination.timeZone)
            let span = max(1, TimezoneMath.diffCalendarDays(from: arrivalDateDest, to: retDepDateDest) + 1)
            if span <= 14 {
                for k in 0..<span {
                    specs.append(DaySpec(
                        dateStr: TimezoneMath.addCalendarDays(arrivalDateDest, days: k),
                        contextTimeZone: destination.timeZone,
                        contextCity: destination.city,
                        isPreShift: false, isDepartureDay: false, isArrivalDay: k == 0,
                        inDestinationContext: true, isAfterReturnArrival: false,
                        sharesCycleWithPrev: k == 0 && isDaytimeSameCycleArrival,
                        destDayNumber: k, preShiftDaysRemaining: 0
                    ))
                }
            } else {
                let outboundDays = min(span - 2, max(4, estimatedActiveDays))
                for k in 0..<outboundDays {
                    specs.append(DaySpec(
                        dateStr: TimezoneMath.addCalendarDays(arrivalDateDest, days: k),
                        contextTimeZone: destination.timeZone,
                        contextCity: destination.city,
                        isPreShift: false, isDepartureDay: false, isArrivalDay: k == 0,
                        inDestinationContext: true, isAfterReturnArrival: false,
                        sharesCycleWithPrev: k == 0 && isDaytimeSameCycleArrival,
                        destDayNumber: k, preShiftDaysRemaining: 0
                    ))
                }
                for offset in [-1, 0] {
                    let dStr = TimezoneMath.addCalendarDays(retDepDateDest, days: offset)
                    if !specs.contains(where: { $0.inDestinationContext && $0.dateStr == dStr }) {
                        specs.append(DaySpec(
                            dateStr: dStr,
                            contextTimeZone: destination.timeZone,
                            contextCity: destination.city,
                            isPreShift: false, isDepartureDay: false, isArrivalDay: false,
                            inDestinationContext: true, isAfterReturnArrival: false,
                            sharesCycleWithPrev: false,
                            destDayNumber: TimezoneMath.diffCalendarDays(from: arrivalDateDest, to: dStr),
                            preShiftDaysRemaining: 0
                        ))
                    }
                }
            }
        } else {
            for k in 0..<estimatedActiveDays {
                specs.append(DaySpec(
                    dateStr: TimezoneMath.addCalendarDays(arrivalDateDest, days: k),
                    contextTimeZone: destination.timeZone,
                    contextCity: destination.city,
                    isPreShift: false, isDepartureDay: false, isArrivalDay: k == 0,
                    inDestinationContext: true, isAfterReturnArrival: false,
                    sharesCycleWithPrev: k == 0 && isDaytimeSameCycleArrival,
                    destDayNumber: k, preShiftDaysRemaining: 0
                ))
            }
        }

        if let retLeg = finalReturnLeg {
            let retArrOrigin = TimezoneMath.formatDateString(retLeg.arrDate, in: origin.timeZone)
            for r in 0..<3 {
                specs.append(DaySpec(
                    dateStr: TimezoneMath.addCalendarDays(retArrOrigin, days: r),
                    contextTimeZone: origin.timeZone,
                    contextCity: origin.city,
                    isPreShift: false, isDepartureDay: false, isArrivalDay: false,
                    inDestinationContext: false, isAfterReturnArrival: true,
                    sharesCycleWithPrev: false, destDayNumber: r, preShiftDaysRemaining: 0
                ))
            }
        }

        return specs
    }

    private static func dayLabels(
        spec: DaySpec,
        origin: Airport,
        destination: Airport,
        direction: DirectionAnalysis,
        isReturnDay: Bool,
        adaptPct: Int,
        remainingAfter: Double
    ) -> (String, String) {
        if spec.isPreShift {
            let t = spec.preShiftDaysRemaining == 1 ? "1 Day Before" : "\(spec.preShiftDaysRemaining) Days Before"
            let s = direction.chosenDirection == .stayHome ? "Lock home rhythm in \(origin.city)" : "Pre-shift in \(origin.city)"
            return (t, s)
        }
        if spec.isDepartureDay {
            return ("Departure Day", "\(origin.iata) → \(destination.iata)")
        }
        if spec.isArrivalDay {
            return ("Arrival in \(destination.city)", direction.isZeroShift ? "Same timezone" : "Anchor light & meals")
        }
        if isReturnDay && !spec.isAfterReturnArrival {
            return ("Return Flight Day", "Returning to \(origin.city)")
        }
        if spec.isAfterReturnArrival {
            return (spec.destDayNumber == 0 ? "Return Arrival" : "Back in \(origin.city)", adaptPct >= 90 ? "Baseline restored" : "Re-anchoring to \(origin.city)")
        }
        let s = adaptPct >= 90 ? "Synchronized" : "\(adaptPct)% adapted · \(String(format: "%.1f", abs(remainingAfter)))h left"
        return ("Day \(spec.destDayNumber) in \(destination.city)", s)
    }

    private static func overlapsAnyFlight(start: Date, end: Date, flights: [ResolvedLeg]) -> Bool {
        flights.contains { start < $0.arrDate && end > $0.depDate }
    }

    private static func buildDayCues(
        dayIndex: Int,
        spec: DaySpec,
        cycleCbtMinDate: Date,
        outboundArrival: Date,
        isDaytimeSameCycleArrival: Bool,
        activeDir: ShiftDirection,
        isZeroShift: Bool,
        remainingAfter: Double,
        profile: UserProfile,
        baseline: BaselineMarkers,
        origin: Airport,
        destination: Airport,
        isTravelDay: Bool,
        flights: [ResolvedLeg],
        flightsToEmit: [ResolvedLeg],
        adaptationPercent: Int
    ) -> [CircadianCue] {
        var cues: [CircadianCue] = []
        let tzId = spec.contextTimeZone.identifier
        let sleepDur = baseline.sleepDurationHours
        let needsShift = !isZeroShift && abs(remainingAfter) >= 0.45 && activeDir != .stayHome

        let wakeOffset: Double = (activeDir == .advance && needsShift) ? 2.0 : ((activeDir == .delay && needsShift) ? 3.0 : 2.5)
        let wakeDate = cycleCbtMinDate.addingTimeInterval(wakeOffset * hourSec)
        let nextSleepStart = wakeDate.addingTimeInterval((24.0 - sleepDur) * hourSec)
        let nextSleepEnd = nextSleepStart.addingTimeInterval(sleepDur * hourSec)
        let cbtMinLocalH = TimezoneMath.fractionalHour(of: cycleCbtMinDate, in: spec.contextTimeZone)

        let emitMorning = !spec.sharesCycleWithPrev
        let emitEvening = !(spec.isDepartureDay && isDaytimeSameCycleArrival)

        // 1. Flights (deduplicated)
        for fl in flightsToEmit {
            let depStr = TimezoneMath.formatTime(fl.depDate, in: fl.from.timeZone)
            let arrStr = TimezoneMath.formatTime(fl.arrDate, in: fl.to.timeZone)
            let hrs = String(format: "%.1f", fl.arrDate.timeIntervalSince(fl.depDate) / hourSec)
            cues.append(CircadianCue(
                id: "flight-\(fl.leg.id)",
                dayIndex: dayIndex,
                category: .flight,
                title: "\(fl.from.iata) → \(fl.to.iata)\(fl.leg.flightNumber.map { " (\($0))" } ?? "")",
                shortLabel: fl.leg.flightNumber ?? "\(fl.from.iata)→\(fl.to.iata)",
                startDate: fl.depDate,
                endDate: fl.arrDate,
                isPointEvent: false,
                guidance: "Departs \(fl.from.city) \(depStr) · Arrives \(fl.to.city) \(arrStr). Set watch to \(fl.to.city) time at boarding, hydrate well, and avoid alcohol.",
                scienceNote: "Low cabin humidity and altitude pressure increase fatigue; follow in-flight light and fasting windows closely.",
                intensity: "\(hrs)h flight",
                inFlight: true,
                contextTimeZoneIdentifier: tzId,
                priority: 1
            ))
        }

        // 2. Core Sleep
        if emitEvening {
            let inFl = overlapsAnyFlight(start: nextSleepStart, end: nextSleepEnd, flights: flights)
            cues.append(CircadianCue(
                id: "d\(dayIndex)-sleep",
                dayIndex: dayIndex,
                category: .sleep,
                title: inFl ? "In-Flight Sleep Window" : "Target Core Sleep",
                shortLabel: "Sleep",
                startDate: nextSleepStart,
                endDate: nextSleepEnd,
                isPointEvent: false,
                guidance: inFl ? "Use blackout eye mask & ANC headphones; skip late cabin snacks." : "Aim for \(String(format: "%.1f", sleepDur))h of cool, dark sleep.",
                scienceNote: "Centered around estimated CBTmin (\(TimezoneMath.formatFractionalHour(cbtMinLocalH))) to consolidate slow-wave and REM sleep.",
                intensity: "\(String(format: "%.1f", sleepDur))h",
                inFlight: inFl,
                contextTimeZoneIdentifier: tzId,
                priority: 1
            ))
        }

        // 3. Bright Light & Light Avoidance
        if activeDir == .advance && needsShift {
            if emitMorning {
                let s = wakeDate
                let e = wakeDate.addingTimeInterval(3.5 * hourSec)
                let inFl = overlapsAnyFlight(start: s, end: e, flights: flights)
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-seek-light",
                    dayIndex: dayIndex,
                    category: .seekLight,
                    title: "Seek Bright Light (Advance)",
                    shortLabel: "Seek Light",
                    startDate: s,
                    endDate: e,
                    isPointEvent: false,
                    guidance: inFl ? "Open window shade if daylight is outside or use bright cabin light." : "Get 30–60 min of natural outdoor daylight without sunglasses.",
                    scienceNote: "Immediately follows CBTmin (\(TimezoneMath.formatFractionalHour(cbtMinLocalH))), hitting the peak phase-advance lobe of the light PRC.",
                    intensity: "2,500–10,000 lux",
                    inFlight: inFl,
                    contextTimeZoneIdentifier: tzId,
                    priority: 1
                ))
            }
            if emitEvening {
                let s = nextSleepStart.addingTimeInterval(-3.5 * hourSec)
                let e = nextSleepStart
                let inFl = overlapsAnyFlight(start: s, end: e, flights: flights)
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-avoid-light",
                    dayIndex: dayIndex,
                    category: .avoidLight,
                    title: "Avoid Bright Light (Evening Shield)",
                    shortLabel: "Avoid Light",
                    startDate: s,
                    endDate: e,
                    isPointEvent: false,
                    guidance: inFl ? "Lower window shade, dim screens, and wear amber blue-blockers." : "Dim lights (<50 lux) and wear amber glasses before bed.",
                    scienceNote: "Evening light suppresses endogenous melatonin and delays your clock in the wrong direction.",
                    intensity: "< 50 lux",
                    inFlight: inFl,
                    contextTimeZoneIdentifier: tzId,
                    priority: 1
                ))
            }
        } else if activeDir == .delay && needsShift {
            if emitMorning {
                let s = wakeDate
                let e = wakeDate.addingTimeInterval(3.5 * hourSec)
                let inFl = overlapsAnyFlight(start: s, end: e, flights: flights)
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-avoid-light",
                    dayIndex: dayIndex,
                    category: .avoidLight,
                    title: "Avoid Bright Light (Morning Shield)",
                    shortLabel: "Avoid Light",
                    startDate: s,
                    endDate: e,
                    isPointEvent: false,
                    guidance: "Wear dark sunglasses outdoors and stay in dim lighting until this window ends.",
                    scienceNote: "Morning light right after CBTmin (\(TimezoneMath.formatFractionalHour(cbtMinLocalH))) would advance your clock backwards against your westward delay.",
                    intensity: "Sunglasses",
                    inFlight: inFl,
                    contextTimeZoneIdentifier: tzId,
                    priority: 1
                ))
            }
            if emitEvening {
                let s = nextSleepStart.addingTimeInterval(-3.5 * hourSec)
                let e = nextSleepStart.addingTimeInterval(-0.5 * hourSec)
                let inFl = overlapsAnyFlight(start: s, end: e, flights: flights)
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-seek-light",
                    dayIndex: dayIndex,
                    category: .seekLight,
                    title: "Seek Bright Light (Delay)",
                    shortLabel: "Seek Light",
                    startDate: s,
                    endDate: e,
                    isPointEvent: false,
                    guidance: "Stay in bright indoor lighting or late afternoon sunlight to push your biological evening later.",
                    scienceNote: "Evening light prior to CBTmin activates the delay lobe of the human PRC (~1.8–2.1h/day).",
                    intensity: "1,000–10,000 lux",
                    inFlight: inFl,
                    contextTimeZoneIdentifier: tzId,
                    priority: 1
                ))
            }
        } else {
            if emitMorning {
                let s = wakeDate.addingTimeInterval(0.5 * hourSec)
                let e = wakeDate.addingTimeInterval(3.0 * hourSec)
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-seek-light",
                    dayIndex: dayIndex,
                    category: .seekLight,
                    title: (!isZeroShift && activeDir == .stayHome) ? "Anchor Light (\(origin.city))" : "Morning Daylight Anchor",
                    shortLabel: "Anchor Light",
                    startDate: s,
                    endDate: e,
                    isPointEvent: false,
                    guidance: "Get 30–45 min of crisp morning daylight to lock your rhythm.",
                    scienceNote: "Consistent morning daylight reinforces SCN entrainment.",
                    intensity: "Outdoor light",
                    inFlight: overlapsAnyFlight(start: s, end: e, flights: flights),
                    contextTimeZoneIdentifier: tzId,
                    priority: 2
                ))
            }
            if emitEvening && !isZeroShift && activeDir == .stayHome && spec.inDestinationContext {
                let s = nextSleepStart.addingTimeInterval(-3.0 * hourSec)
                let e = nextSleepStart
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-avoid-light",
                    dayIndex: dayIndex,
                    category: .avoidLight,
                    title: "Shield Clock (Stay on \(origin.city))",
                    shortLabel: "Avoid Light",
                    startDate: s,
                    endDate: e,
                    isPointEvent: false,
                    guidance: "Wear dark sunglasses outdoors during your \(origin.city) biological evening.",
                    scienceNote: "Shielding evening light stops your SCN from drifting on a short trip.",
                    intensity: "Sunglasses",
                    inFlight: overlapsAnyFlight(start: s, end: e, flights: flights),
                    contextTimeZoneIdentifier: tzId,
                    priority: 1
                ))
            }
        }

        // 4. Melatonin
        if emitEvening && profile.useMelatonin && (needsShift || (spec.isArrivalDay && !isZeroShift)) {
            let isAdv = activeDir == .advance
            let melDate = nextSleepStart.addingTimeInterval((isAdv ? -2.0 : -0.75) * hourSec)
            let doseStr = profile.melatoninDoseMg == floor(profile.melatoninDoseMg)
                ? "\(Int(profile.melatoninDoseMg)) mg"
                : "\(profile.melatoninDoseMg) mg"
            cues.append(CircadianCue(
                id: "d\(dayIndex)-melatonin",
                dayIndex: dayIndex,
                category: .melatonin,
                title: isAdv ? "Take \(doseStr) Melatonin (Advance)" : "Take \(doseStr) Melatonin (Sleep Anchor)",
                shortLabel: "Melatonin \(doseStr)",
                startDate: melDate,
                endDate: melDate.addingTimeInterval(15 * 60),
                isPointEvent: true,
                guidance: isAdv ? "Take \(doseStr) immediate-release melatonin 2h before target sleep." : "Take \(doseStr) melatonin 45 min before target sleep.",
                scienceNote: "Low physiological doses (0.5–1 mg) bind MT1/MT2 receptors to shift phase with minimal next-day grogginess (Burgess et al.).",
                intensity: doseStr,
                inFlight: overlapsAnyFlight(start: melDate, end: melDate.addingTimeInterval(900), flights: flights),
                contextTimeZoneIdentifier: tzId,
                priority: 2
            ))
        }

        // 5. Caffeine
        if profile.useCaffeine {
            let cafStart = wakeDate.addingTimeInterval(1.0 * hourSec)
            let cafCutoff = nextSleepStart.addingTimeInterval(-profile.caffeineCutoffHours * hourSec)
            if emitMorning && cafCutoff > cafStart.addingTimeInterval(0.75 * hourSec) {
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-caffeine-window",
                    dayIndex: dayIndex,
                    category: .caffeineWindow,
                    title: "Strategic Caffeine Window",
                    shortLabel: "Caffeine OK",
                    startDate: cafStart,
                    endDate: cafCutoff,
                    isPointEvent: false,
                    guidance: "Moderate caffeine (75–150 mg) early in this window supports alertness.",
                    scienceNote: "Waiting ~60 min post-wake respects cortisol awakening while clearing adenosine.",
                    intensity: "75–150 mg",
                    inFlight: overlapsAnyFlight(start: cafStart, end: cafCutoff, flights: flights),
                    contextTimeZoneIdentifier: tzId,
                    priority: 3
                ))
            }
            if emitEvening {
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-caffeine-cutoff",
                    dayIndex: dayIndex,
                    category: .caffeineCutoff,
                    title: "Caffeine Cutoff",
                    shortLabel: "No Caffeine",
                    startDate: cafCutoff,
                    endDate: cafCutoff.addingTimeInterval(15 * 60),
                    isPointEvent: true,
                    guidance: "Switch to water or herbal tea \(Int(profile.caffeineCutoffHours))h before target sleep.",
                    scienceNote: "Caffeine has a ~5h half-life; stopping early preserves slow-wave sleep.",
                    intensity: "\(Int(profile.caffeineCutoffHours))h pre-bed",
                    inFlight: overlapsAnyFlight(start: cafCutoff, end: cafCutoff.addingTimeInterval(900), flights: flights),
                    contextTimeZoneIdentifier: tzId,
                    priority: 2
                ))
            }
        }

        // 6. Strategic Power Nap
        if emitMorning && profile.useNaps && !isZeroShift && (isTravelDay || spec.isArrivalDay || abs(remainingAfter) >= 2.5) {
            let napStart = wakeDate.addingTimeInterval(6.25 * hourSec)
            let napEnd = napStart.addingTimeInterval((isTravelDay ? 25.0 : 20.0) * 60.0)
            if nextSleepStart.timeIntervalSince(napEnd) >= 5.5 * hourSec {
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-nap",
                    dayIndex: dayIndex,
                    category: .nap,
                    title: isTravelDay ? "Travel Recovery Nap" : "Strategic Power Nap",
                    shortLabel: "Power Nap",
                    startDate: napStart,
                    endDate: napEnd,
                    isPointEvent: false,
                    guidance: "Keep strictly to 20–25 min so you wake before deep sleep inertia.",
                    scienceNote: "Placed at the mid-day alertness trough well clear of the evening wake-maintenance zone.",
                    intensity: "20–25 min",
                    inFlight: overlapsAnyFlight(start: napStart, end: napEnd, flights: flights),
                    contextTimeZoneIdentifier: tzId,
                    priority: 3
                ))
            }
        }

        // 7. Meal Anchor & Overnight Fast
        if profile.useMealTiming {
            var mealStart: Date? = nil
            var mealTitle = ""
            if spec.isArrivalDay && !isZeroShift {
                let targetBreakfast = TimezoneMath.zonedDateAndHour(
                    spec.dateStr,
                    hour: TimezoneMath.normalizeHour(profile.habitualWakeHour + 0.75),
                    in: destination.timeZone
                )
                if outboundArrival <= targetBreakfast {
                    mealStart = targetBreakfast
                    mealTitle = "Destination Breakfast Anchor"
                } else {
                    let earliest = outboundArrival.addingTimeInterval(0.5 * hourSec)
                    let latest = nextSleepStart.addingTimeInterval(-1.25 * hourSec)
                    if earliest <= latest {
                        mealStart = min(outboundArrival.addingTimeInterval(0.75 * hourSec), latest)
                        mealTitle = "Post-Landing Meal Anchor"
                    }
                }
            } else if emitMorning {
                mealStart = wakeDate.addingTimeInterval(0.75 * hourSec)
                mealTitle = "Circadian Breakfast Anchor"
            }

            if let mStart = mealStart {
                let mEnd = mStart.addingTimeInterval(45 * 60)
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-meal-anchor",
                    dayIndex: dayIndex,
                    category: .mealAnchor,
                    title: mealTitle,
                    shortLabel: "Meal Anchor",
                    startDate: mStart,
                    endDate: mEnd,
                    isPointEvent: false,
                    guidance: "Eat a protein-rich meal at this anchor time to reset liver and gut clocks.",
                    scienceNote: "Food-entrainable peripheral oscillators shift rapidly to your first post-fast meal (Fuller et al.).",
                    intensity: "High-protein",
                    inFlight: overlapsAnyFlight(start: mStart, end: mEnd, flights: flights),
                    contextTimeZoneIdentifier: tzId,
                    priority: 2
                ))
            }

            if emitEvening && !isZeroShift && (isTravelDay || spec.isArrivalDay || needsShift) {
                let fStart = nextSleepStart.addingTimeInterval(-3.0 * hourSec)
                let fEnd = max(fStart.addingTimeInterval(10 * hourSec), nextSleepEnd.addingTimeInterval(0.75 * hourSec))
                let fastHrs = Int((fEnd.timeIntervalSince(fStart) / hourSec).rounded())
                let inFl = overlapsAnyFlight(start: fStart, end: fEnd, flights: flights)
                cues.append(CircadianCue(
                    id: "d\(dayIndex)-meal-fast",
                    dayIndex: dayIndex,
                    category: .mealFast,
                    title: inFl ? "In-Flight Fasting Window" : "Overnight Metabolic Fast",
                    shortLabel: "Fast \(fastHrs)h",
                    startDate: fStart,
                    endDate: fEnd,
                    isPointEvent: false,
                    guidance: inFl ? "Skip late cabin meals; water or herbal tea until destination meal anchor." : "Finish dinner before this window; water & herbal tea only.",
                    scienceNote: "A \(fastHrs)h fast amplifies tomorrow's peripheral breakfast reset.",
                    intensity: "\(fastHrs)h fast",
                    inFlight: inFl,
                    contextTimeZoneIdentifier: tzId,
                    priority: 3
                ))
            }
        }

        // 8. Exercise PRC
        if profile.useExercise {
            let isDelay = activeDir == .delay && needsShift
            if isDelay ? emitEvening : emitMorning {
                let eStart = isDelay ? nextSleepStart.addingTimeInterval(-4.5 * hourSec) : wakeDate.addingTimeInterval(2.0 * hourSec)
                let eEnd = eStart.addingTimeInterval(1.0 * hourSec)
                if !overlapsAnyFlight(start: eStart, end: eEnd, flights: flights) &&
                    (!spec.sharesCycleWithPrev || eStart >= outboundArrival)
                {
                    cues.append(CircadianCue(
                        id: "d\(dayIndex)-exercise",
                        dayIndex: dayIndex,
                        category: .exercise,
                        title: isDelay ? "Evening Movement (Delay Boost)" : "Morning Aerobic Movement (Advance)",
                        shortLabel: "Exercise",
                        startDate: eStart,
                        endDate: eEnd,
                        isPointEvent: false,
                        guidance: isDelay ? "30–45 min brisk walk or gym, finishing ≥3.5h before sleep." : "30–45 min outdoor walk, run, or cycling for dual exercise + daylight boost.",
                        scienceNote: "Youngstedt et al. (2019) human exercise PRC: morning movement advances phase, evening delays.",
                        intensity: "30–45 min",
                        inFlight: false,
                        contextTimeZoneIdentifier: tzId,
                        priority: 3
                    ))
                }
            }
        }

        cues.sort {
            if $0.startDate != $1.startDate { return $0.startDate < $1.startDate }
            return $0.priority < $1.priority
        }
        return cues
    }
}

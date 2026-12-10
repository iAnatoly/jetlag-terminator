import Foundation

public enum WindDirectionBias: String, Codable, Sendable {
    case tailwind
    case headwind
    case neutral
}

public struct FlightEstimate: Equatable, Sendable {
    public let distanceKm: Int
    public let distanceMi: Int
    public let durationMinutes: Int
    public let durationLabel: String
    public let windBias: WindDirectionBias
    public let windLabel: String
}

public enum FlightEstimator {
    private static let earthRadiusKm = 6371.0088
    private static let kmToMiles = 0.621371
    private static let degToRad = Double.pi / 180.0

    public static func greatCircleDistanceKm(
        lat1: Double, lon1: Double,
        lat2: Double, lon2: Double
    ) -> Double {
        let dLat = (lat2 - lat1) * degToRad
        let dLon = (lon2 - lon1) * degToRad
        let rLat1 = lat1 * degToRad
        let rLat2 = lat2 * degToRad
        let a = sin(dLat / 2) * sin(dLat / 2)
            + cos(rLat1) * cos(rLat2) * sin(dLon / 2) * sin(dLon / 2)
        let c = 2 * atan2(sqrt(a), sqrt(max(0, 1 - a)))
        return earthRadiusKm * c
    }

    private static func signedDeltaLon(from: Double, to: Double) -> Double {
        var d = to - from
        if d > 180 { d -= 360 }
        if d < -180 { d += 360 }
        return d
    }

    public static func estimate(from: Airport, to: Airport) -> FlightEstimate {
        if from.iata == to.iata {
            return FlightEstimate(
                distanceKm: 0, distanceMi: 0, durationMinutes: 60,
                durationLabel: "1h", windBias: .neutral, windLabel: "Same airport"
            )
        }

        let distKm = greatCircleDistanceKm(lat1: from.lat, lon1: from.lon, lat2: to.lat, lon2: to.lon)
        let distMi = Int((distKm * kmToMiles).rounded())

        let cruiseKmh: Double
        if distKm < 1200 { cruiseKmh = 760 }
        else if distKm < 3500 { cruiseKmh = 840 }
        else if distKm < 7000 { cruiseKmh = 875 }
        else { cruiseKmh = 895 }

        let overheadMin: Double = distKm < 800 ? 25 : 35
        let avgAbsLat = (abs(from.lat) + abs(to.lat)) / 2.0
        let jetStrength = (avgAbsLat >= 20 && avgAbsLat <= 65)
            ? sin(((avgAbsLat - 20) / 45.0) * Double.pi)
            : 0.0

        let dLon = signedDeltaLon(from: from.lon, to: to.lon)
        let dLat = to.lat - from.lat
        let zonalKm = dLon * 111.32 * cos(avgAbsLat * degToRad)
        let meridKm = dLat * 111.32
        let planarMag = hypot(zonalKm, meridKm)
        let eastWestRatio = planarMag > 1 ? zonalKm / planarMag : 0

        let windFactor = eastWestRatio >= 0
            ? 1.0 - 0.055 * eastWestRatio * jetStrength
            : 1.0 + 0.065 * abs(eastWestRatio) * jetStrength

        let rawMin = (distKm / cruiseKmh) * 60.0 * windFactor + overheadMin
        let durationMinutes = max(45, Int((rawMin / 5.0).rounded()) * 5)

        let shiftPct = (windFactor - 1.0) * 100.0
        let windBias: WindDirectionBias
        let windLabel: String
        if shiftPct <= -1.5 {
            windBias = .tailwind
            windLabel = "Eastbound tailwind"
        } else if shiftPct >= 1.5 {
            windBias = .headwind
            windLabel = "Westbound headwind"
        } else {
            windBias = .neutral
            windLabel = "Neutral winds"
        }

        return FlightEstimate(
            distanceKm: Int(distKm.rounded()),
            distanceMi: distMi,
            durationMinutes: durationMinutes,
            durationLabel: TimezoneMath.formatDuration(minutes: durationMinutes),
            windBias: windBias,
            windLabel: windLabel
        )
    }

    public static func computeArrivalLocal(
        from: Airport,
        to: Airport,
        departureLocal: String,
        durationMinutes: Int
    ) -> String {
        let depDate = TimezoneMath.localIsoToDate(departureLocal, in: from.timeZone)
            ?? Date().addingTimeInterval(86_400)
        let arrDate = depDate.addingTimeInterval(TimeInterval(max(30, durationMinutes) * 60))
        return TimezoneMath.dateToLocalIso(arrDate, in: to.timeZone)
    }

    public static func legDurationMinutes(leg: FlightLeg) -> Int? {
        let from = AirportCatalog.airport(for: leg.fromIata)
        let to = AirportCatalog.airport(for: leg.toIata)
        guard let dep = TimezoneMath.localIsoToDate(leg.departureLocal, in: from.timeZone),
              let arr = TimezoneMath.localIsoToDate(leg.arrivalLocal, in: to.timeZone),
              arr > dep
        else { return nil }
        return Int((arr.timeIntervalSince(dep) / 60.0).rounded())
    }
}

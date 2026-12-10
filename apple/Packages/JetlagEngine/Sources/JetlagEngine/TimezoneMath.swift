import Foundation

public enum TimezoneMath {
    public static func normalizeHour(_ h: Double) -> Double {
        let mod = h.truncatingRemainder(dividingBy: 24.0)
        return mod < 0 ? mod + 24.0 : mod
    }

    public static func offsetMinutes(at date: Date, in timeZone: TimeZone) -> Int {
        timeZone.secondsFromGMT(for: date) / 60
    }

    public static func isValidLocalIso(_ iso: String) -> Bool {
        let trimmed = iso.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 16 else { return false }
        let parts = trimmed.split(separator: "T")
        guard parts.count == 2 else { return false }
        let dateParts = parts[0].split(separator: "-")
        let timeParts = parts[1].split(separator: ":")
        guard dateParts.count == 3, timeParts.count >= 2,
              let y = Int(dateParts[0]), let m = Int(dateParts[1]), let d = Int(dateParts[2]),
              let hh = Int(timeParts[0]), let mm = Int(timeParts[1])
        else { return false }
        guard (1970...2100).contains(y), (1...12).contains(m), (0...23).contains(hh), (0...59).contains(mm)
        else { return false }

        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .gmt
        let comps = DateComponents(year: y, month: m, day: d)
        guard let check = cal.date(from: comps) else { return false }
        let round = cal.dateComponents([.year, .month, .day], from: check)
        return round.year == y && round.month == m && round.day == d
    }

    /// Convert "YYYY-MM-DDTHH:mm" in a given IANA TimeZone to a UTC Date,
    /// preserving monotonicity across DST spring-forward gaps.
    public static func localIsoToDate(_ iso: String, in timeZone: TimeZone) -> Date? {
        guard isValidLocalIso(iso) else { return nil }
        let trimmed = iso.trimmingCharacters(in: .whitespacesAndNewlines)
        let parts = trimmed.split(separator: "T")
        let dParts = parts[0].split(separator: "-")
        let tParts = parts[1].split(separator: ":")
        guard let y = Int(dParts[0]), let m = Int(dParts[1]), let d = Int(dParts[2]),
              let hh = Int(tParts[0]), let mm = Int(tParts[1])
        else { return nil }

        var utcCal = Calendar(identifier: .gregorian)
        utcCal.timeZone = .gmt
        guard let naiveUtc = utcCal.date(from: DateComponents(year: y, month: m, day: d, hour: hh, minute: mm))
        else { return nil }

        let offset1 = timeZone.secondsFromGMT(for: naiveUtc)
        let guess1 = naiveUtc.addingTimeInterval(TimeInterval(-offset1))
        let offset2 = timeZone.secondsFromGMT(for: guess1)
        if offset1 == offset2 { return guess1 }

        let candidate = naiveUtc.addingTimeInterval(TimeInterval(-offset2))
        let verifyOffset = timeZone.secondsFromGMT(for: candidate)
        // Spring-forward nonexistent gap -> resolve monotonically forward to guess1
        if offset2 > offset1 && verifyOffset == offset1 {
            return guess1
        }
        return candidate
    }

    public static func dateToLocalIso(_ date: Date, in timeZone: TimeZone) -> String {
        let rounded = Date(timeIntervalSince1970: (date.timeIntervalSince1970 / 60.0).rounded() * 60.0)
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        let c = cal.dateComponents([.year, .month, .day, .hour, .minute], from: rounded)
        return String(
            format: "%04d-%02d-%02dT%02d:%02d",
            c.year ?? 2026, c.month ?? 1, c.day ?? 1, c.hour ?? 0, c.minute ?? 0
        )
    }

    public static func formatDateString(_ date: Date, in timeZone: TimeZone) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        let c = cal.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 2026, c.month ?? 1, c.day ?? 1)
    }

    public static func addCalendarDays(_ dateStr: String, days: Int) -> String {
        let parts = dateStr.split(separator: "-")
        guard parts.count == 3,
              let y = Int(parts[0]), let m = Int(parts[1]), let d = Int(parts[2])
        else { return dateStr }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .gmt
        guard let base = cal.date(from: DateComponents(year: y, month: m, day: d)),
              let next = cal.date(byAdding: .day, value: days, to: base)
        else { return dateStr }
        return formatDateString(next, in: .gmt)
    }

    public static func diffCalendarDays(from dateA: String, to dateB: String) -> Int {
        let a = dateA.split(separator: "-")
        let b = dateB.split(separator: "-")
        guard a.count == 3, b.count == 3,
              let ya = Int(a[0]), let ma = Int(a[1]), let da = Int(a[2]),
              let yb = Int(b[0]), let mb = Int(b[1]), let db = Int(b[2])
        else { return 0 }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .gmt
        guard let dA = cal.date(from: DateComponents(year: ya, month: ma, day: da)),
              let dB = cal.date(from: DateComponents(year: yb, month: mb, day: db))
        else { return 0 }
        return Int((dB.timeIntervalSince(dA) / 86_400.0).rounded())
    }

    public static func zonedDateAndHour(_ dateStr: String, hour: Double, in timeZone: TimeZone) -> Date {
        let safeHour = hour.isFinite ? hour : 0
        let dayOffset = Int(floor(safeHour / 24.0))
        let hourInDay = normalizeHour(safeHour)
        let targetDate = dayOffset == 0 ? dateStr : addCalendarDays(dateStr, days: dayOffset)
        let totalMin = Int((hourInDay * 60.0).rounded())
        let extraDay = totalMin / 1440
        let remMin = totalMin % 1440
        let finalDate = extraDay == 0 ? targetDate : addCalendarDays(targetDate, days: extraDay)
        let iso = String(format: "%@T%02d:%02d", finalDate, remMin / 60, remMin % 60)
        return localIsoToDate(iso, in: timeZone) ?? Date()
    }

    public static func fractionalHour(of date: Date, in timeZone: TimeZone) -> Double {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        let c = cal.dateComponents([.hour, .minute, .second], from: date)
        return Double(c.hour ?? 0) + Double(c.minute ?? 0) / 60.0 + Double(c.second ?? 0) / 3600.0
    }

    public static func formatFractionalHour(_ hour: Double, use24h: Bool = false) -> String {
        let norm = normalizeHour(hour)
        let totalMin = Int((norm * 60.0).rounded()) % 1440
        let h24 = totalMin / 60
        let m = totalMin % 60
        if use24h {
            return String(format: "%02d:%02d", h24, m)
        }
        let period = h24 >= 12 ? "PM" : "AM"
        let h12 = h24 % 12 == 0 ? 12 : h24 % 12
        return String(format: "%d:%02d %@", h12, m, period)
    }

    public static func formatTime(_ date: Date, in timeZone: TimeZone, use24h: Bool = false) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = timeZone
        f.dateFormat = use24h ? "HH:mm" : "h:mm a"
        return f.string(from: date)
    }

    public static func formatPrettyDate(_ date: Date, in timeZone: TimeZone) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US")
        f.timeZone = timeZone
        f.dateFormat = "EEE, MMM d"
        return f.string(from: date)
    }

    public static func formatDuration(minutes: Int) -> String {
        let clamped = max(0, minutes)
        let h = clamped / 60
        let m = clamped % 60
        if h == 0 { return "\(m)m" }
        if m == 0 { return "\(h)h" }
        return "\(h)h \(m)m"
    }
}

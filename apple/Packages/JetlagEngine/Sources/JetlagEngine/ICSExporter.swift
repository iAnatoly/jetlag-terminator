import Foundation

public enum ICSExporter {
    public static func foldLine(_ line: String, maxOctets: Int = 75) -> String {
        if line.utf8.count <= maxOctets { return line }
        var out: [String] = []
        var current = ""
        var currentBytes = 0
        for ch in line {
            let chBytes = String(ch).utf8.count
            if currentBytes + chBytes > maxOctets && !current.isEmpty {
                out.append(current)
                current = " \(ch)"
                currentBytes = 1 + chBytes
            } else {
                current.append(ch)
                currentBytes += chBytes
            }
        }
        if !current.isEmpty { out.append(current) }
        return out.joined(separator: "\r\n")
    }

    private static func formatUtc(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .gmt
        f.dateFormat = "yyyyMMdd'T'HHmmss'Z'"
        return f.string(from: date)
    }

    private static func escapeText(_ text: String) -> String {
        var s = text.replacingOccurrences(of: "\r\n", with: "\n")
        s = s.replacingOccurrences(of: "\r", with: "\n")
        s = s.replacingOccurrences(of: "\u{0085}", with: "\n")
        s = s.replacingOccurrences(of: "\u{2028}", with: "\n")
        s = s.replacingOccurrences(of: "\u{2029}", with: "\n")
        s = String(s.unicodeScalars.filter { scalar in
            let v = scalar.value
            return v == 0x0A || (v >= 0x20 && v != 0x7F)
        })
        s = s.replacingOccurrences(of: "\\", with: "\\\\")
        s = s.replacingOccurrences(of: "\n", with: "\\n")
        s = s.replacingOccurrences(of: ";", with: "\\;")
        s = s.replacingOccurrences(of: ",", with: "\\,")
        return s
    }

    private static func sanitizeUid(_ raw: String) -> String {
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-")
        let filtered = raw.unicodeScalars.map { allowed.contains($0) ? Character($0) : "-" }
        return String(filtered.prefix(64))
    }

    public static func generate(for plan: ProtocolPlan, now: Date = Date()) -> String {
        let stamp = formatUtc(now)
        let depDate = String(plan.trip.legs.first?.departureLocal.prefix(10) ?? "trip")
        let ns = sanitizeUid("\(plan.trip.id)-\(depDate)")

        var lines: [String] = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Jetlag Terminator//Circadian Jetlag Engine//EN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            "X-WR-CALNAME:\(escapeText("Jetlag Terminator: \(plan.trip.name)"))",
        ]

        var seen: Set<String> = []
        for cue in plan.allCues where !seen.contains(cue.id) {
            seen.insert(cue.id)
            let dtStart = formatUtc(cue.startDate)
            let dtEnd = formatUtc(max(cue.endDate, cue.startDate.addingTimeInterval(900)))
            let desc = [cue.guidance, "", "Science: \(cue.scienceNote)"].joined(separator: "\n")

            lines.append("BEGIN:VEVENT")
            lines.append("UID:\(sanitizeUid(cue.id))-\(ns)@jetlag-terminator.app")
            lines.append("DTSTAMP:\(stamp)")
            lines.append("DTSTART:\(dtStart)")
            lines.append("DTEND:\(dtEnd)")
            lines.append("SUMMARY:\(escapeText(cue.title))")
            lines.append("DESCRIPTION:\(escapeText(desc))")
            lines.append("CATEGORIES:\(cue.category.rawValue.uppercased())")
            if cue.priority == 1 || cue.category == .melatonin || cue.category == .caffeineCutoff {
                lines.append("BEGIN:VALARM")
                lines.append("TRIGGER:-PT10M")
                lines.append("ACTION:DISPLAY")
                lines.append("DESCRIPTION:\(escapeText(cue.title))")
                lines.append("END:VALARM")
            }
            lines.append("END:VEVENT")
        }

        lines.append("END:VCALENDAR")
        return lines.map { foldLine($0) }.joined(separator: "\r\n") + "\r\n"
    }
}

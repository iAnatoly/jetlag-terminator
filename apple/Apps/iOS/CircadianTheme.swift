import SwiftUI
import JetlagEngine

struct CircadianPalette {
    let background: Color
    let surface: Color
    let surfaceSubtle: Color
    let border: Color
    let textPrimary: Color
    let textSecondary: Color
    let accent: Color
    let colorScheme: ColorScheme

    static func palette(for atmosphere: CircadianAtmosphere) -> CircadianPalette {
        switch atmosphere {
        case .solar:
            return CircadianPalette(
                background: Color(red: 0.98, green: 0.965, blue: 0.929),
                surface: Color.white.opacity(0.88),
                surfaceSubtle: Color.black.opacity(0.045),
                border: Color.black.opacity(0.10),
                textPrimary: Color(red: 0.094, green: 0.090, blue: 0.082),
                textSecondary: Color(red: 0.30, green: 0.28, blue: 0.25),
                accent: Color(red: 0.85, green: 0.47, blue: 0.02),
                colorScheme: .light
            )
        case .amber:
            return CircadianPalette(
                background: Color(red: 0.086, green: 0.078, blue: 0.071),
                surface: Color(red: 0.13, green: 0.12, blue: 0.105),
                surfaceSubtle: Color.white.opacity(0.05),
                border: Color.white.opacity(0.12),
                textPrimary: Color(red: 0.965, green: 0.945, blue: 0.905),
                textSecondary: Color(red: 0.74, green: 0.70, blue: 0.64),
                accent: Color(red: 0.96, green: 0.62, blue: 0.04),
                colorScheme: .dark
            )
        case .dusk:
            return CircadianPalette(
                background: Color(red: 0.071, green: 0.055, blue: 0.086),
                surface: Color(red: 0.115, green: 0.092, blue: 0.145),
                surfaceSubtle: Color.white.opacity(0.05),
                border: Color(red: 0.95, green: 0.86, blue: 0.78).opacity(0.13),
                textPrimary: Color(red: 0.93, green: 0.89, blue: 0.83),
                textSecondary: Color(red: 0.73, green: 0.65, blue: 0.61),
                accent: Color(red: 0.88, green: 0.56, blue: 0.27),
                colorScheme: .dark
            )
        case .night:
            return CircadianPalette(
                background: Color(red: 0.035, green: 0.051, blue: 0.086),
                surface: Color(red: 0.071, green: 0.098, blue: 0.157),
                surfaceSubtle: Color.white.opacity(0.05),
                border: Color.white.opacity(0.13),
                textPrimary: Color(red: 0.89, green: 0.91, blue: 0.94),
                textSecondary: Color(red: 0.58, green: 0.64, blue: 0.72),
                accent: Color(red: 0.506, green: 0.549, blue: 0.973),
                colorScheme: .dark
            )
        }
    }
}

extension CueCategory {
    var tintColor: Color {
        switch self {
        case .seekLight: return Color(red: 0.96, green: 0.62, blue: 0.04)
        case .avoidLight: return Color(red: 0.66, green: 0.33, blue: 0.97)
        case .sleep: return Color(red: 0.39, green: 0.40, blue: 0.95)
        case .melatonin: return Color(red: 0.75, green: 0.52, blue: 0.99)
        case .caffeineWindow: return Color(red: 0.85, green: 0.47, blue: 0.02)
        case .caffeineCutoff: return Color(red: 0.94, green: 0.27, blue: 0.27)
        case .nap: return Color(red: 0.22, green: 0.74, blue: 0.97)
        case .mealAnchor: return Color(red: 0.06, green: 0.73, blue: 0.51)
        case .mealFast: return Color(red: 0.08, green: 0.72, blue: 0.65)
        case .exercise: return Color(red: 0.98, green: 0.45, blue: 0.09)
        case .flight: return Color(red: 0.05, green: 0.65, blue: 0.91)
        }
    }
}

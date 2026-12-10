import SwiftUI
import JetlagEngine

struct ScienceScreen: View {
    @Environment(AppStore.self) private var store
    let palette: CircadianPalette

    var body: some View {
        let plan = store.plan
        let rates = CircadianEngine.computeDailyShiftRates(profile: plan.profile)

        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("How Jetlag Terminator Solves \(plan.originAirport.city) → \(plan.destinationAirport.city)")
                    .font(.system(.title2, design: .serif))
                    .foregroundStyle(palette.textPrimary)

                Text(plan.direction.rationale)
                    .font(.subheadline)
                    .foregroundStyle(palette.textSecondary)

                Text("Baseline DLMO: \(TimezoneMath.formatFractionalHour(plan.baseline.dlmoOriginHour)) · CBTmin: \(TimezoneMath.formatFractionalHour(plan.baseline.cbtMinOriginHour)) · Advance: \(rates.advanceRate)h/d · Delay: \(rates.delayRate)h/d")
                    .font(.caption.monospaced())
                    .foregroundStyle(palette.accent)

                scienceCard("1. Light Phase Response Curve", icon: "sun.max.fill", color: .orange,
                            text: "Bright light after CBTmin shifts your SCN pacemaker earlier; light before CBTmin pushes it later. Opposing low-lux shields prevent antidromic rebound.")
                scienceCard("2. Low-Dose 0.5 mg Melatonin", icon: "pills.fill", color: .purple,
                            text: "Physiological 0.5–1 mg immediate-release doses bind MT1/MT2 receptors as effectively as 3–5 mg while minimizing next-day grogginess.")
                scienceCard("3. Peripheral Meal & Fasting Clocks", icon: "fork.knife", color: .green,
                            text: "Liver and gut oscillators rapidly entrain to a protein-rich meal breaking a 10–14h overnight or in-flight fast.")
                scienceCard("4. Exercise PRC Timing", icon: "figure.run", color: .red,
                            text: "Morning aerobic movement advances phase alongside daylight; evening movement (finished ≥3.5h before sleep) reinforces phase delay.")
                scienceCard("5. Adenosine & Sleep Architecture", icon: "cup.and.saucer.fill", color: .brown,
                            text: "Caffeine is delayed 60m post-wake and cut off 8h pre-sleep; travel power naps stay strictly 20–25m clear of the evening wake-maintenance zone.")
                scienceCard("6. 100% Local-First Privacy", icon: "lock.shield.fill", color: .indigo,
                            text: "Zero tracking, zero accounts, zero external API keys. All schedules sync locally between your iPhone, Home/Lock Screen widgets, and Apple Watch.")
            }
            .padding(16)
        }
        .background(palette.background.ignoresSafeArea())
        .navigationTitle("Science")
    }

    private func scienceCard(_ title: String, icon: String, color: Color, text: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(title, systemImage: icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(color)
            Text(text)
                .font(.caption)
                .foregroundStyle(palette.textSecondary)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(palette.surface, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(palette.border, lineWidth: 1))
    }
}

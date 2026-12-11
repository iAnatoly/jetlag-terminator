#if canImport(SwiftUI)
import SwiftUI

/// Renders the Khalsa et al. 24-hour Light Phase Response Curve (-12h .. +12h around CBTmin)
/// with Avoid/Seek light zones, crimson dashed CBTmin crossover, and a live vertical NOW time line.
public struct LightPRCCurveView: View {
    public let snapshot: WidgetSnapshot
    public let now: Date
    public let compact: Bool
    public let showFooterLabels: Bool

    public init(
        snapshot: WidgetSnapshot,
        now: Date,
        compact: Bool = false,
        showFooterLabels: Bool = true
    ) {
        self.snapshot = snapshot
        self.now = now
        self.compact = compact
        self.showFooterLabels = showFooterLabels
    }

    private var isDelay: Bool {
        snapshot.chosenDirection == .delay
    }

    private var isStayHome: Bool {
        snapshot.chosenDirection == .stayHome
    }

    public var body: some View {
        let relNow = snapshot.relativeHourFromCbtMin(at: now)
        let prcNow = CircadianEngine.prcAmplitude(relHourFromCbtMin: relNow)

        VStack(spacing: compact ? 1.5 : 4) {
            GeometryReader { geo in
                let w = geo.size.width
                let h = geo.size.height
                let padX: CGFloat = compact ? 3 : 6
                let padY: CGFloat = compact ? 4 : 8
                let plotW = max(1, w - padX * 2)
                let plotH = max(1, h - padY * 2)

                let xFor: (Double) -> CGFloat = { rel in
                    padX + CGFloat((rel + 12.0) / 24.0) * plotW
                }
                // PRC range is roughly [-2.6, +2.2]
                let minYVal: Double = -2.75
                let maxYVal: Double = 2.45
                let yFor: (Double) -> CGFloat = { val in
                    let norm = (val - minYVal) / (maxYVal - minYVal)
                    return padY + (1.0 - CGFloat(norm)) * plotH
                }

                let leftColor: Color = isStayHome ? .gray.opacity(0.14) : (isDelay ? .orange.opacity(0.22) : .purple.opacity(0.24))
                let rightColor: Color = isStayHome ? .gray.opacity(0.14) : (isDelay ? .purple.opacity(0.24) : .orange.opacity(0.22))

                Canvas { context, _ in
                    // 1. Shaded Avoid / Seek Light windows (-7h...-1.5h and +1.5h...+7h)
                    let leftRect = CGRect(
                        x: xFor(-7.5),
                        y: padY,
                        width: xFor(-1.2) - xFor(-7.5),
                        height: plotH
                    )
                    context.fill(
                        Path(roundedRect: leftRect, cornerRadius: compact ? 3 : 6),
                        with: .color(leftColor)
                    )

                    let rightRect = CGRect(
                        x: xFor(1.2),
                        y: padY,
                        width: xFor(7.5) - xFor(1.2),
                        height: plotH
                    )
                    context.fill(
                        Path(roundedRect: rightRect, cornerRadius: compact ? 3 : 6),
                        with: .color(rightColor)
                    )

                    // 2. Horizontal 0h baseline
                    var zeroLine = Path()
                    let yZero = yFor(0)
                    zeroLine.move(to: CGPoint(x: padX, y: yZero))
                    zeroLine.addLine(to: CGPoint(x: w - padX, y: yZero))
                    context.stroke(zeroLine, with: .color(.secondary.opacity(0.32)), lineWidth: 0.75)

                    // 3. Vertical dashed CBTmin crossover line at rel = 0
                    var cbtLine = Path()
                    let xZero = xFor(0)
                    cbtLine.move(to: CGPoint(x: xZero, y: padY))
                    cbtLine.addLine(to: CGPoint(x: xZero, y: h - padY))
                    context.stroke(
                        cbtLine,
                        with: .color(.pink.opacity(0.72)),
                        style: StrokeStyle(lineWidth: compact ? 1.0 : 1.2, dash: [3, 2.5])
                    )

                    // 4. Smooth PRC curve path
                    var curvePath = Path()
                    let samples = 72
                    for i in 0...samples {
                        let rel = -12.0 + (24.0 * Double(i) / Double(samples))
                        let shift = CircadianEngine.prcAmplitude(relHourFromCbtMin: rel)
                        let pt = CGPoint(x: xFor(rel), y: yFor(shift))
                        if i == 0 {
                            curvePath.move(to: pt)
                        } else {
                            curvePath.addLine(to: pt)
                        }
                    }

                    let strokeGrad = Gradient(colors: isDelay
                        ? [.orange, .pink, .purple]
                        : [.purple, .pink, .orange])

                    context.stroke(
                        curvePath,
                        with: .linearGradient(
                            strokeGrad,
                            startPoint: CGPoint(x: padX, y: yZero),
                            endPoint: CGPoint(x: w - padX, y: yZero)
                        ),
                        style: StrokeStyle(lineWidth: compact ? 2.0 : 2.6, lineCap: .round, lineJoin: .round)
                    )

                    // 5. Current Time ("NOW") vertical line + intersection dot
                    let nowX = xFor(relNow)
                    let nowY = yFor(prcNow)

                    // Subtle halo behind vertical line
                    var haloLine = Path()
                    haloLine.move(to: CGPoint(x: nowX, y: 1))
                    haloLine.addLine(to: CGPoint(x: nowX, y: h - 1))
                    context.stroke(
                        haloLine,
                        with: .color(.cyan.opacity(0.32)),
                        style: StrokeStyle(lineWidth: compact ? 4.5 : 5.5, lineCap: .round)
                    )

                    // Crisp bright NOW vertical line
                    var nowLine = Path()
                    nowLine.move(to: CGPoint(x: nowX, y: 1))
                    nowLine.addLine(to: CGPoint(x: nowX, y: h - 1))
                    context.stroke(
                        nowLine,
                        with: .color(.cyan),
                        style: StrokeStyle(lineWidth: compact ? 1.6 : 2.0, lineCap: .round)
                    )

                    // Glowing node at (nowX, nowY)
                    let outerR: CGFloat = compact ? 4.2 : 5.5
                    let innerR: CGFloat = compact ? 2.2 : 3.0
                    context.fill(
                        Path(ellipseIn: CGRect(x: nowX - outerR, y: nowY - outerR, width: outerR * 2, height: outerR * 2)),
                        with: .color(.cyan.opacity(0.42))
                    )
                    context.fill(
                        Path(ellipseIn: CGRect(x: nowX - innerR, y: nowY - innerR, width: innerR * 2, height: innerR * 2)),
                        with: .color(.white)
                    )
                }
            }

            if showFooterLabels {
                let leftLabelColor: Color = isStayHome ? .secondary : (isDelay ? .orange : .purple)
                let rightLabelColor: Color = isStayHome ? .secondary : (isDelay ? .purple : .orange)
                HStack(spacing: 0) {
                    Text(isStayHome ? "−12h" : (isDelay ? "SEEK" : "AVOID"))
                        .font(.system(size: compact ? 8 : 9, weight: .semibold, design: .monospaced))
                        .foregroundStyle(leftLabelColor)
                    Spacer()
                    Text("CBTmin \(snapshot.cbtMinDestLabel)")
                        .font(.system(size: compact ? 8 : 9, weight: .semibold, design: .monospaced))
                        .foregroundStyle(.pink)
                        .lineLimit(1)
                    Spacer()
                    Text(isStayHome ? "+12h" : (isDelay ? "AVOID" : "SEEK"))
                        .font(.system(size: compact ? 8 : 9, weight: .semibold, design: .monospaced))
                        .foregroundStyle(rightLabelColor)
                }
            }
        }
    }
}

/// Renders the multi-day CBTmin migration trajectory toward the destination Target Rhythm,
/// with flight-day shading and a live vertical NOW time line across the trip timeline.
public struct MultiDayPhaseTrajectoryView: View {
    public let snapshot: WidgetSnapshot
    public let now: Date
    public let compact: Bool

    public init(snapshot: WidgetSnapshot, now: Date, compact: Bool = false) {
        self.snapshot = snapshot
        self.now = now
        self.compact = compact
    }

    public var body: some View {
        let series = snapshot.phaseSeries
        let progress = snapshot.tripProgressFraction(at: now)

        VStack(spacing: compact ? 2 : 4) {
            GeometryReader { geo in
                let w = geo.size.width
                let h = geo.size.height
                let padX: CGFloat = compact ? 4 : 8
                let padY: CGFloat = compact ? 5 : 8
                let plotW = max(1, w - padX * 2)
                let plotH = max(1, h - padY * 2)

                Canvas { context, _ in
                    guard series.count >= 2 else { return }

                    let allHours = series.map(\.cbtMinDestHour) + [snapshot.targetCbtMinDestHour]
                    let minH = max(0.0, (allHours.min() ?? 0.0) - 2.0)
                    let maxH = min(24.0, (allHours.max() ?? 24.0) + 2.0)
                    let spanH = max(4.0, maxH - minH)

                    let xAtIndex: (Int) -> CGFloat = { idx in
                        padX + CGFloat(Double(idx) / Double(max(1, series.count - 1))) * plotW
                    }
                    let yForHour: (Double) -> CGFloat = { hr in
                        // Top = earlier hour (like web chart), bottom = later hour
                        let norm = (hr - minH) / spanH
                        return padY + CGFloat(norm) * plotH
                    }

                    // 1. Flight day vertical shading
                    let colW = plotW / CGFloat(max(1, series.count - 1))
                    for (idx, pt) in series.enumerated() where pt.isTravelDay {
                        let cx = xAtIndex(idx)
                        let rect = CGRect(x: max(padX, cx - colW * 0.38), y: padY, width: colW * 0.76, height: plotH)
                        context.fill(Path(roundedRect: rect, cornerRadius: 3), with: .color(.cyan.opacity(0.16)))
                    }

                    // 2. Target CBTmin dashed green horizontal line
                    let targetY = yForHour(snapshot.targetCbtMinDestHour)
                    var targetLine = Path()
                    targetLine.move(to: CGPoint(x: padX, y: targetY))
                    targetLine.addLine(to: CGPoint(x: w - padX, y: targetY))
                    context.stroke(
                        targetLine,
                        with: .color(.green.opacity(0.8)),
                        style: StrokeStyle(lineWidth: 1.2, dash: [4, 3])
                    )

                    // 3. CBTmin trajectory polyline + day dots
                    var path = Path()
                    for (idx, pt) in series.enumerated() {
                        let p = CGPoint(x: xAtIndex(idx), y: yForHour(pt.cbtMinDestHour))
                        if idx == 0 { path.move(to: p) } else { path.addLine(to: p) }
                    }
                    context.stroke(
                        path,
                        with: .color(.pink),
                        style: StrokeStyle(lineWidth: compact ? 2.0 : 2.4, lineCap: .round, lineJoin: .round)
                    )

                    for (idx, pt) in series.enumerated() {
                        let p = CGPoint(x: xAtIndex(idx), y: yForHour(pt.cbtMinDestHour))
                        let r: CGFloat = compact ? 2.0 : 2.6
                        context.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: r * 2, height: r * 2)), with: .color(.pink))
                    }

                    // 4. Current Time vertical line across trip days
                    let nowX = padX + CGFloat(progress) * plotW
                    let exactIdx = progress * Double(series.count - 1)
                    let lo = min(series.count - 1, max(0, Int(floor(exactIdx))))
                    let hi = min(series.count - 1, lo + 1)
                    let frac = exactIdx - Double(lo)
                    let interpHour = series[lo].cbtMinDestHour + (series[hi].cbtMinDestHour - series[lo].cbtMinDestHour) * frac
                    let nowY = yForHour(interpHour)

                    var halo = Path()
                    halo.move(to: CGPoint(x: nowX, y: 1))
                    halo.addLine(to: CGPoint(x: nowX, y: h - 1))
                    context.stroke(halo, with: .color(.cyan.opacity(0.30)), style: StrokeStyle(lineWidth: 4.5, lineCap: .round))

                    var nowLine = Path()
                    nowLine.move(to: CGPoint(x: nowX, y: 1))
                    nowLine.addLine(to: CGPoint(x: nowX, y: h - 1))
                    context.stroke(nowLine, with: .color(.cyan), style: StrokeStyle(lineWidth: 1.8, lineCap: .round))

                    context.fill(Path(ellipseIn: CGRect(x: nowX - 3.5, y: nowY - 3.5, width: 7, height: 7)), with: .color(.white))
                }
            }

            if let first = series.first, let last = series.last {
                HStack {
                    Text(first.dayLabel)
                    Spacer()
                    Text("Target \(TimezoneMath.formatFractionalHour(snapshot.targetCbtMinDestHour))")
                        .foregroundStyle(.green)
                    Spacer()
                    Text(last.dayLabel)
                }
                .font(.system(size: compact ? 8 : 9, weight: .medium, design: .monospaced))
                .foregroundStyle(.secondary)
            }
        }
    }
}
#endif

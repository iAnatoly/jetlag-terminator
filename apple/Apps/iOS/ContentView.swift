import SwiftUI
import JetlagEngine

struct ContentView: View {
    @Environment(AppStore.self) private var store
    @State private var selectedTab: Int = 0
    @State private var showRecalibrate = false

    var body: some View {
        let palette = CircadianPalette.palette(for: store.effectiveAtmosphere)

        TabView(selection: $selectedTab) {
            NavigationStack {
                TimelineScreen(
                    palette: palette,
                    onOpenRecalibrate: { showRecalibrate = true },
                    onOpenPlanner: { selectedTab = 2 }
                )
            }
            .tabItem {
                Label("Timeline", systemImage: "calendar.badge.clock")
            }
            .tag(0)

            NavigationStack {
                PhaseCurveScreen(
                    palette: palette,
                    onOpenRecalibrate: { showRecalibrate = true }
                )
            }
            .tabItem {
                Label("Phase Curve", systemImage: "waveform.path.ecg")
            }
            .tag(1)

            NavigationStack {
                TripPlannerScreen(
                    palette: palette,
                    onViewTimeline: { selectedTab = 0 }
                )
            }
            .tabItem {
                Label("Trip & Profile", systemImage: "airplane")
            }
            .tag(2)

            NavigationStack {
                ScienceScreen(palette: palette)
            }
            .tabItem {
                Label("Science", systemImage: "book.closed")
            }
            .tag(3)
        }
        .tint(palette.accent)
        .preferredColorScheme(palette.colorScheme)
        .sheet(isPresented: $showRecalibrate) {
            RecalibrateSheet(palette: palette)
                .environment(store)
        }
    }
}

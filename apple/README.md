# Jetlag Terminator — Native iOS & Apple Watch App

Native Swift 6 / SwiftUI / WidgetKit implementation of **Jetlag Terminator** for **iOS 17+** and **watchOS 10+**, sharing a standalone Swift Package (`JetlagEngine`) across all four Apple targets.

## Architecture

```text
apple/
├── project.yml                         # XcodeGen spec for all 4 Apple targets
├── Shared/
│   └── JetlagTerminator.entitlements   # Shared App Group (group.dev.toly.jetlagterminator)
├── Packages/JetlagEngine/              # Pure Swift 6 chronobiology & flight-ETA package
│   ├── Package.swift                   # Builds & tests natively with `swift test`
│   ├── Sources/JetlagEngine/
│   │   ├── Models.swift                # Codable + Sendable domain models & WidgetSnapshot
│   │   ├── TimezoneMath.swift          # DST spring-forward monotonic IANA calendar math
│   │   ├── AirportCatalog.swift        # 48 global hubs, 4 presets, offline nonstops
│   │   ├── FlightEstimator.swift       # Haversine great-circle + jet-stream ETA estimator
│   │   ├── CircadianEngine.swift       # 6-modality engine + WidgetSnapshot timeline builder
│   │   ├── ICSExporter.swift           # RFC 5545 75-octet UTF-8 folded .ics generator
│   │   └── SharedStore.swift           # App Group persistence & WatchConnectivity codec
│   └── Tests/JetlagEngineTests/
│       └── JetlagEngineTests.swift     # Swift Testing suite (8 tests)
└── Apps/
    ├── iOS/                            # Native SwiftUI iOS App (iOS 17+, Swift Charts, ShareLink)
    ├── iOSWidget/                      # Home Screen & Lock Screen WidgetKit extension
    ├── WatchApp/                       # Apple Watch Companion App (WatchConnectivity sync)
    └── WatchWidget/                    # Apple Watch Smart Stack & Complication ("Next Steps")
```

## Apple Watch Widget ("Next Adjustment Steps")

`Apps/WatchWidget/JetlagWatchWidget.swift` supports all four watchOS WidgetKit families:
- **`.accessoryRectangular` (Smart Stack & Modular Face):** Displays route (`SFO→ZRH`), adaptation `%`, active **NOW** cue, and the **next 2–3 circadian adjustment steps** with exact destination/local times.
- **`.accessoryCircular`:** Circular adaptation ring gauge with active/next SF Symbol.
- **`.accessoryCorner`:** Curved label showing the next adjustment step and time.
- **`.accessoryInline`:** Top-of-face status line (`Seek Light · Next: Avoid Light 5:30 PM`).

The `TimelineProvider` schedules exact transition entries at every upcoming cue `startDate` and `endDate` over the next 24 hours so complications flip precisely when each adjustment step begins without background polling.

## Testing the Core Swift Engine (No Full Xcode Required)

```bash
cd apple/Packages/JetlagEngine
swift test
```

## Generating & Running the Xcode Project (Requires Xcode 16+)

1. Install **Xcode** from the Mac App Store and select it:
   ```bash
   sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
   ```
2. Install **XcodeGen** and generate `JetlagTerminator.xcodeproj`:
   ```bash
   brew install xcodegen
   cd apple
   xcodegen generate
   open JetlagTerminator.xcodeproj
   ```
3. In Xcode, select your Apple Developer **Signing Team** on all 4 targets (and update `group.dev.toly.jetlagterminator` in `Shared/JetlagTerminator.entitlements` + `SharedStore.swift` if needed), then run the **`JetlagTerminator`** (iPhone) and **`JetlagTerminatorWatch`** (Apple Watch) schemes.

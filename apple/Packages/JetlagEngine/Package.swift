// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "JetlagEngine",
    platforms: [
        .iOS(.v17),
        .watchOS(.v10),
        .macOS(.v14),
    ],
    products: [
        .library(
            name: "JetlagEngine",
            targets: ["JetlagEngine"]
        ),
    ],
    targets: [
        .target(
            name: "JetlagEngine"
        ),
        .testTarget(
            name: "JetlagEngineTests",
            dependencies: ["JetlagEngine"]
        ),
    ]
)

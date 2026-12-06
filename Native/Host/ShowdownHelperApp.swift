import AppKit
import SafariServices
import SwiftUI

@main
struct ShowdownHelperApp: App {
    var body: some Scene {
        Window("Showdown Helper", id: "setup") {
            ExtensionSettingsView()
        }
        .windowResizability(.contentSize)
    }
}

private struct ExtensionSettingsView: View {
    @State private var status = ExtensionStatus.checking
    @State private var settingsError: String?

    // The extension's identifier is a child of this app's identifier, even
    // when someone signs a local copy with a different bundle prefix.
    private let extensionID = (Bundle.main.bundleIdentifier ?? "com.hughbroome.ShowdownHelper") + ".Extension"

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 14) {
                Image(nsImage: NSApp.applicationIconImage)
                    .resizable()
                    .frame(width: 58, height: 58)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 5) {
                    Text("Showdown Helper")
                        .font(.title.bold())
                    Label(status.label, systemImage: status.symbol)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            Divider()
            Text(status.instructions)
                .fixedSize(horizontal: false, vertical: true)
            if let settingsError {
                Text(settingsError)
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            Button("Open Safari Extension Settings…", action: openSafariSettings)
                .keyboardShortcut(.defaultAction)
        }
        .padding(24)
        .frame(width: 410)
        .onAppear(perform: refresh)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            refresh()
        }
    }

    private func refresh() {
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionID) { state, _ in
            // An error can mean the extension is still being registered. It
            // is distinct from Safari reporting that the user turned it off.
            status = state.map { $0.isEnabled ? .enabled : .disabled } ?? .unavailable
        }
    }

    private func openSafariSettings() {
        settingsError = nil
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionID) { error in
            guard error != nil else { return }
            DispatchQueue.main.async {
                settingsError = "Open Safari Settings, choose Extensions, and select Showdown Helper."
            }
        }
    }
}

private enum ExtensionStatus {
    case checking, enabled, disabled, unavailable

    var label: String {
        switch self {
        case .checking: "Checking Safari…"
        case .enabled: "Enabled in Safari"
        case .disabled: "Turned off in Safari"
        case .unavailable: "Safari status unavailable"
        }
    }

    var instructions: String {
        switch self {
        case .enabled:
            "Allow access to play.pokemonshowdown.com and reload your battle. Hover a Pokémon or a move to inspect its matchup."
        case .checking, .disabled, .unavailable:
            "In Safari 18 or later, turn on Showdown Helper, allow access to play.pokemonshowdown.com, and reload your battle."
        }
    }

    var symbol: String {
        switch self {
        case .checking: "clock"
        case .enabled: "checkmark.circle.fill"
        case .disabled: "circle"
        case .unavailable: "questionmark.circle"
        }
    }
}

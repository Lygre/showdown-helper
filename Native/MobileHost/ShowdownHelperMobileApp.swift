import SafariServices
import SwiftUI

@main
struct ShowdownHelperMobileApp: App {
    var body: some Scene {
        WindowGroup {
            MobileSetupView()
        }
    }
}

private struct MobileSetupView: View {
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var status = ExtensionStatus.checking
    @State private var settingsFailed = false

    private let extensionID = (Bundle.main.bundleIdentifier ?? "com.hughbroome.ShowdownHelper") + ".Extension"

    var body: some View {
        NavigationStack {
            Form {
                Section("1. Enable Showdown Helper") {
                    if #available(iOS 26.2, *) {
                        Label(status.label, systemImage: status.symbol)
                        Button("Open Extension Settings") {
                            Task { await openSettings() }
                        }
                        if settingsFailed {
                            Text("Safari’s extension settings couldn’t open automatically.")
                                .foregroundStyle(.secondary)
                        }
                    }
                    // Settings can open at its last screen even when the system
                    // accepts the request. Keep the manual route visible.
                    Text("Turn on Showdown Helper in Safari’s Manage Extensions menu or in Settings → Apps → Safari → Extensions.")
                }

                Section("2. Allow website access") {
                    Text("Visit play.pokemonshowdown.com in Safari and allow Showdown Helper to run on this website. You can change website access in Safari’s extension settings.")
                }

                Section {
                    Text("If your battle is already open in Safari, reload its tab.")
                } header: {
                    Text("3. Reload your battle")
                } footer: {
                    Text("Touch and hold a move to see its damage. Lift your finger to read.")
                }
            }
            .navigationTitle("Showdown Helper")
            .navigationBarTitleDisplayMode(textSize.isAccessibilitySize ? .inline : .large)
        }
        // Safari can persist a change shortly after returning to this app.
        // On iPad its window can also stay visible beside the setup screen.
        .task(id: scenePhase) {
            guard scenePhase == .active, #available(iOS 26.2, *) else { return }
            while !Task.isCancelled {
                await refreshStatus()
                do { try await Task.sleep(for: .seconds(5)) }
                catch { return }
            }
        }
    }

    @available(iOS 26.2, *)
    private func refreshStatus() async {
        do {
            let state = try await SFSafariExtensionManager.stateOfExtension(withIdentifier: extensionID)
            guard !Task.isCancelled else { return }
            // Safari reports extension enablement here. Website permission is
            // managed separately and the user always sees the second step.
            status = state.isEnabled ? .enabled : .disabled
        } catch {
            if !Task.isCancelled { status = .unavailable }
        }
    }

    @available(iOS 26.2, *)
    private func openSettings() async {
        var identifiers = [extensionID]
        if let team = Bundle.main.object(forInfoDictionaryKey: "ExtensionTeamIdentifier") as? String, !team.isEmpty {
            // Signed builds use a composed identifier. The simulator can
            // register an extension without the configured development team.
            identifiers.insert("\(extensionID) (\(team))", at: 0)
        }
        for identifier in identifiers {
            do {
                try await SFSafariSettings.openExtensionsSettings(forIdentifiers: [identifier])
                settingsFailed = false
                return
            } catch {
                guard scenePhase == .active else { break }
            }
        }
        settingsFailed = true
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

    var symbol: String {
        switch self {
        case .checking: "clock"
        case .enabled: "checkmark.circle.fill"
        case .disabled: "circle"
        case .unavailable: "questionmark.circle"
        }
    }
}

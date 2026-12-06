import Foundation

/// All battle calculations run in Safari. The extension never needs a native
/// message, a network connection, or access to the containing app's files.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        context.completeRequest(returningItems: [])
    }
}

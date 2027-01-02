import AuthenticationServices
import Capacitor
import UIKit
import WebKit

/// Native shell glue for the remote-URL WebView (no JS involved):
///  1. Cancels navigation to Google / Supabase OAuth start pages and runs them in
///     ASWebAuthenticationSession (system browser, shares Safari cookies/passkeys).
///  2. Turns archcampus:// links (sign-in hand-off, widget taps) into WebView loads.
/// Capacitor calls `shouldOverrideLoad` on every registered plugin before its own allow-list.
@objc(ArchShellPlugin)
public class ArchShellPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "ArchShellPlugin"
    public let jsName = "ArchShell"
    public let pluginMethods: [CAPPluginMethod] = []

    static weak var shared: ArchShellPlugin?
    /// A link that arrived before the WebView existed (cold start from a widget or sign-in).
    static var pendingLink: URL?
    private var authSession: ASWebAuthenticationSession?

    override public func load() {
        ArchShellPlugin.shared = self
    }

    override public func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url else { return nil }
        let toplevel = navigationAction.targetFrame == nil || navigationAction.targetFrame?.isMainFrame == true
        guard toplevel, ArchLinks.isOAuthStart(url) else { return nil }
        DispatchQueue.main.async { [weak self] in self?.startSignIn(url) }
        return true // cancel the WebView navigation
    }

    private func startSignIn(_ url: URL) {
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: ArchLinks.scheme) { [weak self] callback, _ in
            // Cancel or error: stay on the login page. Success: archcampus://auth/callback?code=...
            if let callback { ArchShellPlugin.handle(link: callback) }
            self?.authSession = nil
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = false
        authSession = session
        session.start()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    /// Load the web page behind an archcampus:// link in the WebView.
    static func handle(link: URL) {
        guard let target = ArchLinks.webURL(for: link) else { return }
        guard let webView = shared?.bridge?.webView else {
            pendingLink = link
            return
        }
        DispatchQueue.main.async { _ = webView.load(URLRequest(url: target)) }
    }

    static func flushPendingLink() {
        guard let link = pendingLink else { return }
        pendingLink = nil
        handle(link: link)
    }
}

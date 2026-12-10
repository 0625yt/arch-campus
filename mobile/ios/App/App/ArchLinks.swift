import Foundation

/// Pure URL helpers for the archcampus:// deep links and the sign-in hand-off.
/// Mirrors desktop/src/deep-link.cjs so web, desktop and mobile agree on the format.
enum ArchLinks {
    static let scheme = "archcampus"
    static let origin = URL(string: "https://archcampus.kr")!

    /// archcampus://auth/callback?code=...&next=... -> https://archcampus.kr/auth/callback?code=...&next=...
    /// archcampus://open/<path>                      -> https://archcampus.kr/<path> (widget taps)
    /// Anything else returns nil and is ignored.
    static func webURL(for link: URL) -> URL? {
        guard link.scheme == scheme, let host = link.host else { return nil }
        switch host {
        case "auth":
            guard link.path == "/callback",
                  let items = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems,
                  let code = items.first(where: { $0.name == "code" })?.value,
                  code.range(of: "^[A-Za-z0-9._~-]{8,512}$", options: .regularExpression) != nil
            else { return nil }
            let next = safeNext(items.first(where: { $0.name == "next" })?.value)
            var comps = URLComponents(url: origin, resolvingAgainstBaseURL: false)!
            comps.path = "/auth/callback"
            comps.queryItems = [URLQueryItem(name: "code", value: code), URLQueryItem(name: "next", value: next)]
            return comps.url
        case "open":
            // Any same-origin path (validated by safeNext); default to the dashboard.
            let path = link.path.isEmpty || link.path == "/" ? "/dashboard" : link.path
            return origin.appendingPathComponent(safeNext(path))
        default:
            return nil
        }
    }

    /// Same-origin relative paths only, so a crafted link cannot send the WebView elsewhere.
    static func safeNext(_ value: String?) -> String {
        guard let value, value.hasPrefix("/"), !value.hasPrefix("//") else { return "/dashboard" }
        let unsafe = value.unicodeScalars.contains { $0 == "\\" || $0.value < 32 || $0.value == 127 }
        return unsafe ? "/dashboard" : value
    }

    /// Sign-in start pages that must leave the embedded WebView (Google blocks embedded sign-in).
    static func isOAuthStart(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host else { return false }
        if host == "accounts.google.com" { return true }
        return host.hasSuffix(".supabase.co") && url.path == "/auth/v1/authorize"
    }
}

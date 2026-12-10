import Capacitor
import Foundation
import WidgetKit

/// JS bridge "ArchWidget": stores the widget snapshot in the App Group and refreshes widgets.
/// Contract: docs/MOBILE-APP.md. Key and group must match ios-widget/ArchSnapshot.swift.
@objc(ArchWidgetPlugin)
public class ArchWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ArchWidgetPlugin"
    public let jsName = "ArchWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    private static let group = "group.kr.archcampus.app"
    private static let key = "widgetSnapshot"
    private static let maxBytes = 64 * 1024

    @objc func save(_ call: CAPPluginCall) {
        guard let snapshot = call.getString("snapshot"),
              snapshot.utf8.count <= Self.maxBytes,
              let data = snapshot.data(using: .utf8),
              (try? JSONSerialization.jsonObject(with: data)) is [String: Any]
        else {
            call.reject("invalid snapshot")
            return
        }
        guard let defaults = UserDefaults(suiteName: Self.group) else {
            call.reject("app group unavailable")
            return
        }
        defaults.set(snapshot, forKey: Self.key)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        UserDefaults(suiteName: Self.group)?.removeObject(forKey: Self.key)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}

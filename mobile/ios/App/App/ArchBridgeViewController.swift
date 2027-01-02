import Capacitor
import UIKit

/// Capacitor 9 has no auto-discovery for app-local plugins; register them here.
class ArchBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ArchShellPlugin())
        bridge?.registerPluginInstance(ArchWidgetPlugin())
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        ArchShellPlugin.flushPendingLink()
    }
}

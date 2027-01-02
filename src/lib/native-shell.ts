/**
 * The arch-campus native app (mobile/, Capacitor) loads this site in a WebView.
 * Outside the app these helpers return null. Mirrors desktop-bridge.ts; no
 * @capacitor/* dependency is needed because Capacitor injects window.Capacitor.
 */

export interface NativeShell {
  platform: string;
  widget: ArchWidgetPlugin | null;
}

export interface ArchWidgetPlugin {
  save(input: { snapshot: string }): Promise<unknown>;
  clear(): Promise<unknown>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: { ArchWidget?: ArchWidgetPlugin };
}

export function getNativeShell(): NativeShell | null {
  if (typeof window === "undefined") return null;
  const capacitor = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!capacitor?.isNativePlatform?.()) return null;
  return {
    platform: capacitor.getPlatform?.() ?? "unknown",
    widget: getArchWidget(),
  };
}

/** Typed accessor for the "ArchWidget" plugin, or null outside the app / when it is missing. */
export function getArchWidget(): ArchWidgetPlugin | null {
  if (typeof window === "undefined") return null;
  const capacitor = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!capacitor?.isNativePlatform?.()) return null;
  const plugin = capacitor.Plugins?.ArchWidget;
  return plugin && typeof plugin.save === "function" && typeof plugin.clear === "function"
    ? plugin
    : null;
}

/** Remove the widget data (sign-out). Never throws. */
export async function clearNativeWidget(): Promise<void> {
  try {
    await getArchWidget()?.clear();
  } catch {
    // The widget is a convenience; sign-out must not depend on it.
  }
}

package kr.archcampus.app;

import android.net.Uri;
import java.util.regex.Pattern;

/** URL helpers for archcampus:// links. Mirrors desktop/src/deep-link.cjs and ios ArchLinks.swift. */
final class ArchLinks {
    static final String ORIGIN = "https://archcampus.kr";
    private static final Pattern CODE = Pattern.compile("^[A-Za-z0-9._~-]{8,512}$");

    private ArchLinks() {}

    /**
     * archcampus://auth/callback?code=..&next=.. becomes https://archcampus.kr/auth/callback?code=..&next=..
     * archcampus://open/&lt;path&gt; becomes https://archcampus.kr/&lt;path&gt; (widget taps).
     * Returns null for anything else.
     */
    static String webUrlFor(Uri link) {
        if (link == null || !"archcampus".equals(link.getScheme()) || link.getHost() == null) return null;
        String path = link.getEncodedPath() == null ? "" : link.getEncodedPath();
        switch (link.getHost()) {
            case "auth": {
                if (!"/callback".equals(path)) return null;
                String code = link.getQueryParameter("code");
                if (code == null || !CODE.matcher(code).matches()) return null;
                return Uri.parse(ORIGIN)
                    .buildUpon()
                    .path("/auth/callback")
                    .appendQueryParameter("code", code)
                    .appendQueryParameter("next", safeNext(link.getQueryParameter("next")))
                    .build()
                    .toString();
            }
            case "open": {
                String p = path.isEmpty() || "/".equals(path) ? "/dashboard" : path;
                return ORIGIN + safeNext(p);
            }
            default:
                return null;
        }
    }

    /** Same-origin relative paths only, so a crafted link cannot send the WebView elsewhere. */
    static String safeNext(String value) {
        if (value == null || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '\\' || c < 32 || c == 127) return "/dashboard";
        }
        return value;
    }

    /** Sign-in start pages that must leave the embedded WebView (Google blocks embedded sign-in). */
    static boolean isOAuthStart(Uri url) {
        if (url == null || !"https".equals(url.getScheme()) || url.getHost() == null) return false;
        String host = url.getHost();
        if ("accounts.google.com".equals(host)) return true;
        return host.endsWith(".supabase.co") && "/auth/v1/authorize".equals(url.getPath());
    }
}

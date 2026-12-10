package kr.archcampus.app;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.browser.customtabs.CustomTabsIntent;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

/**
 * Cancels WebView navigation to Google / Supabase OAuth start pages and opens them in a
 * Custom Tab instead. The web app's /auth/callback page then hands the code back through
 * archcampus://auth/callback, which MainActivity loads in the WebView (where the PKCE
 * verifier cookie lives). Everything else is handled by Capacitor's default client.
 */
class ArchWebViewClient extends BridgeWebViewClient {
    private final Bridge bridge;

    ArchWebViewClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (request.isForMainFrame() && ArchLinks.isOAuthStart(url)) {
            new CustomTabsIntent.Builder().build().launchUrl(bridge.getActivity(), url);
            return true;
        }
        return super.shouldOverrideUrlLoading(view, request);
    }
}

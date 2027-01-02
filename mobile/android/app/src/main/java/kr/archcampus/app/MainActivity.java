package kr.archcampus.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/**
 * Shell activity. The WebView loads https://archcampus.kr/dashboard (capacitor.config.json).
 * Native-only extras, no JS involved:
 *  - registers the local ArchWidget plugin (Capacitor 9 needs this before super.onCreate)
 *  - swaps in ArchWebViewClient so Google sign-in opens in a Custom Tab
 *  - turns archcampus:// links (sign-in hand-off, widget taps) into WebView loads
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ArchWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // BridgeActivity.load() already ran, so the bridge exists here.
        getBridge().setWebViewClient(new ArchWebViewClient(getBridge()));
    }

    // BridgeActivity.load() calls onNewIntent(getIntent()), so this covers cold starts too.
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri link = intent == null ? null : intent.getData();
        String target = ArchLinks.webUrlFor(link);
        if (target != null && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().loadUrl(target);
            // Consume the link so a restored task does not replay a used sign-in code.
            if (intent != null) intent.setData(null);
            setIntent(new Intent());
        }
    }
}

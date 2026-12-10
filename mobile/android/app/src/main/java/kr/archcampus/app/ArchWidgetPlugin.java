package kr.archcampus.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/** JS bridge "ArchWidget": stores the widget snapshot and refreshes the home-screen widgets. */
@CapacitorPlugin(name = "ArchWidget")
public class ArchWidgetPlugin extends Plugin {
    static final String PREFS = "arch_widget";
    static final String KEY = "snapshot";
    private static final int MAX_BYTES = 64 * 1024;

    @PluginMethod
    public void save(PluginCall call) {
        String snapshot = call.getString("snapshot");
        if (snapshot == null || snapshot.getBytes().length > MAX_BYTES) {
            call.reject("invalid snapshot");
            return;
        }
        try {
            new JSONObject(snapshot); // must be a JSON object
        } catch (Exception e) {
            call.reject("invalid snapshot");
            return;
        }
        Context context = getContext();
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, snapshot).apply();
        ArchWidgetRenderer.updateAll(context);
        call.resolve(new JSObject());
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().remove(KEY).apply();
        ArchWidgetRenderer.updateAll(context);
        call.resolve(new JSObject());
    }
}

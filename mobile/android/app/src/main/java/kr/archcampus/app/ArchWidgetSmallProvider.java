package kr.archcampus.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;

/** 2x2 widget. Also receives the class-boundary alarm and refreshes every widget. */
public class ArchWidgetSmallProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        ArchWidgetRenderer.updateAll(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ArchWidgetRenderer.ACTION_REFRESH.equals(intent.getAction())) {
            ArchWidgetRenderer.updateAll(context);
        }
    }
}

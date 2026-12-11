package kr.archcampus.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** 4x2 widget: class, today's review count, nearest exam D-day or deadline. */
public class ArchWidgetMediumProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        ArchWidgetRenderer.updateAll(context);
    }
}

package kr.archcampus.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** 2x2 "오늘 복습" widget: questions left today and the first question. Taps open the review. */
public class ArchWidgetReviewProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        ArchWidgetRenderer.updateAll(context);
    }
}

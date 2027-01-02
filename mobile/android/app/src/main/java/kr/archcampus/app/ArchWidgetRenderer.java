package kr.archcampus.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Reads the widget snapshot (docs/MOBILE-APP.md contract) and renders the small and medium
 * widgets. "Now / next class" is computed here from the weekly timetable and the device
 * clock in Asia/Seoul, so it stays right without the app opening.
 *
 * Refresh: updatePeriodMillis (30 min), every snapshot save, and one inexact alarm at the
 * next class boundary. Inexact alarms can be late by a few minutes under Doze; the 30 minute
 * period is the safety net. We avoid SCHEDULE_EXACT_ALARM on purpose (Play review).
 */
final class ArchWidgetRenderer {
    static final String ACTION_REFRESH = "kr.archcampus.app.WIDGET_REFRESH";
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final String[] WEEKDAYS = {"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"};
    private static final String[] WEEKDAYS_KO = {"월", "화", "수", "목", "금", "토", "일"};
    private static final String EMPTY = "앱을 열어 시간표를 불러오세요";

    private ArchWidgetRenderer() {}

    // ---- model -------------------------------------------------------------------------

    static final class ClassItem {
        final String weekday;
        final int start;
        final int end;
        final String name;
        final String room;

        ClassItem(JSONObject o) {
            weekday = o.optString("weekday");
            start = o.optInt("start");
            end = o.optInt("end");
            name = o.optString("name");
            room = o.isNull("room") ? null : o.optString("room");
        }
    }

    static final class Snapshot {
        String dateKey = "";
        int reviewDue;
        String reviewTopic; // first question of today's review; text only, never answers
        String reviewText;
        final List<ClassItem> classes = new ArrayList<>();
        final List<String> deadlineTitles = new ArrayList<>();
        final List<Instant> deadlineDue = new ArrayList<>();
        String examTitle;
        String examDate;

        static Snapshot parse(String json) {
            try {
                JSONObject root = new JSONObject(json);
                if (root.optInt("version") != 1) return null;
                Snapshot s = new Snapshot();
                s.dateKey = root.optString("dateKey");
                s.reviewDue = root.optInt("reviewDue");
                JSONObject question = root.optJSONObject("reviewQuestion");
                if (question != null) {
                    s.reviewTopic = question.optString("topic", null);
                    s.reviewText = question.optString("text", null);
                }
                JSONArray classes = root.optJSONArray("classes");
                for (int i = 0; classes != null && i < classes.length(); i++) {
                    s.classes.add(new ClassItem(classes.getJSONObject(i)));
                }
                JSONArray deadlines = root.optJSONArray("deadlines");
                for (int i = 0; deadlines != null && i < deadlines.length(); i++) {
                    JSONObject d = deadlines.getJSONObject(i);
                    s.deadlineTitles.add(d.optString("title"));
                    s.deadlineDue.add(Instant.parse(d.optString("dueAt")));
                }
                JSONObject exam = root.optJSONObject("exam");
                if (exam != null) {
                    s.examTitle = exam.optString("title");
                    s.examDate = exam.optString("date");
                }
                return s;
            } catch (Exception e) {
                return null;
            }
        }
    }

    /** What to show at one moment. */
    static final class State {
        ClassItem item; // null when no class is scheduled within a week
        boolean current;
        String dayLabel; // null = today, otherwise "내일" / "수요일"
        Integer reviewDue; // null when the snapshot is not from today
        String reviewText; // null when nothing is due or the snapshot is old
        String deadlineTitle;
        String dDay;
        String examTitle;
    }

    static Snapshot load(Context context) {
        String json = context.getSharedPreferences(ArchWidgetPlugin.PREFS, Context.MODE_PRIVATE)
            .getString(ArchWidgetPlugin.KEY, null);
        return json == null ? null : Snapshot.parse(json);
    }

    static State compute(Snapshot s, ZonedDateTime now) {
        State st = new State();
        int minute = now.getHour() * 60 + now.getMinute();
        int todayIdx = now.getDayOfWeek().getValue() - 1;

        List<ClassItem> todays = classesOn(s, WEEKDAYS[todayIdx]);
        for (ClassItem c : todays) {
            if (c.start <= minute && minute < c.end) {
                st.item = c;
                st.current = true;
                break;
            }
        }
        if (st.item == null) {
            for (ClassItem c : todays) {
                if (c.start > minute) {
                    st.item = c;
                    break;
                }
            }
        }
        for (int offset = 1; st.item == null && offset <= 7; offset++) {
            int idx = (todayIdx + offset) % 7;
            List<ClassItem> day = classesOn(s, WEEKDAYS[idx]);
            if (!day.isEmpty()) {
                st.item = day.get(0);
                st.dayLabel = offset == 1 ? "내일" : WEEKDAYS_KO[idx] + "요일";
            }
        }

        if (s.dateKey.equals(now.toLocalDate().toString())) {
            st.reviewDue = s.reviewDue;
            if (s.reviewDue > 0 && s.reviewText != null && !s.reviewText.isEmpty()) st.reviewText = s.reviewText;
        }

        Instant nowInstant = now.toInstant();
        for (int i = 0; i < s.deadlineDue.size(); i++) {
            if (s.deadlineDue.get(i).isAfter(nowInstant)) {
                st.deadlineTitle = s.deadlineTitles.get(i);
                break;
            }
        }
        if (s.examDate != null) {
            try {
                long days = ChronoUnit.DAYS.between(now.toLocalDate(), LocalDate.parse(s.examDate));
                if (days >= 0) {
                    st.dDay = days == 0 ? "D-day" : "D-" + days;
                    st.examTitle = s.examTitle;
                }
            } catch (Exception ignored) {
                // unparsable date: skip the D-day line
            }
        }
        return st;
    }

    private static List<ClassItem> classesOn(Snapshot s, String weekday) {
        List<ClassItem> out = new ArrayList<>();
        for (ClassItem c : s.classes) if (c.weekday.equals(weekday)) out.add(c);
        Collections.sort(out, (a, b) -> Integer.compare(a.start, b.start));
        return out;
    }

    /** Epoch millis of the next class start/end today, or midnight. */
    static long nextBoundaryMillis(Snapshot s, ZonedDateTime now) {
        ZonedDateTime midnight = now.toLocalDate().plusDays(1).atStartOfDay(KST);
        long best = midnight.toInstant().toEpochMilli();
        if (s == null) return best;
        ZonedDateTime startOfDay = now.toLocalDate().atStartOfDay(KST);
        for (ClassItem c : classesOn(s, WEEKDAYS[now.getDayOfWeek().getValue() - 1])) {
            for (int m : new int[] {c.start, c.end}) {
                long t = startOfDay.plusMinutes(m).toInstant().toEpochMilli();
                if (t > now.toInstant().toEpochMilli() && t < best) best = t;
            }
        }
        return best;
    }

    // ---- rendering ---------------------------------------------------------------------

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        Snapshot snapshot = load(context);
        ZonedDateTime now = ZonedDateTime.now(KST);
        State state = snapshot == null ? null : compute(snapshot, now);

        ComponentName small = new ComponentName(context, ArchWidgetSmallProvider.class);
        for (int id : manager.getAppWidgetIds(small)) {
            manager.updateAppWidget(id, render(context, R.layout.widget_small, state, false));
        }
        ComponentName medium = new ComponentName(context, ArchWidgetMediumProvider.class);
        for (int id : manager.getAppWidgetIds(medium)) {
            manager.updateAppWidget(id, render(context, R.layout.widget_medium, state, true));
        }
        ComponentName review = new ComponentName(context, ArchWidgetReviewProvider.class);
        for (int id : manager.getAppWidgetIds(review)) {
            manager.updateAppWidget(id, renderReview(context, snapshot == null, state));
        }
        scheduleNext(context, snapshot, now, manager.getAppWidgetIds(small).length
            + manager.getAppWidgetIds(medium).length + manager.getAppWidgetIds(review).length > 0);
    }

    private static RemoteViews render(Context context, int layout, State st, boolean medium) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, "dashboard", 0));

        if (st == null) {
            views.setViewVisibility(R.id.content, View.GONE);
            views.setViewVisibility(R.id.empty, View.VISIBLE);
            views.setTextViewText(R.id.empty, EMPTY);
            return views;
        }
        views.setViewVisibility(R.id.content, View.VISIBLE);
        views.setViewVisibility(R.id.empty, View.GONE);

        if (st.item == null) {
            views.setTextViewText(R.id.label, "수업");
            views.setTextViewText(R.id.name, "예정된 수업이 없어요");
            views.setTextViewText(R.id.time, "");
            views.setTextViewText(R.id.room, "");
        } else {
            views.setTextViewText(R.id.label, st.current ? "지금 수업" : "다음 수업");
            views.setTextColor(R.id.label, context.getColor(st.current ? R.color.arch_accent : R.color.arch_secondary));
            views.setTextViewText(R.id.name, st.item.name);
            String time = st.current
                ? clock(st.item.start) + "–" + clock(st.item.end)
                : (st.dayLabel == null ? "" : st.dayLabel + " ") + clock(st.item.start);
            views.setTextViewText(R.id.time, time);
            boolean hasRoom = st.item.room != null && !st.item.room.isEmpty();
            views.setTextViewText(R.id.room, hasRoom ? st.item.room : "");
            views.setViewVisibility(R.id.room, hasRoom ? View.VISIBLE : View.GONE);
        }

        if (medium) {
            views.setTextViewText(R.id.review_value, st.reviewDue == null ? "앱을 열어 새로고침" : st.reviewDue + "문제");
            if (st.dDay != null) {
                views.setTextViewText(R.id.extra_label, st.examTitle == null ? "시험" : st.examTitle);
                views.setTextViewText(R.id.extra_value, st.dDay);
                views.setViewVisibility(R.id.extra_block, View.VISIBLE);
            } else if (st.deadlineTitle != null) {
                views.setTextViewText(R.id.extra_label, "마감");
                views.setTextViewText(R.id.extra_value, st.deadlineTitle);
                views.setViewVisibility(R.id.extra_block, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.extra_block, View.GONE);
            }
        } else if (st.dDay != null) {
            views.setTextViewText(R.id.dday, st.dDay);
            views.setViewVisibility(R.id.dday, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.dday, View.GONE);
        }
        return views;
    }

    private static RemoteViews renderReview(Context context, boolean signedOut, State st) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_review);
        views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, "dashboard/review/today", 2));
        boolean due = st != null && st.reviewDue != null && st.reviewDue > 0;
        boolean done = st != null && st.reviewDue != null && st.reviewDue == 0;
        views.setImageViewResource(R.id.review_clay, done ? R.drawable.arch_review_clay_done : R.drawable.arch_review_clay_due);
        if (due) {
            views.setViewVisibility(R.id.review_count, View.VISIBLE);
            views.setTextViewText(R.id.review_count, String.valueOf(st.reviewDue));
            views.setTextViewText(R.id.review_text, st.reviewText != null ? st.reviewText : "문제 남았어요");
        } else {
            views.setViewVisibility(R.id.review_count, View.GONE);
            String message = signedOut ? "앱에서 로그인해 주세요" : done ? "오늘 복습을 다 했어요" : "앱을 열어 새로고침";
            views.setTextViewText(R.id.review_text, message);
        }
        return views;
    }

    private static String clock(int minute) {
        return String.format(java.util.Locale.KOREA, "%d:%02d", minute / 60, minute % 60);
    }

    /** Tapping a widget opens the app on `path` (handled by MainActivity.onNewIntent). */
    private static PendingIntent openAppIntent(Context context, String path, int requestCode) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("archcampus://open/" + path));
        intent.setClass(context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void scheduleNext(Context context, Snapshot snapshot, ZonedDateTime now, boolean anyWidget) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        Intent intent = new Intent(context, ArchWidgetSmallProvider.class).setAction(ACTION_REFRESH);
        PendingIntent pending = PendingIntent.getBroadcast(context, 1, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (!anyWidget) {
            alarms.cancel(pending);
            return;
        }
        // Inexact on purpose: no exact-alarm permission needed.
        alarms.set(AlarmManager.RTC, nextBoundaryMillis(snapshot, now) + 1000, pending);
    }
}

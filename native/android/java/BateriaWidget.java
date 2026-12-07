package io.github.animalnocturno.bateriainfo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.widget.RemoteViews;

/** Widget de la pantalla de inicio: muestra el % y lo que entra o sale de la batería. */
public class BateriaWidget extends AppWidgetProvider {
    private static final String PREFS = "bateria_widget";

    static void save(Context ctx, String soc, String text, String level) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("soc", soc).putString("text", text).putString("level", level).apply();
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, BateriaWidget.class));
        for (int id : ids) draw(ctx, mgr, id);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) draw(ctx, mgr, id);
    }

    private static void draw(Context ctx, AppWidgetManager mgr, int id) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String level = p.getString("level", "");
        int color = "full".equals(level) ? Color.parseColor("#4CC38A")
                  : "low".equals(level) ? Color.parseColor("#FF6B55")
                  : Color.parseColor("#FFC933");
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.bateria_widget);
        v.setTextViewText(R.id.widget_soc, p.getString("soc", "--"));
        v.setTextColor(R.id.widget_soc, color);
        v.setTextViewText(R.id.widget_text, p.getString("text", "Abre la app para conectar"));
        Intent open = new Intent(ctx, MainActivity.class);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(
            ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        mgr.updateAppWidget(id, v);
    }
}

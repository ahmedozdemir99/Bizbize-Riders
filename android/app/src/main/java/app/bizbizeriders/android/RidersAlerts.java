package app.bizbizeriders.android;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import java.util.Map;

final class RidersAlerts {
    static final String PREFS="riders-notifications", CALLS="riders_calls_v1", MESSAGES="riders_messages_v1";
    static final int CALL=41, MESSAGE=42, TEST=43;
    static boolean callId(String id) { return id != null && id.matches("call_[a-zA-Z0-9_-]{8,90}"); }
    static boolean chatId(String id) { return id != null && id.matches("[a-zA-Z0-9_-]{1,150}"); }
    static boolean active(long expires,long now) { return expires>now && expires-now<=60000; }
    static long expiration(String value) { try { return Long.parseLong(value); } catch(Exception ignored) { return 0; } }
    static void channels(Context context) {
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        NotificationChannel calls=new NotificationChannel(CALLS,"Gelen aramalar",NotificationManager.IMPORTANCE_HIGH);
        calls.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        calls.enableVibration(true);
        calls.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        manager.createNotificationChannel(calls);
        // First install: visible heads-up/message alert. Keep the same ID so
        // Android retains existing muted/channel and lock-screen preferences.
        NotificationChannel messages=new NotificationChannel(MESSAGES,"Mesajlar",NotificationManager.IMPORTANCE_HIGH);
        messages.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        messages.enableVibration(true);
        manager.createNotificationChannel(messages);
    }
    static boolean enabled(Context context) {
        return context.getSharedPreferences(PREFS,0).getBoolean("enabled",false)
            && NotificationManagerCompat.from(context).areNotificationsEnabled();
    }
    static synchronized boolean closed(Context context,String id) {
        return context.getSharedPreferences(PREFS,0).getLong("closed:"+id,0)>System.currentTimeMillis();
    }
    static synchronized void close(Context context,String id) {
        long now=System.currentTimeMillis();
        SharedPreferences prefs=context.getSharedPreferences(PREFS,0);
        SharedPreferences.Editor edit=prefs.edit();
        for (Map.Entry<String,?> entry:prefs.getAll().entrySet())
            if(entry.getKey().startsWith("closed:")&&entry.getValue() instanceof Long
                && (Long)entry.getValue()<=now) edit.remove(entry.getKey());
        edit.putLong("closed:"+id,now+120000).apply();
        context.getSystemService(NotificationManager.class).cancel(id,CALL);
    }
    private static PendingIntent action(Context context,String mode,String id,long expiry) {
        Intent intent=new Intent(context,CallNoticeActivity.class).setAction(mode)
            .setData(new Uri.Builder().scheme("riders-notification").authority(mode).appendPath(id).build())
            .putExtra("id",id).putExtra("expiry",expiry)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context,0,intent,PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized void show(Context context, Map<String,String> data) {
        String type=data.get("type"),id=data.get("callId");
        if ("call-ended".equals(type) && callId(id)) { close(context,id); return; }
        if (!enabled(context)) return;
        channels(context);
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        try {
            if ("call".equals(type)) {
                long expires=expiration(data.get("expiresAt")),now=System.currentTimeMillis();
                if (!callId(id)||!active(expires,now)||closed(context,id))return;
                String title="Gelen BizBize araması";
                NotificationCompat.Builder notification=new NotificationCompat.Builder(context,CALLS)
                    .setSmallIcon(R.drawable.ic_riders_status).setContentTitle(title)
                    .setStyle(NotificationCompat.CallStyle.forIncomingCall(new Person.Builder().setName(title).build(),
                        action(context,"reject",id,expires),action(context,"accept",id,expires)))
                    .setContentIntent(action(context,"open",id,expires))
                    .setCategory(NotificationCompat.CATEGORY_CALL).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                    .setTimeoutAfter(expires-now).setOnlyAlertOnce(true);
                if ((Build.VERSION.SDK_INT<34||manager.canUseFullScreenIntent())
                    && manager.getNotificationChannel(CALLS).getImportance()>=NotificationManager.IMPORTANCE_HIGH)
                    notification.setFullScreenIntent(action(context,"ring",id,expires),true);
                Notification alert=notification.build();
                alert.flags |= Notification.FLAG_INSISTENT;
                manager.notify(id,CALL,alert);
            } else if ("test".equals(type)) {
                manager.notify(TEST,new NotificationCompat.Builder(context,MESSAGES)
                    .setSmallIcon(R.drawable.ic_riders_status).setContentTitle("BizBize Riders")
                    .setContentText("Test bildirimi bu telefona ulaştı.").setAutoCancel(true).build());
            } else if ("message".equals(type)&&chatId(data.get("chatId"))) {
                String chat=data.get("chatId");
                // The lock screen can show a generic alert, never sender name
                // or message content. The phone's notification settings win.
                String preview="Yeni mesajınız var.";
                Notification publicAlert=new NotificationCompat.Builder(context,MESSAGES)
                    .setSmallIcon(R.drawable.ic_riders_status).setContentTitle("BizBize Riders")
                    .setContentText(preview).build();
                manager.notify(chat,MESSAGE,new NotificationCompat.Builder(context,MESSAGES)
                    .setSmallIcon(R.drawable.ic_riders_status).setContentTitle("BizBize Riders")
                    .setContentText(preview).setStyle(new NotificationCompat.BigTextStyle().bigText(preview))
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(publicAlert)
                    .setContentIntent(action(context,"message",chat,0)).setAutoCancel(true).build());
            }
        } catch (SecurityException ignored) { /* Android permission changed concurrently. */ }
    }
}

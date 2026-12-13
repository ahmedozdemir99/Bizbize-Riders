package app.bizbizeriders.android;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import org.json.JSONObject;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import java.util.Map;

final class RidersAlerts {
    static final String PREFS="riders-notifications", CALLS="riders_calls_v1", MESSAGES="riders_messages_v1";
    static final int CALL=41, MESSAGE=42, TEST=43, MISSED=44;
    static final String UNKNOWN_CALLER="Bilinmeyen sürücü";
    static boolean riderId(String id) { return id!=null && id.matches("[a-f0-9A-F-]{36}"); }
    static String callerName(Context context,String caller) {
        if(!riderId(caller))return UNKNOWN_CALLER;
        String value=context.getSharedPreferences(PREFS,0).getString("callerNames","{}");
        try {
            String name=new JSONObject(value).optString(caller,"").trim();
            return name.isEmpty()?UNKNOWN_CALLER:name;
        } catch(Exception ignored){return UNKNOWN_CALLER;}
    }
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
            if(entry.getValue() instanceof Long && ((entry.getKey().startsWith("closed:")&&(Long)entry.getValue()<=now)
                ||(entry.getKey().startsWith("ring:")&&(Long)entry.getValue()<=now-86400000))) edit.remove(entry.getKey());
        edit.remove("ring:"+id).putLong("closed:"+id,now+120000).apply();
        context.getSystemService(NotificationManager.class).cancel(id,CALL);
        PendingIntent alarm=missedAlarm(context,id,0,null,PendingIntent.FLAG_NO_CREATE);
        if(alarm!=null){context.getSystemService(AlarmManager.class).cancel(alarm);alarm.cancel();}
    }
    static synchronized void clearRings(Context context) {
        SharedPreferences prefs=context.getSharedPreferences(PREFS,0);
        for(String key:prefs.getAll().keySet())if(key.startsWith("ring:"))close(context,key.substring(5));
        context.getSystemService(NotificationManager.class).cancelAll();
    }
    private static PendingIntent missedAlarm(Context context,String id,long expiry,String caller,int flags) {
        Intent intent=new Intent(context,MissedCallReceiver.class)
            .setData(new Uri.Builder().scheme("riders-notification").authority("missed").appendPath(id).build())
            .putExtra("id",id).putExtra("expiry",expiry).putExtra("caller",caller);
        return PendingIntent.getBroadcast(context,0,intent,flags|PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized void missed(Context context,String id,long expiry,String caller) {
        long now=System.currentTimeMillis();
        if(!callId(id)||expiry<=0||expiry>now||now-expiry>86400000||!enabled(context)||closed(context,id)
            ||context.getSharedPreferences(PREFS,0).getLong("ring:"+id,0)!=expiry)return;
        close(context,id);
        String name=callerName(context,caller);
        Notification publicAlert=new NotificationCompat.Builder(context,MESSAGES)
            .setSmallIcon(R.drawable.ic_riders_status).setContentTitle("Cevapsız arama").build();
        try {context.getSystemService(NotificationManager.class).notify(id,MISSED,new NotificationCompat.Builder(context,MESSAGES)
            .setSmallIcon(R.drawable.ic_riders_status).setContentTitle("Cevapsız arama")
            .setContentText(name.equals(UNKNOWN_CALLER)?"BizBize Riders":name)
            .setCategory(NotificationCompat.CATEGORY_MISSED_CALL).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicAlert).setContentIntent(action(context,"history",id,0,null,false)).setAutoCancel(true).build());
        } catch(SecurityException ignored){}
    }
    private static PendingIntent action(Context context,String mode,String id,long expiry,String caller,boolean video) {
        Intent intent=new Intent(context,CallNoticeActivity.class).setAction(mode)
            .setData(new Uri.Builder().scheme("riders-notification").authority(mode).appendPath(id).build())
            .putExtra("id",id).putExtra("expiry",expiry).putExtra("caller",caller).putExtra("video",video)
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
                String caller=data.get("callerId");
                boolean video="Gelen görüntülü arama".equals(data.get("title"));
                String name=callerName(context,caller);
                String title=name.equals(UNKNOWN_CALLER)?"Gelen BizBize araması":name;
                Notification publicAlert=new NotificationCompat.Builder(context,CALLS)
                    .setSmallIcon(R.drawable.ic_riders_status).setContentTitle("Gelen BizBize araması").build();
                NotificationCompat.Builder notification=new NotificationCompat.Builder(context,CALLS)
                    .setSmallIcon(R.drawable.ic_riders_status).setContentTitle(title)
                    .setStyle(NotificationCompat.CallStyle.forIncomingCall(new Person.Builder().setName(title).build(),
                        action(context,"reject",id,expires,caller,video),action(context,"accept",id,expires,caller,video)))
                    .setContentIntent(action(context,"open",id,expires,caller,video))
                    .setCategory(NotificationCompat.CATEGORY_CALL).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(publicAlert)
                    .setTimeoutAfter(expires-now).setOnlyAlertOnce(true);
                if ((Build.VERSION.SDK_INT<34||manager.canUseFullScreenIntent())
                    && manager.getNotificationChannel(CALLS).getImportance()>=NotificationManager.IMPORTANCE_HIGH)
                    notification.setFullScreenIntent(action(context,"ring",id,expires,caller,video),true);
                Notification alert=notification.build();
                alert.flags |= Notification.FLAG_INSISTENT;
                context.getSharedPreferences(PREFS,0).edit().putLong("ring:"+id,expires).apply();
                manager.notify(id,CALL,alert);
                context.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC,expires,
                    missedAlarm(context,id,expires,caller,PendingIntent.FLAG_UPDATE_CURRENT));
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
                    .setContentIntent(action(context,"message",chat,0,null,false)).setAutoCancel(true).build());
            }
        } catch (SecurityException ignored) { /* Android permission changed concurrently. */ }
    }
}

package app.bizbizeriders.android;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name="RidersAndroid", permissions=@Permission(alias="notifications", strings={Manifest.permission.POST_NOTIFICATIONS}))
public class RidersAndroidPlugin extends Plugin {
    private static JSObject pending;
    static synchronized void putIntent(JSObject intent) { pending = intent; }
    private static synchronized JSObject takeIntent() {
        JSObject result = pending; pending = null;
        return result == null ? new JSObject() : result;
    }
    private boolean configured() { return !FirebaseApp.getApps(getContext()).isEmpty(); }
    private boolean allowed() {
        boolean granted = Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED;
        return granted && NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }
    private JSObject permission() { return new JSObject().put("permission", allowed() ? "granted" : "denied"); }

    @PluginMethod public void settings(PluginCall call) {
        RidersAlerts.channels(getContext());
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        boolean canFullScreen = (Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent())
            && manager.getNotificationChannel(RidersAlerts.CALLS).getImportance() >= NotificationManager.IMPORTANCE_HIGH;
        call.resolve(permission().put("configured", configured()).put("fullScreen", canFullScreen));
    }
    @PluginMethod public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "permissionResult");
        } else call.resolve(permission());
    }
    @PermissionCallback private void permissionResult(PluginCall call) { call.resolve(permission()); }
    @PluginMethod public void requestCallScreen(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                NotificationManager manager = getContext().getSystemService(NotificationManager.class);
                Intent intent;
                if (Build.VERSION.SDK_INT >= 34 && !manager.canUseFullScreenIntent()) {
                    intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                        Uri.parse("package:" + getContext().getPackageName()));
                } else {
                    intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
                        .putExtra(Settings.EXTRA_CHANNEL_ID, RidersAlerts.CALLS);
                }
                getActivity().startActivity(intent);
                call.resolve();
            } catch (Exception e) { call.reject("Android arama ayarları açılamadı."); }
        });
    }
    @PluginMethod public void token(PluginCall call) {
        if (!configured()) { call.reject("Android bildirim yapılandırması eksik."); return; }
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (!task.isSuccessful()) call.reject("Bu telefon için bildirim kaydı alınamadı.");
            else call.resolve(new JSObject().put("token", task.getResult()));
        });
    }
    @PluginMethod public void delivery(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (!getContext().getSharedPreferences(RidersAlerts.PREFS, 0).edit().putBoolean("enabled", enabled).commit()) {
            call.reject("Bildirim tercihi kaydedilemedi."); return;
        }
        if (!enabled) getContext().getSystemService(NotificationManager.class).cancelAll();
        call.resolve();
    }
    @PluginMethod public void dismiss(PluginCall call) {
        String id = call.getString("callId");
        if (RidersAlerts.callId(id)) RidersAlerts.close(getContext(), id);
        call.resolve();
    }
    @PluginMethod public void pending(PluginCall call) { call.resolve(takeIntent()); }
    @Override protected void handleOnResume() { notifyListeners("resumed", new JSObject()); }
    @Override protected void handleOnNewIntent(Intent intent) { notifyListeners("intent", new JSObject()); }
}

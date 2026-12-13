package app.bizbizeriders.android;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import androidx.activity.result.ActivityResult;
import java.util.ArrayList;
import java.util.Locale;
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

    @PluginMethod public void openRoadMap(PluginCall call) {
        Activity activity=getActivity();
        Double latitude=call.getDouble("latitude"), longitude=call.getDouble("longitude");
        if (!(activity instanceof MainActivity) || latitude==null || longitude==null
            || !Double.isFinite(latitude) || !Double.isFinite(longitude)
            || Math.abs(latitude)>90 || Math.abs(longitude)>180) {
            call.reject("Geçersiz harita konumu.");return;
        }
        String point=latitude+","+longitude;
        activity.runOnUiThread(() -> {
            try {
                Intent map=new Intent(Intent.ACTION_VIEW,Uri.parse("geo:"+point+"?z=17"))
                    .setPackage("com.google.android.apps.maps");
                activity.startActivity(map);
                call.resolve();
            } catch (ActivityNotFoundException | SecurityException unavailable) {
                Uri roadMap=new Uri.Builder().scheme("https").authority("www.google.com").path("/maps/@")
                    .appendQueryParameter("api","1").appendQueryParameter("map_action","map")
                    .appendQueryParameter("center",point).appendQueryParameter("zoom","17")
                    .appendQueryParameter("basemap","roadmap").build();
                try {
                    activity.startActivity(new Intent(Intent.ACTION_VIEW,roadMap));
                    call.resolve();
                } catch (ActivityNotFoundException | SecurityException failed) {
                    call.reject("Google Haritalar açılamadı.");
                }
            }
        });
    }

    @PluginMethod public void settings(PluginCall call) {
        RidersAlerts.channels(getContext());
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        boolean canFullScreen = (Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent())
            && manager.getNotificationChannel(RidersAlerts.CALLS).getImportance() >= NotificationManager.IMPORTANCE_HIGH;
        call.resolve(permission().put("configured", configured()).put("fullScreen", canFullScreen).put("enabled", RidersAlerts.enabled(getContext())));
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
        if (!enabled) RidersAlerts.clearRings(getContext());
        call.resolve();
    }
    @PluginMethod public void callerNames(PluginCall call) {
        JSArray list=call.getArray("riders",new JSArray());
        JSObject names=new JSObject();
        for(int i=0;i<Math.min(list.length(),500);i++){
            org.json.JSONObject rider=list.optJSONObject(i);
            if(rider==null)continue;
            String id=rider.optString("id",""), name=rider.optString("name","").trim();
            if(RidersAlerts.riderId(id)&&!name.isEmpty()&&name.length()<=120)names.put(id,name);
        }
        getContext().getSharedPreferences(RidersAlerts.PREFS,0).edit().putString("callerNames",names.toString()).apply();
        call.resolve();
    }
    @PluginMethod public void dismiss(PluginCall call) {
        String id = call.getString("callId");
        if (RidersAlerts.callId(id)) RidersAlerts.close(getContext(), id);
        call.resolve();
    }
    private RidersCallAudio callAudio;
    @PluginMethod public void startCallAudio(PluginCall call){
        final String key=call.getString("key");
        if(key==null||key.length()>80){call.reject("Geçersiz ses oturumu.");return;}
        getActivity().runOnUiThread(()->{
            if(callAudio==null)callAudio=new RidersCallAudio(getActivity());
            callAudio.start(key,Boolean.TRUE.equals(call.getBoolean("video",false)));
            call.resolve();
        });
    }
    @PluginMethod public void stopCallAudio(PluginCall call){
        getActivity().runOnUiThread(()->{if(callAudio!=null)callAudio.stop(call.getString("key"));call.resolve();});
    }
    private TextToSpeech speech;
    private int speechGeneration;
    @PluginMethod public void listenVinvin(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            Intent request = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "tr-TR")
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 4)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                .putExtra(RecognizerIntent.EXTRA_PROMPT, "Vınvın diye seslen veya Türkçe sorunu söyle");
            if (Build.VERSION.SDK_INT >= 33) {
                ArrayList<String> wakeWords = new ArrayList<>();
                wakeWords.add("Vın"); wakeWords.add("Vınvın");
                request.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, wakeWords);
            }
            try { startActivityForResult(call, request, "vinvinVoiceResult"); }
            catch (Exception e) { call.reject("Android ses tanıma kullanılamıyor."); }
        });
    }
    @ActivityCallback private void vinvinVoiceResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        ArrayList<String> lines = result.getResultCode() == Activity.RESULT_OK && data != null
            ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        JSArray alternatives = new JSArray();
        String first = "";
        if (lines != null) for (int i=0;i<Math.min(4,lines.size());i++) {
            String text=lines.get(i);
            if(text==null||text.trim().isEmpty())continue;
            text=text.trim();
            if(text.length()>500)text=text.substring(0,500);
            if(first.isEmpty())first=text;
            else alternatives.put(text);
        }
        call.resolve(new JSObject().put("transcript", first).put("alternatives", alternatives));
    }
    @PluginMethod public void speakVinvin(PluginCall call) {
        final String text = call.getString("text", "");
        if (text.trim().isEmpty() || text.length() > 3300) { call.reject("Sesli okunacak metin geçersiz."); return; }
        getActivity().runOnUiThread(() -> {
            final int ticket = ++speechGeneration;
            if (speech != null) { speech.shutdown(); speech = null; }
            speech = new TextToSpeech(getContext().getApplicationContext(), status ->
                getActivity().runOnUiThread(() -> {
                    if (ticket != speechGeneration || speech == null) { call.resolve(); return; }
                    if (status != TextToSpeech.SUCCESS || speech.setLanguage(Locale.forLanguageTag("tr-TR")) < 0) {
                        call.reject("Bu telefonda Türkçe sesli okuma kullanılamıyor.");
                        return;
                    }
                    speech.setSpeechRate(.95f);
                    if (speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "vinvin-" + ticket) == TextToSpeech.ERROR)
                        call.reject("Sesli okuma başlatılamadı.");
                    else call.resolve();
                })
            );
        });
    }
    @PluginMethod public void stopVinvinSpeech(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            speechGeneration++;
            if (speech != null) { speech.stop(); speech.shutdown(); speech = null; }
            call.resolve();
        });
    }
    @Override protected void handleOnDestroy() {
        if(callAudio!=null)callAudio.destroy();
        speechGeneration++;
        if (speech != null) { speech.shutdown(); speech = null; }
    }
    @PluginMethod public void lockedAction(PluginCall call) {
        getActivity().runOnUiThread(()->call.resolve(getActivity() instanceof LockedCallActivity locked
            ?locked.claimLockedAction():new JSObject()));
    }
    @PluginMethod public void lockedConnected(PluginCall call) {
        getActivity().runOnUiThread(()->{
            if(getActivity() instanceof LockedCallActivity locked)locked.lockedCallConnected(call.getString("callId"));
            call.resolve();
        });
    }
    @PluginMethod public void lockedClose(PluginCall call) {
        getActivity().runOnUiThread(()->{
            if(getActivity() instanceof LockedCallActivity locked)locked.finishLockedCall();
            call.resolve();
        });
    }
    @PluginMethod public void shareContact(PluginCall call) {
        String code=call.getString("code");
        if(!(getActivity() instanceof MainActivity) || code==null || !code.matches("[a-f0-9]{32}")){
            call.reject("Geçersiz kişi bağlantısı.");return;
        }
        getActivity().runOnUiThread(()->{
            try {
                Intent send=new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT,"https://bizbize-riders-pilot.vercel.app/kisi#kisi="+code);
                getActivity().startActivity(Intent.createChooser(send,"Riders bağlantısını paylaş"));
                call.resolve();
            }catch(ActivityNotFoundException | SecurityException e){call.reject("Paylaşım açılamadı.");}
        });
    }
    @PluginMethod public void contactLink(PluginCall call) {
        JSObject result=new JSObject();
        if(getActivity() instanceof MainActivity main){
            String code=main.takeContactCode();
            if(code!=null)result.put("code",code);
        }
        call.resolve(result);
    }
    @PluginMethod public void pending(PluginCall call) {
        call.resolve(getActivity() instanceof LockedCallActivity?new JSObject():takeIntent());
    }
    @Override protected void handleOnResume() { notifyListeners("resumed", new JSObject()); }
    @Override protected void handleOnNewIntent(Intent intent) { notifyListeners("intent", new JSObject()); }
}

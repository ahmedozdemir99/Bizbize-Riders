package app.bizbizeriders.android;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import java.util.List;

/**
 * Owns the Android voice route only for the current WebRTC call. Run all
 * methods on the UI thread. The WebView still owns recording/playback and AEC.
 */
final class RidersCallAudio {
    private static final long MAX_PROXIMITY_MS = 30 * 60_000L;
    private final AudioManager audio;
    private final PowerManager power;
    private PowerManager.WakeLock proximityLock;
    private boolean proximityEligible;
    private Runnable unwatchRoute;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String key;
    private boolean voice, ownMode, restoreSpeaker, wasSpeaker, watching;
    private int forcedDevice = -1;
    private final AudioDeviceCallback devices = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] ignored) { route(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] ignored) { route(); }
    };

    RidersCallAudio(Context context) {
        audio = context.getSystemService(AudioManager.class);
        power = context.getSystemService(PowerManager.class);
    }

    void start(String callKey, boolean video) {
        if (callKey == null || callKey.isEmpty() || callKey.equals(key)) return;
        destroy();
        if (audio == null) return;
        try {
            if (audio.getMode() != AudioManager.MODE_NORMAL) return;
            audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
            key = callKey;
            ownMode = true;
            voice = !video;
            if (voice) {
                if (Build.VERSION.SDK_INT < 31) wasSpeaker = audio.isSpeakerphoneOn();
                audio.registerAudioDeviceCallback(devices, handler);
                watching = true;
                if (Build.VERSION.SDK_INT >= 31) {
                    unwatchRoute = RouteWatcher31.watch(audio, handler, this::refreshProximity);
                }
                route();
            }
        } catch (RuntimeException ignored) { destroy(); } // OEM routes can be unavailable.
    }

    private void route() {
        if (!voice || key == null || !ownMode) return;
        try {
            if (audio.getMode() != AudioManager.MODE_IN_COMMUNICATION) return;
            if (Build.VERSION.SDK_INT >= 31) {
                List<AudioDeviceInfo> outputs = audio.getAvailableCommunicationDevices();
                AudioDeviceInfo earpiece = null;
                for (AudioDeviceInfo device : outputs) {
                    if (isHeadset(device.getType())) { releaseDevice(); return; }
                    if (device.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) earpiece = device;
                }
                if (earpiece != null && forcedDevice != earpiece.getId() && audio.setCommunicationDevice(earpiece)) {
                    forcedDevice = earpiece.getId();
                }
            } else {
                boolean earpiece = false, external = audio.isBluetoothScoOn();
                for (AudioDeviceInfo output : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                    if (isHeadset(output.getType())) external = true;
                    if (output.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) earpiece = true;
                }
                if (earpiece && !external && audio.isSpeakerphoneOn()) {
                    audio.setSpeakerphoneOn(false);
                    restoreSpeaker = true;
                }
            }
        } catch (RuntimeException ignored) { /* Keep the system-chosen route. */ }
        finally { refreshProximity(); }
    }

    static boolean shouldUseProximity(boolean voice, boolean communicating, boolean earpiece, boolean external) {
        return voice && communicating && earpiece && !external;
    }

    private void refreshProximity() {
        boolean eligible = false;
        if (audio != null && key != null && ownMode && voice) {
            try {
                boolean communicating = audio.getMode() == AudioManager.MODE_IN_COMMUNICATION;
                boolean earpiece = false, external = false;
                if (Build.VERSION.SDK_INT >= 31) {
                    AudioDeviceInfo selected = audio.getCommunicationDevice();
                    earpiece = selected != null && selected.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
                    for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
                        if (isHeadset(device.getType())) external = true;
                    }
                } else {
                    external = audio.isBluetoothScoOn();
                    for (AudioDeviceInfo output : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                        if (isHeadset(output.getType())) external = true;
                        if (output.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) earpiece = true;
                    }
                    earpiece &= !audio.isSpeakerphoneOn();
                }
                eligible = shouldUseProximity(voice, communicating, earpiece, external);
            } catch (RuntimeException ignored) { /* If the route is unknown, leave the display alone. */ }
        }
        if (eligible == proximityEligible) return;
        proximityEligible = eligible;
        if (!eligible) { releaseProximity(); return; }
        try {
            if (power == null || !power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) return;
            // The OS owns the sensor, display and normal wake/blank behavior;
            // do not dim the UI ourselves or ask for a separate runtime permission.
            proximityLock = power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "BizBizeRiders:CallProximity");
            proximityLock.setReferenceCounted(false);
            proximityLock.acquire(MAX_PROXIMITY_MS);
        } catch (RuntimeException ignored) { releaseProximity(); }
    }

    private void releaseProximity() {
        PowerManager.WakeLock lock = proximityLock;
        proximityLock = null;
        if (lock != null) {
            // Release immediately even if the sensor is covered. Do not keep
            // the screen blank waiting for a far event after the call ends.
            try { if (lock.isHeld()) lock.release(); } catch (RuntimeException ignored) { }
        }
    }

    // Isolate API 31-only listener types from the Android 8–11 fallback.
    private static final class RouteWatcher31 {
        static Runnable watch(AudioManager audio, Handler handler, Runnable refresh) {
            java.util.concurrent.Executor mainThread = task -> handler.post(task);
            AudioManager.OnCommunicationDeviceChangedListener route = ignored -> refresh.run();
            AudioManager.OnModeChangedListener mode = ignored -> refresh.run();
            boolean routeRegistered = false, modeRegistered = false;
            try { audio.addOnCommunicationDeviceChangedListener(mainThread, route); routeRegistered = true; }
            catch (RuntimeException ignored) { }
            try { audio.addOnModeChangedListener(mainThread, mode); modeRegistered = true; }
            catch (RuntimeException ignored) { }
            final boolean removeRoute = routeRegistered, removeMode = modeRegistered;
            return () -> {
                if (removeRoute) {
                    try { audio.removeOnCommunicationDeviceChangedListener(route); } catch (RuntimeException ignored) { }
                }
                if (removeMode) {
                    try { audio.removeOnModeChangedListener(mode); } catch (RuntimeException ignored) { }
                }
            };
        }
    }

    static boolean isHeadset(int type) {
        return type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
            || type == AudioDeviceInfo.TYPE_USB_HEADSET || type == AudioDeviceInfo.TYPE_USB_DEVICE
            || type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
            || type == AudioDeviceInfo.TYPE_HEARING_AID || type == AudioDeviceInfo.TYPE_BLE_HEADSET
            || type == AudioDeviceInfo.TYPE_BLE_SPEAKER;
    }

    private void releaseDevice() {
        if (Build.VERSION.SDK_INT >= 31 && forcedDevice != -1) {
            // Clear only Riders' API 31+ explicit selection. Let Android choose a headset.
            try { audio.clearCommunicationDevice(); } catch (RuntimeException ignored) { }
            forcedDevice = -1;
        }
    }

    void stop(String callKey) {
        if (callKey != null && callKey.equals(key)) destroy();
    }

    void destroy() {
        if (audio == null) return;
        key = null;
        voice = false;
        proximityEligible = false;
        releaseProximity();
        if (unwatchRoute != null) { unwatchRoute.run(); unwatchRoute = null; }
        if (watching) {
            try { audio.unregisterAudioDeviceCallback(devices); } catch (RuntimeException ignored) { }
            watching = false;
        }
        releaseDevice();
        if (restoreSpeaker) {
            try {
                if (audio.getMode() == AudioManager.MODE_IN_COMMUNICATION && !audio.isSpeakerphoneOn()) {
                    audio.setSpeakerphoneOn(wasSpeaker);
                }
            } catch (RuntimeException ignored) { }
            restoreSpeaker = false;
        }
        if (ownMode) {
            try { if (audio.getMode() == AudioManager.MODE_IN_COMMUNICATION) audio.setMode(AudioManager.MODE_NORMAL); }
            catch (RuntimeException ignored) { }
            ownMode = false;
        }
    }
}

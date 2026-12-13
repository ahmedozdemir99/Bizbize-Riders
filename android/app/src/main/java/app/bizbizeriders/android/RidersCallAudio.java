package app.bizbizeriders.android;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.util.List;

/**
 * Owns the Android voice route only for the current WebRTC call. Run all
 * methods on the UI thread. The WebView still owns recording/playback and AEC.
 */
final class RidersCallAudio {
    private final AudioManager audio;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String key;
    private boolean voice, ownMode, restoreSpeaker, wasSpeaker, watching;
    private int forcedDevice = -1;
    private final AudioDeviceCallback devices = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] ignored) { route(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] ignored) { route(); }
    };

    RidersCallAudio(Context context) { audio = context.getSystemService(AudioManager.class); }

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

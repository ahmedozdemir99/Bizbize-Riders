package app.bizbizeriders.android;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class MissedCallReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        RidersAlerts.missed(context,intent.getStringExtra("id"),intent.getLongExtra("expiry",0),intent.getStringExtra("caller"));
    }
}

package app.bizbizeriders.android;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public class RidersMessagingService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage message) {
        RidersAlerts.show(this,message.getData());
    }
    // The web layer upserts the current token on every authenticated foreground resume.
    // Never associate a refreshed token with an old account from this service.
}

package app.bizbizeriders.android;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override protected void onCreate(Bundle state) {
        registerPlugin(RidersAndroidPlugin.class);
        super.onCreate(state);
    }
}

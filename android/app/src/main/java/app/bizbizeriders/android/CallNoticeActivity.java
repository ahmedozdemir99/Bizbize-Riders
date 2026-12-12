package app.bizbizeriders.android;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Color;
import android.view.Gravity;
import android.widget.*;
import com.getcapacitor.JSObject;

public class CallNoticeActivity extends Activity {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private String id;
    private long expires;
    private boolean valid() {
        return RidersAlerts.enabled(this) && RidersAlerts.callId(id) && !RidersAlerts.closed(this,id)
            && RidersAlerts.active(expires,System.currentTimeMillis());
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        handle(getIntent());
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handle(intent);
    }
    private void handle(Intent intent) {
        handler.removeCallbacksAndMessages(null);
        id=intent.getStringExtra("id");expires=intent.getLongExtra("expiry",0);
        String action=intent.getAction();
        if ("message".equals(action)&&RidersAlerts.chatId(id)&&RidersAlerts.enabled(this)) {
            forward(new JSObject().put("chatId",id)); return;
        }
        if(!valid()){finish();return;}
        if ("open".equals(action)||"accept".equals(action)||"reject".equals(action)) {
            callAction(action);return;
        }
        if (!"ring".equals(action)) {finish();return;}
        setShowWhenLocked(true);setTurnScreenOn(true);
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);layout.setPadding(dp(28),dp(28),dp(28),dp(28));
        layout.setBackgroundColor(Color.rgb(19,19,22));
        TextView label=new TextView(this);label.setText("Gelen BizBize araması");
        label.setTextSize(28);label.setTextColor(Color.WHITE);label.setGravity(Gravity.CENTER);
        layout.addView(label);
        Button accept=new Button(this);accept.setText("Cevapla");
        accept.setOnClickListener(view->callAction("accept"));
        Button reject=new Button(this);reject.setText("Reddet");
        reject.setOnClickListener(view->callAction("reject"));
        LinearLayout.LayoutParams button=new LinearLayout.LayoutParams(-1,dp(54));button.topMargin=dp(16);
        layout.addView(accept,button);layout.addView(reject,new LinearLayout.LayoutParams(-1,dp(54)));
        setContentView(layout);
        handler.postDelayed(new Runnable() {
            @Override public void run() { if(!valid())finish();else handler.postDelayed(this,500); }
        },500);
    }
    private int dp(int size) { return Math.round(size*getResources().getDisplayMetrics().density); }
    private void callAction(String action) {
        if (!valid()){finish();return;}
        if (!"open".equals(action))RidersAlerts.close(this,id);
        forward(new JSObject().put("callId",id).put("action",action));
    }
    private void forward(JSObject payload) {
        RidersAndroidPlugin.putIntent(payload);
        startActivity(new Intent(this,MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));
        finish();
    }
    @Override protected void onDestroy() {handler.removeCallbacksAndMessages(null);super.onDestroy();}
}

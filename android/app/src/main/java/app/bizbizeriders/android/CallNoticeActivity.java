package app.bizbizeriders.android;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.getcapacitor.JSObject;

public class CallNoticeActivity extends Activity {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private String id;
    private long expires;
    private boolean unlocking;
    private boolean valid() {
        return RidersAlerts.enabled(this) && RidersAlerts.callId(id) && !RidersAlerts.closed(this,id)
            && RidersAlerts.active(expires,System.currentTimeMillis());
    }

    @Override protected void onCreate(Bundle state) { super.onCreate(state); handle(getIntent()); }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handle(intent);
    }
    private void handle(Intent intent) {
        handler.removeCallbacksAndMessages(null);
        unlocking=false;
        id=intent.getStringExtra("id");expires=intent.getLongExtra("expiry",0);
        String action=intent.getAction();
        if ("message".equals(action)&&RidersAlerts.chatId(id)&&RidersAlerts.enabled(this)) {
            forward(new JSObject().put("chatId",id)); return;
        }
        if ("history".equals(action)) { forward(new JSObject().put("history",true)); return; }
        if(!valid()){finish();return;}
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        makeScreen(intent);
        if ("open".equals(action)||"accept".equals(action)||"reject".equals(action)) {
            handler.post(()->callAction(action));
        }
        handler.postDelayed(new Runnable() {
            @Override public void run() {
                if(!valid()){RidersAlerts.missed(CallNoticeActivity.this,id,expires,intent.getStringExtra("caller"));finish();}
                else handler.postDelayed(this,400);
            }
        },400);
    }
    private void makeScreen(Intent intent) {
        boolean video=intent.getBooleanExtra("video",false);
        String caller=RidersAlerts.callerName(this,intent.getStringExtra("caller"));
        LinearLayout page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);
        page.setGravity(Gravity.CENTER);page.setPadding(dp(24),dp(28),dp(24),dp(28));
        page.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{0xff331529,0xff141525,0xff10253c}));
        TextView eyebrow=label("BİZBİZE RIDERS",15,0xffa9d5ff,true);eyebrow.setLetterSpacing(.14f);
        page.addView(eyebrow);
        TextView avatar=label(caller.equals(RidersAlerts.UNKNOWN_CALLER)?"?":caller.substring(0,caller.offsetByCodePoints(0,1)).toUpperCase(java.util.Locale.forLanguageTag("tr-TR")),42,Color.WHITE,true);
        avatar.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        avatar.setBackground(round(0xff244669,64,0xff749fc2));
        LinearLayout.LayoutParams avatarSize=new LinearLayout.LayoutParams(dp(100),dp(100));
        avatarSize.topMargin=dp(24);avatarSize.bottomMargin=dp(18);page.addView(avatar,avatarSize);
        page.addView(label(caller,30,Color.WHITE,true));
        TextView kind=label(video?"Gelen görüntülü arama":"Gelen sesli arama",16,0xffd6dfed,false);
        LinearLayout.LayoutParams detail=new LinearLayout.LayoutParams(-1,-2);detail.topMargin=dp(7);page.addView(kind,detail);

        LinearLayout buttons=new LinearLayout(this);buttons.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams row=new LinearLayout.LayoutParams(-1,-2);row.topMargin=dp(40);page.addView(buttons,row);
        addButton(buttons,"Reddet","reject",0xffb62542);
        addButton(buttons,"Cevapla","accept",0xff087848);
        setContentView(page);
    }
    private void addButton(LinearLayout row,String title,String action,int color) {
        TextView button=label(title,17,Color.WHITE,true);
        button.setAccessibilityDelegate(new View.AccessibilityDelegate(){
            @Override public void onInitializeAccessibilityNodeInfo(View v,android.view.accessibility.AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(v,info);info.setClassName("android.widget.Button");
            }
        });
        button.setFocusable(true);button.setClickable(true);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x38ffffff),round(color,26,0x50ffffff),null));
        button.setOnClickListener(v->callAction(action));
        LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,dp(60),1);
        slot.setMargins(dp(5),0,dp(5),0);row.addView(button,slot);
    }
    private GradientDrawable round(int color,int radius,int edge) {
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));d.setStroke(dp(1),edge);return d;
    }
    private TextView label(String value,int size,int color,boolean bold) {
        TextView text=new TextView(this);text.setText(value);text.setTextSize(size);text.setTextColor(color);
        text.setGravity(Gravity.CENTER);if(bold)text.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return text;
    }
    private int dp(int size) { return Math.round(size*getResources().getDisplayMetrics().density); }
    private void callAction(String action) {
        if (!valid()){finish();return;}
        if (unlocking)return;
        KeyguardManager keyguard=getSystemService(KeyguardManager.class);
        if(keyguard.isKeyguardLocked()&&("accept".equals(action)||"reject".equals(action))) {
            Intent handoff=new Intent(this,LockedCallActivity.class).setAction(action)
                .putExtra("id",id).putExtra("expiry",expires).putExtra("caller",getIntent().getStringExtra("caller"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
            try {startActivity(handoff);RidersAlerts.close(this,id);finish();}
            catch(android.content.ActivityNotFoundException|SecurityException error){
                android.widget.Toast.makeText(this,"Arama ekranı açılamadı.",android.widget.Toast.LENGTH_SHORT).show();
            }
            return;
        }
        if(keyguard.isKeyguardLocked()) {
            unlocking=true;
            // An explicit tap may request the system unlock UX; never show the private chat over a secure lock.
            keyguard.requestDismissKeyguard(this,new KeyguardManager.KeyguardDismissCallback(){
                @Override public void onDismissSucceeded(){unlocking=false;dispatch(action);}
                @Override public void onDismissCancelled(){unlocking=false;}
                @Override public void onDismissError(){unlocking=false;
                    android.widget.Toast.makeText(CallNoticeActivity.this,"Aramayı yanıtlamak için ekran kilidini aç.",android.widget.Toast.LENGTH_SHORT).show();}
            });
        } else dispatch(action);
    }
    private void dispatch(String action) {
        if(isFinishing()||isDestroyed())return;
        if(!valid()){
            android.widget.Toast.makeText(this,"Arama artık açık değil.",android.widget.Toast.LENGTH_SHORT).show();finish();return;
        }
        if (!"open".equals(action))RidersAlerts.close(this,id);
        forward(new JSObject().put("callId",id).put("action",action).put("expiresAt",expires));
    }
    private void forward(JSObject payload) {
        RidersAndroidPlugin.putIntent(payload);
        startActivity(new Intent(this,MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));
        finish();
    }
    @Override protected void onDestroy() {handler.removeCallbacksAndMessages(null);super.onDestroy();}
}

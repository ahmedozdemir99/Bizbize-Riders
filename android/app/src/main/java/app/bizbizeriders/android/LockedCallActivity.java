package app.bizbizeriders.android;

import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.CapConfig;
import com.getcapacitor.JSObject;

/** Separate, non-exported activity; the device remains locked and the main Riders UI never appears here. */
public final class LockedCallActivity extends BridgeActivity {
    private static final String PATH="/riders-locked-call.html";
    private static final String TRUSTED_URL="https://localhost"+PATH;
    private final Handler timer=new Handler(Looper.getMainLooper());
    private final Runnable bootTimeout=()->finishLockedCall();
    private View cover;
    private JSObject lockedAction;
    private String callId;
    private boolean claimed,closed;

    @Override protected void onCreate(Bundle savedState) {
        Intent intent=getIntent();
        callId=intent.getStringExtra("id");
        long expires=intent.getLongExtra("expiry",0);
        String action=intent.getAction();
        boolean valid=RidersAlerts.callId(callId)&&RidersAlerts.active(expires,System.currentTimeMillis())
            &&RidersAlerts.enabled(this)&&("accept".equals(action)||"reject".equals(action));
        // Secure from the first frame and never dismiss Android's keyguard.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        setShowWhenLocked(valid);
        setTurnScreenOn(valid);
        registerPlugin(RidersAndroidPlugin.class);
        config=new CapConfig.Builder(this).setAndroidScheme("https").setStartPath(PATH)
            .setBackgroundColor("#101827").setWebContentsDebuggingEnabled(false).setResolveServiceWorkerRequests(false).create();
        if(valid)lockedAction=new JSObject().put("callId",callId).put("expiresAt",expires)
            .put("action",action).put("caller",RidersAlerts.callerName(this,intent.getStringExtra("caller")));
        super.onCreate(null);
        if(!valid||bridge==null){finishLockedCall();return;}
        WebView web=bridge.getWebView();
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        TextView loading=new TextView(this);loading.setText("BizBize Riders\nArama açılıyor…");
        loading.setGravity(Gravity.CENTER);loading.setTextSize(20);
        loading.setTextColor(0xfff4f7ff);loading.setBackgroundColor(0xff101827);
        loading.setClickable(true);cover=loading;
        addContentView(cover,new FrameLayout.LayoutParams(-1,-1));
        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request) { return true; }
            @Override public void onPageStarted(WebView v,String url,Bitmap icon) {
                if(!TRUSTED_URL.equals(url)){v.stopLoading();finishLockedCall();return;}
                super.onPageStarted(v,url,icon);
            }
        });
        getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { /* Use the dedicated on-screen hang-up control. */ }
        });
        timer.postDelayed(bootTimeout,Math.max(500,expires-System.currentTimeMillis()+2000));
    }

    JSObject claimLockedAction() {
        if(closed||claimed||bridge==null||!TRUSTED_URL.equals(bridge.getWebView().getUrl())||lockedAction==null)return new JSObject();
        claimed=true;
        WebView web=bridge.getWebView();
        web.postVisualStateCallback(1,new WebView.VisualStateCallback(){
            @Override public void onComplete(long id) {
                if(closed||!TRUSTED_URL.equals(web.getUrl()))return;
                if(cover!=null&&cover.getParent() instanceof ViewGroup parent)parent.removeView(cover);
                cover=null;web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            }
        });
        return lockedAction;
    }
    void lockedCallConnected(String id) {
        if(claimed&&callId.equals(id))timer.removeCallbacks(bootTimeout);
    }
    void finishLockedCall() {
        if(closed)return;
        closed=true;timer.removeCallbacksAndMessages(null);
        setShowWhenLocked(false);setTurnScreenOn(false);finishAndRemoveTask();
    }
    @Override public void onDestroy(){timer.removeCallbacksAndMessages(null);super.onDestroy();}
}

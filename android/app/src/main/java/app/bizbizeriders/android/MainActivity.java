package app.bizbizeriders.android;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import java.util.regex.Pattern;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final Pattern CODE=Pattern.compile("[a-f0-9]{32}");
    private String contactCode;
    @Override protected void onCreate(Bundle state) {
        captureContact(getIntent());
        registerPlugin(RidersAndroidPlugin.class);
        super.onCreate(state);
        if (bridge != null) bridge.getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
    }
    @Override protected void onNewIntent(Intent incoming) {
        captureContact(incoming);
        super.onNewIntent(incoming);
    }
    private synchronized void captureContact(Intent incoming) {
        if(incoming==null || !Intent.ACTION_VIEW.equals(incoming.getAction()))return;
        Uri uri=incoming.getData();
        if(uri==null || !uri.isHierarchical())return;
        String code=null;
        if("https".equals(uri.getScheme()) && "bizbize-riders-pilot.vercel.app".equals(uri.getEncodedAuthority())
            && "/kisi".equals(uri.getEncodedPath()) && uri.getEncodedQuery()==null){
            String fragment=uri.getEncodedFragment();
            if(fragment!=null && fragment.startsWith("kisi="))code=fragment.substring(5);
        }else if("bizbizeriders".equals(uri.getScheme()) && "kisi".equals(uri.getEncodedAuthority())
            && (uri.getEncodedPath()==null || "".equals(uri.getEncodedPath())) && uri.getEncodedFragment()==null){
            String query=uri.getEncodedQuery();
            if(query!=null && query.startsWith("code="))code=query.substring(5);
        }
        if(code!=null && CODE.matcher(code).matches())contactCode=code;
    }
    synchronized String takeContactCode(){
        String result=contactCode;
        contactCode=null;
        return result;
    }
}

package dev.ava.voice;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

public class Main extends Activity {
    static final String HOST="appassets.androidplatform.net";
    static final String PAGE="https://"+HOST+"/index.html";
    WebView web;
    boolean ready, quick, visible;
    PermissionRequest permission;
    String saveText;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        web=new WebView(this);
        setContentView(web);
        web.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                Uri u=r.getUrl();
                if(!HOST.equals(u.getHost()))return null;
                String path=u.getPath().substring(1);
                if(path.matches("(worker/)?[A-Za-z0-9.-]+")){
                    String type=path.endsWith(".wasm")?"application/wasm":path.endsWith(".js")?
                        "application/javascript":path.endsWith(".css")?"text/css":"text/html";
                    try{return new WebResourceResponse(type,path.endsWith(".wasm")?null:"UTF-8",getAssets().open(path));}
                    catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest p){
                if(!visible||!HOST.equals(p.getOrigin().getHost())||
                    !Arrays.asList(p.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)){
                    p.deny();return;
                }
                if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
                    grantMic(p);
                else{
                    permission=p;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},10);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest p){
                if(permission==p)permission=null;
            }
        });
        web.addJavascriptInterface(new Bridge(),"Android");
        quick=state==null&&"dev.ava.RECORD".equals(getIntent().getAction());
        web.loadUrl(PAGE);
    }
    void grantMic(PermissionRequest p){p.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});}
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
        super.onRequestPermissionsResult(code,names,results);
        if(code==10&&permission!=null){
            if(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)grantMic(permission);
            else permission.deny();
            permission=null;
        }
    }
    void launch(){
        if(quick&&ready&&visible){
            quick=false;
            web.evaluateJavascript("tile()",null);
        }
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        quick="dev.ava.RECORD".equals(intent.getAction());
        launch();
    }
    @Override protected void onResume(){super.onResume();visible=true;launch();}
    @Override protected void onStop(){
        visible=false;
        if(ready)web.evaluateJavascript("halt()",null);
        super.onStop();
    }
    @Override protected void onDestroy(){web.destroy();super.onDestroy();}
    void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
    public final class Bridge {
        @JavascriptInterface public void send(String msg){
            runOnUiThread(()->{
                if(!PAGE.equals(web.getUrl()))return;
                int n=msg.indexOf('|');
                if(n<0)return;
                String value=msg.substring(n+1);
                switch(msg.substring(0,n)){
                    case "verify":
                        if((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0)
                            android.util.Log.i("AvaTest",value);
                        break;
                    case "ready": ready=true;launch();break;
                    case "copy":
                        getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("آوا",value));
                        toast("کپی شد");break;
                    case "save":
                        saveText=value;
                        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain")
                            .putExtra(Intent.EXTRA_TITLE,"آوا.txt"),11);break;
                }
            });
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==11&&result==RESULT_OK&&data!=null&&saveText!=null){
            try(OutputStream out=getContentResolver().openOutputStream(data.getData())){
                out.write(saveText.getBytes(StandardCharsets.UTF_8));
                toast("ذخیره شد");
            }catch(Exception e){toast("ذخیره انجام نشد");}
        }
        saveText=null;
    }
}

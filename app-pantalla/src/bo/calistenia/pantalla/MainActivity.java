package bo.calistenia.pantalla;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

/* La pantalla: un navegador a pantalla completa fijo en la página de Pantallas del centro de mando.
   El código de la pantalla se escribe una vez en esa página y queda guardado en el aparato. */
public class MainActivity extends Activity implements Runnable {
    static final String INICIO = "https://calisteniabolivia-srl.github.io/dashboard/pantalla.html";
    static final String SITIO = "calisteniabolivia-srl.github.io";
    private WebView web;
    private final Handler h = new Handler(Looper.getMainLooper());
    boolean conError = false;
    /* reintento cuando no hubo internet */
    public void run() { conError = false; web.loadUrl(INICIO); }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                    // acá queda guardado el código de la pantalla
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);    // los videos arrancan solos
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= 21) s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new Cliente(this));
        setContentView(web);
        ocultarBarras();
        web.loadUrl(INICIO);
        try {
            Intent g = new Intent(this, Guardia.class);
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(g); else startService(g);
        } catch (Exception e) { }
        pedirPermisoDeArranque();
    }

    /* Sin internet al prender: aviso en negro y reintento solo cada 15 segundos. */
    void sinConexion() {
        if (conError) return;
        conError = true;
        String html = "<html><body style='margin:0;background:#0A0A0B;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center'>"
                + "<div><div style='font-size:5vh;font-weight:bold;letter-spacing:.06em'>CALISTENIA COMPANY</div><div style='font-size:3vh;color:#8F949B;margin-top:2vh'>Sin internet. La pantalla vuelve sola cuando haya conexi&oacute;n.</div></div></body></html>";
        web.loadData(html, "text/html; charset=utf-8", "utf-8");
        h.removeCallbacks(this);
        h.postDelayed(this, 15000);
    }

    /* En Android 10 o más nuevo, para abrirse sola al prender hace falta «mostrar sobre otras apps». Se pide una vez. */
    private void pedirPermisoDeArranque() {
        if (Build.VERSION.SDK_INT < 29) return;
        try {
            if (Settings.canDrawOverlays(this)) return;
            if (getPreferences(MODE_PRIVATE).getBoolean("pedido", false)) return;
            getPreferences(MODE_PRIVATE).edit().putBoolean("pedido", true).apply();
            startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
        } catch (Exception e) { /* esta tele no tiene esa pantalla de ajustes: se da por adb (ver el manual) */ }
    }

    private void ocultarBarras() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    @Override public void onWindowFocusChanged(boolean foco) { super.onWindowFocusChanged(foco); if (foco) ocultarBarras(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); web.resumeTimers(); ocultarBarras(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { h.removeCallbacks(this); web.destroy(); super.onDestroy(); }
    /* «Atrás» no cierra la pantalla: nadie la saca por error con el control. */
    @Override public void onBackPressed() { }
    @Override public boolean onKeyDown(int k, KeyEvent e) { if (k == KeyEvent.KEYCODE_BACK) return true; return super.onKeyDown(k, e); }
}

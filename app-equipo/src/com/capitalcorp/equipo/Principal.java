package com.capitalcorp.equipo;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;

/* Pantalla única: el centro de mando dentro de la app, con un puente (window.CMApp) para que la jornada siga
   con la pantalla apagada (servicio Jornada). Todo lo demás es la misma web: las mejoras llegan solas. */
public class Principal extends Activity {
    static final String INICIO = "https://calisteniabolivia-srl.github.io/dashboard/?app=equipo";
    static final int PEDIR_PERMISOS = 1, ELEGIR_ARCHIVO = 2;
    WebView web;
    ValueCallback<Uri[]> archivos;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " CapitalcorpEquipo/" + version());
        web.setWebViewClient(new Cliente(this));
        web.setWebChromeClient(new Cromo(this));
        web.addJavascriptInterface(new Puente(this), "CMApp");
        setContentView(web);
        if (b != null) web.restoreState(b); else web.loadUrl(INICIO);
        pedirPermisos();
    }

    String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "1"; }
    }

    void pedirPermisos() {
        if (Build.VERSION.SDK_INT < 23) return;
        java.util.ArrayList<String> faltan = new java.util.ArrayList<String>();
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            faltan.add(Manifest.permission.ACCESS_FINE_LOCATION); faltan.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            faltan.add(Manifest.permission.POST_NOTIFICATIONS);
        if (!faltan.isEmpty()) requestPermissions(faltan.toArray(new String[0]), PEDIR_PERMISOS);
        else pedirBateria();
    }

    @Override
    public void onRequestPermissionsResult(int codigo, String[] permisos, int[] res) {
        if (codigo == PEDIR_PERMISOS) pedirBateria();
    }

    /* Para que el celular no corte el envío con la pantalla apagada (ahorro de batería). Se pide una sola vez. */
    void pedirBateria() {
        if (Build.VERSION.SDK_INT < 23) return;
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm.isIgnoringBatteryOptimizations(getPackageName())) return;
            if (getPreferences(MODE_PRIVATE).getBoolean("bateria_pedida", false)) return;
            getPreferences(MODE_PRIVATE).edit().putBoolean("bateria_pedida", true).apply();
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Exception e) { /* algunos celulares no tienen esa pantalla */ }
    }

    boolean tieneUbicacion() {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    protected void onActivityResult(int codigo, int resultado, Intent datos) {
        if (codigo == ELEGIR_ARCHIVO && archivos != null) {
            Uri[] r = null;
            if (resultado == RESULT_OK && datos != null) {
                if (datos.getClipData() != null) {
                    int n = datos.getClipData().getItemCount(); r = new Uri[n];
                    for (int i = 0; i < n; i++) r[i] = datos.getClipData().getItemAt(i).getUri();
                } else if (datos.getData() != null) r = new Uri[] { datos.getData() };
            }
            archivos.onReceiveValue(r); archivos = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); web.setVisibility(View.VISIBLE); }
}

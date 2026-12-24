package com.capitalcorp.equipo;

import android.content.Intent;
import android.os.Build;
import android.webkit.JavascriptInterface;

/* window.CMApp: lo usa jornada-global.js. empezar(config) arranca el envío de ubicación con la pantalla apagada;
   terminar() lo corta. La config trae la sesión de Firebase de la persona (la misma de la web). */
public class Puente {
    final Principal p;
    Puente(Principal p) { this.p = p; }

    @JavascriptInterface
    public boolean empezar(String config) {
        if (!p.tieneUbicacion()) { p.runOnUiThread(new Pedir(p)); return false; }
        p.getSharedPreferences(Jornada.PREFS, 0).edit().putString("config", config).apply();
        Intent i = new Intent(p, Jornada.class).setAction(Jornada.EMPEZAR);
        try {
            if (Build.VERSION.SDK_INT >= 26) p.startForegroundService(i); else p.startService(i);
            return true;
        } catch (Exception e) { return false; }
    }

    @JavascriptInterface
    public void terminar() {
        try { p.startService(new Intent(p, Jornada.class).setAction(Jornada.TERMINAR)); } catch (Exception e) { /* ya no estaba */ }
    }

    @JavascriptInterface
    public boolean activa() { return Jornada.activa; }

    @JavascriptInterface
    public String version() { return p.version(); }

    static class Pedir implements Runnable {
        final Principal p;
        Pedir(Principal p) { this.p = p; }
        public void run() { p.pedirPermisos(); }
    }
}

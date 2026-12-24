package com.capitalcorp.equipo;

import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/* Navega adentro solo por el centro de mando; WhatsApp, Maps y cualquier otro sitio se abren en su app. */
public class Cliente extends WebViewClient {
    final Principal p;
    Cliente(Principal p) { this.p = p; }

    static boolean propio(Uri u) {
        String h = u.getHost() == null ? "" : u.getHost();
        return ("https".equals(u.getScheme()) && (h.equals("calisteniabolivia-srl.github.io") || h.endsWith(".firebaseapp.com") || h.endsWith(".web.app")));
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (propio(u)) return false;
        try { p.startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* sin app para abrirlo */ }
        return true;
    }
}

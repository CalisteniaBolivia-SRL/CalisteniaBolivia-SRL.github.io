package bo.calistenia.pantalla;

import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/* La pantalla no navega a ningún otro sitio y avisa cuando no hay internet. */
class Cliente extends WebViewClient {
    private final MainActivity a;
    Cliente(MainActivity a) { this.a = a; }
    @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        Uri u = Uri.parse(url);
        return !("https".equals(u.getScheme()) && MainActivity.SITIO.equals(u.getHost()));
    }
    @Override public void onReceivedError(WebView v, int codigo, String desc, String url) { if (url != null && url.startsWith(MainActivity.INICIO)) a.sinConexion(); }
    @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (Build.VERSION.SDK_INT >= 21 && r.isForMainFrame()) a.sinConexion(); }
    @Override public void onPageStarted(WebView v, String url, Bitmap f) { if (!url.startsWith("data:")) a.conError = false; }
}

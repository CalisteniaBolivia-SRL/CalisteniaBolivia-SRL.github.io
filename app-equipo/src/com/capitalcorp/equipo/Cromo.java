package com.capitalcorp.equipo;

import android.content.Intent;
import android.net.Uri;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

/* Ubicación para la página (si el celular ya dio el permiso a la app), cámara y elegir archivos (fotos, documentos). */
public class Cromo extends WebChromeClient {
    final Principal p;
    Cromo(Principal p) { this.p = p; }

    @Override
    public void onGeolocationPermissionsShowPrompt(String origen, GeolocationPermissions.Callback cb) {
        if (!p.tieneUbicacion()) p.pedirPermisos();
        cb.invoke(origen, true, true);
    }

    @Override
    public void onPermissionRequest(PermissionRequest r) {
        if (Cliente.propio(r.getOrigin())) r.grant(r.getResources()); else r.deny();
    }

    @Override
    public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
        if (p.archivos != null) p.archivos.onReceiveValue(null);
        p.archivos = cb;
        try {
            Intent i = params.createIntent();
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            p.startActivityForResult(Intent.createChooser(i, "Elegir archivo"), Principal.ELEGIR_ARCHIVO);
        } catch (Exception e) { p.archivos = null; return false; }
        return true;
    }
}

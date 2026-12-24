package com.capitalcorp.equipo;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/* La jornada con la pantalla apagada: un servicio con aviso fijo que lee el GPS del celular y manda la posición a la base
   (ub_vivo / py_ub_vivo), igual que la web: supervisores cada 10 s si se mueven y cada 30 s quietos (más el recorrido del día
   en ub_rec), el resto cada 2 minutos. Se corta al terminar la jornada en la página, a las 14 horas, al cambiar el día o
   cuando vence la sesión del centro de mando. */
public class Jornada extends Service implements LocationListener, Runnable {
    static final String PREFS = "jornada", EMPEZAR = "empezar", TERMINAR = "terminar", CANAL = "jornada";
    static final String REFERER = "https://calisteniabolivia-srl.github.io/";
    static volatile boolean activa = false;
    static final long HORAS_MAX_MS = 14L * 3600000L;

    JSONObject cfg;
    LocationManager lm;
    Handler principal, envio;
    HandlerThread hilo;
    PowerManager.WakeLock lock;
    Location ultPos;          // la mejor posición más nueva
    Location ultEnviada;      // la última que se mandó
    long ultEnvioMs = 0, ultGpsMs = 0;
    String idToken = null;
    long idVence = 0;

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        principal = new Handler(Looper.getMainLooper());
        hilo = new HandlerThread("envio"); hilo.start();
        envio = new Handler(hilo.getLooper());
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        String accion = i == null ? null : i.getAction();
        if (TERMINAR.equals(accion)) { terminar(); return START_NOT_STICKY; }
        try { cfg = new JSONObject(getSharedPreferences(PREFS, 0).getString("config", "{}")); } catch (Exception e) { cfg = null; }
        if (cfg == null || cfg.optString("uid").length() == 0 || cfg.optString("refresh").length() == 0) { stopSelf(); return START_NOT_STICKY; }
        try { primerPlano(); } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        if (vencida()) { terminar(); return START_NOT_STICKY; }
        if (!activa) {
            activa = true;
            try {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "capitalcorp:jornada");
                lock.acquire(HORAS_MAX_MS + 3600000L);
            } catch (Exception e) { lock = null; }
            escuchar();
            principal.postDelayed(this, 10000);
        }
        return START_STICKY;
    }

    void primerPlano() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel c = new NotificationChannel(CANAL, "Jornada en curso", NotificationManager.IMPORTANCE_LOW);
            c.setDescription("Aviso fijo mientras se manda tu ubicación a Dirección");
            nm.createNotificationChannel(c);
            b = new Notification.Builder(this, CANAL);
        } else b = new Notification.Builder(this);
        Intent abrir = new Intent(this, Principal.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, abrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        b.setSmallIcon(R.drawable.notif).setContentTitle("Jornada en curso")
            .setContentText("Tu ubicación se envía a Dirección. Para terminar, abrí la app y tocá «Terminar».")
            .setOngoing(true).setContentIntent(pi);
        Notification n = b.build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        else startForeground(1, n);
    }

    void escuchar() {
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        try { if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000, 0, this, Looper.getMainLooper()); } catch (SecurityException e) { /* sin permiso */ } catch (Exception e) { }
        try { if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 10000, 0, this, Looper.getMainLooper()); } catch (SecurityException e) { } catch (Exception e) { }
        try {
            Location g = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (g != null && System.currentTimeMillis() - g.getTime() < 120000) onLocationChanged(g);
        } catch (SecurityException e) { } catch (Exception e) { }
    }

    boolean vivo() { return "supervision".equals(cfg.optString("rol")); }
    boolean py() { return cfg.optBoolean("py"); }

    /* ---------- posiciones ---------- */
    @Override
    public void onLocationChanged(Location l) {
        if (l == null || !activa) return;
        long ahora = System.currentTimeMillis();
        boolean gps = LocationManager.GPS_PROVIDER.equals(l.getProvider());
        if (gps) ultGpsMs = ahora;
        else if (ahora - ultGpsMs < 30000) return;       // si hay GPS reciente, la de la red no sirve
        ultPos = l;
        if (debeEnviar(ahora)) mandar(true);
    }

    boolean debeEnviar(long ahora) {
        if (ultPos == null) return false;
        if (ultEnviada == null) return true;
        long cada = vivo() ? 30000 : 120000, minimo = vivo() ? 10000 : 30000;
        float movio = vivo() ? 12 : 150;
        long pasado = ahora - ultEnvioMs;
        if (pasado >= cada) return true;
        if (pasado < minimo) return false;
        return ultPos.distanceTo(ultEnviada) >= movio;
    }

    /* Latido cada 10 s: manda aunque el celular no dé posiciones nuevas (quieto) y revisa si la jornada venció. */
    @Override
    public void run() {
        if (!activa) return;
        if (vencida()) { terminar(); return; }
        if (debeEnviar(System.currentTimeMillis())) mandar(true);
        principal.postDelayed(this, 10000);
    }

    boolean vencida() {
        long ahora = System.currentTimeMillis(), ini = isoMs(cfg.optString("inicio"));
        if (ini <= 0 || ahora - ini > HORAS_MAX_MS) return true;
        if (!dia(ini).equals(dia(ahora))) return true;
        long vence = cfg.optLong("vence", 0);
        return vence > 0 && ahora > vence;
    }

    void mandar(boolean activo) {
        if (ultPos == null) return;
        final Location l = ultPos; final long t = System.currentTimeMillis(); final boolean act = activo;
        ultEnviada = l; ultEnvioMs = t;
        envio.post(new Envio(this, l, t, act));
    }

    void terminar() {
        if (activa && ultPos != null) {
            Location l = ultPos; long t = System.currentTimeMillis();
            envio.post(new Envio(this, l, t, false));
        }
        activa = false;
        try { if (lm != null) lm.removeUpdates(this); } catch (Exception e) { }
        principal.removeCallbacks(this);
        getSharedPreferences(PREFS, 0).edit().remove("config").apply();
        envio.post(new Parar(this));
    }

    @Override
    public void onDestroy() {
        activa = false;
        try { if (lm != null) lm.removeUpdates(this); } catch (Exception e) { }
        try { if (lock != null && lock.isHeld()) lock.release(); } catch (Exception e) { }
        if (hilo != null) hilo.quitSafely();
        super.onDestroy();
    }

    @Override public void onStatusChanged(String p, int s, Bundle b) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }

    /* ---------- base de datos (REST de Firestore con la sesión de la persona) ---------- */
    String token() throws Exception {
        if (idToken != null && System.currentTimeMillis() < idVence - 60000) return idToken;
        String cuerpo = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(cfg.optString("refresh"), "UTF-8");
        JSONObject r = new JSONObject(http("POST", "https://securetoken.googleapis.com/v1/token?key=" + cfg.optString("apiKey"), "application/x-www-form-urlencoded", cuerpo, null));
        idToken = r.getString("id_token");
        idVence = System.currentTimeMillis() + Long.parseLong(r.optString("expires_in", "3600")) * 1000L;
        String nuevo = r.optString("refresh_token", "");
        if (nuevo.length() > 0 && !nuevo.equals(cfg.optString("refresh"))) {
            cfg.put("refresh", nuevo);
            SharedPreferences sp = getSharedPreferences(PREFS, 0);
            if (sp.contains("config")) sp.edit().putString("config", cfg.toString()).apply();
        }
        return idToken;
    }

    String base() { return "https://firestore.googleapis.com/v1/projects/" + cfg.optString("proyecto", "centro-de-comando-a57cf") + "/databases/(default)/documents"; }
    String col(String n) { return (py() ? "py_" : "") + n; }

    void enviar(Location l, long t, boolean activo) {
        try {
            String tk = token(), uid = cfg.optString("uid");
            JSONObject f = new JSONObject();
            f.put("key_usuario", s(uid));
            f.put("nombre", s(corto(cfg.optString("nombre"), 80)));
            f.put("rol", s(corto(cfg.optString("rol", "equipo"), 30)));
            f.put("rol_nombre", s(corto(cfg.optString("rol_nombre", "Equipo"), 40)));
            f.put("lat", d(Math.round(l.getLatitude() * 100000d) / 100000d));
            f.put("lon", d(Math.round(l.getLongitude() * 100000d) / 100000d));
            if (l.hasAccuracy()) f.put("prec", new JSONObject().put("integerValue", String.valueOf(Math.round(l.getAccuracy()))));
            f.put("fecha", s(iso(t)));
            f.put("activo", new JSONObject().put("booleanValue", activo));
            f.put("inicio", s(cfg.optString("inicio")));
            f.put("acepto", s(cfg.optString("acepto")));
            f.put("modulo", s("App Capitalcorp Equipo"));
            f.put("modulo_fecha", s(iso(t)));
            http("PATCH", base() + "/" + col("ub_vivo") + "/" + uid, "application/json", new JSONObject().put("fields", f).toString(), tk);
            if (activo && vivo()) recorrido(l, t, tk, uid);
        } catch (Exception e) { /* sin internet o sesión vencida: se reintenta en el próximo envío */ }
    }

    /* Un punto más del recorrido del día (si la regla todavía no está publicada, falla sin cortar nada). */
    void recorrido(Location l, long t, String tk, String uid) {
        try {
            String hoy = dia(t), nombre = base().replace("https://firestore.googleapis.com/v1/", "") + "/" + col("ub_rec") + "/" + uid + "_" + hoy;
            JSONObject p = new JSONObject();
            p.put("a", d(Math.round(l.getLatitude() * 100000d) / 100000d));
            p.put("o", d(Math.round(l.getLongitude() * 100000d) / 100000d));
            p.put("t", new JSONObject().put("integerValue", String.valueOf(t / 1000L)));
            if (l.hasSpeed()) p.put("v", new JSONObject().put("integerValue", String.valueOf(Math.round(l.getSpeed() * 3.6f))));
            else p.put("v", new JSONObject().put("nullValue", JSONObject.NULL));
            JSONObject campos = new JSONObject().put("key_usuario", s(uid)).put("nombre", s(corto(cfg.optString("nombre"), 80))).put("dia", s(hoy));
            JSONObject punto = new JSONObject().put("mapValue", new JSONObject().put("fields", p));
            JSONObject agregar = new JSONObject().put("values", new JSONArray().put(punto));
            JSONObject transf = new JSONObject().put("fieldPath", "p").put("appendMissingElements", agregar);
            JSONObject w = new JSONObject();
            w.put("update", new JSONObject().put("name", nombre).put("fields", campos));
            w.put("updateMask", new JSONObject().put("fieldPaths", new JSONArray().put("key_usuario").put("nombre").put("dia")));
            w.put("updateTransforms", new JSONArray().put(transf));
            http("POST", base() + ":commit", "application/json", new JSONObject().put("writes", new JSONArray().put(w)).toString(), tk);
        } catch (Exception e) { }
    }

    static JSONObject s(String v) throws Exception { return new JSONObject().put("stringValue", v == null ? "" : v); }
    static JSONObject d(double v) throws Exception { return new JSONObject().put("doubleValue", v); }
    static String corto(String v, int n) { return v == null ? "" : v.length() > n ? v.substring(0, n) : v; }

    String dia(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone(py() ? "America/Asuncion" : "America/La_Paz"));
        return f.format(new Date(ms));
    }
    static String iso(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(ms));
    }
    static long isoMs(String v) {
        try { SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US); f.setTimeZone(TimeZone.getTimeZone("UTC")); return f.parse(v).getTime(); }
        catch (Exception e) { return 0; }
    }

    static String http(String metodo, String url, String tipo, String cuerpo, String token) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        if ("PATCH".equals(metodo)) { c.setRequestMethod("POST"); c.setRequestProperty("X-HTTP-Method-Override", "PATCH"); }
        else c.setRequestMethod(metodo);
        c.setConnectTimeout(15000); c.setReadTimeout(20000);
        c.setRequestProperty("Referer", REFERER);
        c.setRequestProperty("Content-Type", tipo);
        if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
        if (cuerpo != null) {
            c.setDoOutput(true);
            OutputStream o = c.getOutputStream(); o.write(cuerpo.getBytes("UTF-8")); o.close();
        }
        int cod = c.getResponseCode();
        InputStream in = cod < 400 ? c.getInputStream() : c.getErrorStream();
        StringBuilder sb = new StringBuilder();
        if (in != null) { byte[] buf = new byte[4096]; int n; while ((n = in.read(buf)) > 0) sb.append(new String(buf, 0, n, "UTF-8")); in.close(); }
        c.disconnect();
        if (cod >= 400) throw new Exception("HTTP " + cod + ": " + sb);
        return sb.toString();
    }

    static class Envio implements Runnable {
        final Jornada j; final Location l; final long t; final boolean activo;
        Envio(Jornada j, Location l, long t, boolean activo) { this.j = j; this.l = l; this.t = t; this.activo = activo; }
        public void run() { j.enviar(l, t, activo); }
    }
    static class Parar implements Runnable {
        final Jornada j;
        Parar(Jornada j) { this.j = j; }
        public void run() {
            j.principal.post(new Cerrar(j));
        }
    }
    static class Cerrar implements Runnable {
        final Jornada j;
        Cerrar(Jornada j) { this.j = j; }
        public void run() {
            if (Build.VERSION.SDK_INT >= 24) j.stopForeground(Service.STOP_FOREGROUND_REMOVE); else j.stopForeground(true);
            j.stopSelf();
        }
    }
}

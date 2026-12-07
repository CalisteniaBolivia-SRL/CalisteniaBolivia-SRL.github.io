package bo.calistenia.pantalla;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.IBinder;

/* Servicio que queda vivo: cuando la tele sale del reposo (se «prende» con el control) vuelve a traer la pantalla al frente. */
public class Guardia extends Service {
    private BroadcastReceiver oyente;

    @Override public void onCreate() {
        super.onCreate();
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel("guardia", "Pantalla encendida", NotificationManager.IMPORTANCE_MIN);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
            b = new Notification.Builder(this, "guardia");
        } else b = new Notification.Builder(this);
        b.setContentTitle("Pantalla Calistenia").setContentText("La pantalla arranca sola al prender.").setSmallIcon(android.R.drawable.ic_menu_slideshow).setOngoing(true);
        startForeground(1, b.build());
        oyente = new Oyente(this);
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_USER_PRESENT);
        f.addAction("android.intent.action.DREAMING_STOPPED");
        registerReceiver(oyente, f);
    }
    @Override public int onStartCommand(Intent i, int flags, int id) { return START_STICKY; }
    @Override public void onDestroy() { try { unregisterReceiver(oyente); } catch (Exception e) { } super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}

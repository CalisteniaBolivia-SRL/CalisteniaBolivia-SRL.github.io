package bo.calistenia.pantalla;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

/* Escucha cuando la tele sale del reposo y vuelve a traer la pantalla al frente. */
class Oyente extends BroadcastReceiver implements Runnable {
    private final Context app;
    private final Handler h = new Handler(Looper.getMainLooper());
    Oyente(Context c) { app = c.getApplicationContext(); }
    @Override public void onReceive(Context c, Intent i) { h.removeCallbacks(this); h.postDelayed(this, 1500); }
    public void run() { Arranque.abrir(app); }
}

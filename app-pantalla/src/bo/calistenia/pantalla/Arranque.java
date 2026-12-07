package bo.calistenia.pantalla;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/* Al prender el aparato (o al actualizar la app): arranca la guardia y abre la pantalla. */
public class Arranque extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        try {
            Intent g = new Intent(c, Guardia.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(g); else c.startService(g);
        } catch (Exception e) { /* sin guardia igual se intenta abrir */ }
        abrir(c);
    }
    static void abrir(Context c) {
        try {
            Intent a = new Intent(c, MainActivity.class);
            a.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            c.startActivity(a);
        } catch (Exception e) { /* el sistema no dejó abrir sola: hace falta el permiso «mostrar sobre otras apps» */ }
    }
}

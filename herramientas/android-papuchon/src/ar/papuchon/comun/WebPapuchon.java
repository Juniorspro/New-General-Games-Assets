package ar.papuchon.comun;

import android.content.Context;
import android.view.View;
import android.webkit.WebView;

/**
 * El WebView de las dos apps. Mientras hay un trabajo en marcha (exportar, crear),
 * para Chromium la página sigue "a la vista" aunque se salga de la app o se apague
 * la pantalla: si se entera de que no se ve, frena los videos, los cuadros y los
 * temporizadores, y la exportación se queda quieta. Al terminar, vuelve a enterarse
 * de lo que de verdad pasa.
 * Además le avisa a la página cuándo la app queda atrás (window.__appAtras), para
 * que elija los caminos que no dependen de que se dibuje la pantalla.
 */
public class WebPapuchon extends WebView {
    private volatile boolean sostener = false;
    private int real = View.VISIBLE;

    public WebPapuchon(Context c) { super(c); }

    @Override
    protected void onWindowVisibilityChanged(int v) {
        real = v;
        if (sostener && v != View.VISIBLE) { super.onWindowVisibilityChanged(View.VISIBLE); return; }
        super.onWindowVisibilityChanged(v);
    }

    /** Lo llama PuenteBase.trabajo (desde el hilo del puente). */
    void sostener(boolean si) {
        if (sostener == si) return;
        sostener = si;
        post(() -> super.onWindowVisibilityChanged(si ? View.VISIBLE : real));
    }

    /** Desde onStart/onStop de la actividad. */
    public void avisarAtras(boolean atras) {
        evaluateJavascript("window.__appAtras=" + atras + ";window.dispatchEvent(new Event('papuchon-" + (atras ? "atras" : "adelante") + "'))", null);
    }
}

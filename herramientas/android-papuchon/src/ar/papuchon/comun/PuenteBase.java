package ar.papuchon.comun;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Lo que las dos apps (Estudio y Miniaturas) le piden a Android desde la página:
 * descargar archivos (con su aviso de "descarga completa", como cualquier descarga),
 * compartir, trabajar en segundo plano, dejar la pantalla negra mientras trabaja,
 * copiar el detalle de un error y abrir links.
 * El archivo llega en pedazos base64 (un video pesa decenas de MB).
 *
 * Guardar prueba tres lugares, en orden: Descargas/Papuchon; si Android no deja
 * (pasa en algunos teléfonos), la carpeta de su tipo (Películas, Imágenes, Música);
 * y si tampoco, la carpeta propia de la app. Cada error vuelve con su motivo, para
 * que la página lo muestre tal cual y se pueda copiar.
 */
public class PuenteBase {
    protected final Activity act;
    protected final WebView web;
    private final Map<String, Abierto> abiertos = new HashMap<>();
    private int siguiente = 0;

    static class Abierto {
        OutputStream salida; Uri uri; File archivo; String nombre, mime, carpeta; long bytes;
    }

    public PuenteBase(Activity act, WebView web) { this.act = act; this.web = web; }

    /** Antes de Android 10 hace falta permiso para escribir en Descargas: se pide al abrir la app. */
    public static void pedirPermisos(Activity a) {
        if (Build.VERSION.SDK_INT <= 28 && a.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED)
            a.requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 41);
    }
    void pedirNotificaciones() {
        if (Build.VERSION.SDK_INT >= 33 && act.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
            act.runOnUiThread(() -> act.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 42));
    }

    // ── Descargar ──
    static Uri coleccion(String mime) {
        if (mime.startsWith("video/")) return MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
        if (mime.startsWith("image/")) return MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        if (mime.startsWith("audio/")) return MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
        return null;
    }
    static String carpetaDe(String mime) {
        if (mime.startsWith("video/")) return Environment.DIRECTORY_MOVIES;
        if (mime.startsWith("image/")) return Environment.DIRECTORY_PICTURES;
        if (mime.startsWith("audio/")) return Environment.DIRECTORY_MUSIC;
        return Environment.DIRECTORY_DOWNLOADS;
    }
    Uri insertar(Uri col, String carpeta, String nombre, String mime) {
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.MediaColumns.DISPLAY_NAME, nombre);
        cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        cv.put(MediaStore.MediaColumns.RELATIVE_PATH, carpeta + "/Papuchon");
        cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
        return act.getContentResolver().insert(col, cv);
    }
    static String motivo(Exception e) { String m = e.getMessage(); return e.getClass().getSimpleName() + (m == null ? "" : ": " + m); }

    @JavascriptInterface
    public String abrir(String nombre, String mime) {
        if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
        String id = "a" + (++siguiente), errores = "";
        Abierto a = new Abierto(); a.nombre = nombre; a.mime = mime;
        if (Build.VERSION.SDK_INT >= 29) {
            Uri[] cols = {MediaStore.Downloads.EXTERNAL_CONTENT_URI, coleccion(mime)};
            String[] carpetas = {Environment.DIRECTORY_DOWNLOADS, carpetaDe(mime)};
            for (int i = 0; i < 2 && a.salida == null; i++) {
                if (cols[i] == null) continue;
                Uri u = null;
                try {
                    u = insertar(cols[i], carpetas[i], nombre, mime);
                    if (u == null) { errores += carpetas[i] + ": Android no devolvió dónde guardar; "; continue; }
                    a.salida = act.getContentResolver().openOutputStream(u); a.uri = u; a.carpeta = carpetas[i] + "/Papuchon";
                } catch (Exception e) {
                    errores += carpetas[i] + ": " + motivo(e) + "; ";
                    if (u != null) try { act.getContentResolver().delete(u, null, null); } catch (Exception x) { /* ya no está */ }
                }
            }
        } else {
            try {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Papuchon");
                if (act.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED && (dir.exists() || dir.mkdirs())) {
                    a.archivo = libre(dir, nombre); a.salida = new FileOutputStream(a.archivo); a.carpeta = "Download/Papuchon";
                } else errores += "Descargas: sin permiso; ";
            } catch (Exception e) { errores += "Descargas: " + motivo(e) + "; "; }
        }
        if (a.salida == null) {   // último recurso: la carpeta propia de la app (no pide permisos)
            try {
                File dir = new File(act.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Papuchon");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("no se pudo crear " + dir);
                a.archivo = libre(dir, nombre); a.salida = new FileOutputStream(a.archivo); a.carpeta = "Android/data/" + act.getPackageName() + "/files/Download/Papuchon"; a.uri = null;
            } catch (Exception e) { errores += "carpeta de la app: " + motivo(e); }
        }
        if (a.salida == null) return "error:" + errores;
        abiertos.put(id, a);
        return id;
    }
    static File libre(File dir, String nombre) {
        File f = new File(dir, nombre); int p = nombre.lastIndexOf('.');
        for (int n = 1; f.exists(); n++) f = new File(dir, (p > 0 ? nombre.substring(0, p) : nombre) + " (" + n + ")" + (p > 0 ? nombre.substring(p) : ""));
        return f;
    }

    /** "ok", o "error:motivo". */
    @JavascriptInterface
    public String escribir(String id, String b64) {
        Abierto a = abiertos.get(id); if (a == null) return "error:el archivo no estaba abierto";
        try { byte[] b = Base64.decode(b64, Base64.DEFAULT); a.salida.write(b); a.bytes += b.length; return "ok"; }
        catch (Exception e) { return "error:" + motivo(e) + " (después de " + a.bytes + " bytes)"; }
    }

    /** Si algo falló a la mitad: se borra lo que quedó a medias. */
    @JavascriptInterface
    public void cancelar(String id) {
        Abierto a = abiertos.remove(id); if (a == null) return;
        try { a.salida.close(); } catch (Exception e) { /* */ }
        try { if (a.uri != null) act.getContentResolver().delete(a.uri, null, null); else if (a.archivo != null) a.archivo.delete(); } catch (Exception e) { /* */ }
    }

    @JavascriptInterface
    public String cerrar(String id, boolean compartir) {
        Abierto a = abiertos.remove(id); if (a == null) return "error:el archivo no estaba abierto";
        try {
            a.salida.close();
            if (a.uri != null) {
                ContentValues cv = new ContentValues(); cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
                act.getContentResolver().update(a.uri, cv, null, null);
                listo(a.uri, a, compartir);
                return a.carpeta;
            }
            if (a.carpeta.startsWith("Download")) MediaScannerConnection.scanFile(act, new String[]{a.archivo.getAbsolutePath()}, new String[]{a.mime}, (ruta, u) -> listo(u, a, compartir));
            else listo(null, a, compartir);
            return a.carpeta;
        } catch (Exception e) {
            try { if (a.uri != null) act.getContentResolver().delete(a.uri, null, null); } catch (Exception x) { /* */ }
            return "error:" + motivo(e);
        }
    }

    /** Descarga terminada: aviso como el de Chrome (tocándolo se abre) y, si se pidió, compartir. */
    void listo(Uri u, Abierto a, boolean compartir) {
        act.runOnUiThread(() -> {
            if (compartir && u != null) {
                Intent i = new Intent(Intent.ACTION_SEND).setType(a.mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                act.startActivity(Intent.createChooser(i, "Compartir " + a.nombre));
                return;
            }
            Toast.makeText(act, "Guardado en " + a.carpeta, Toast.LENGTH_SHORT).show();
            Trabajo.canales(act);
            android.app.Notification.Builder b = Trabajo.base(act, Trabajo.CANAL_LISTO).setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle("Descarga completa").setContentText(a.nombre + " · " + a.carpeta).setAutoCancel(true);
            if (u != null) {
                Intent ver = new Intent(Intent.ACTION_VIEW).setDataAndType(u, a.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                b.setContentIntent(PendingIntent.getActivity(act, Trabajo.nListo, ver, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            }
            ((NotificationManager) act.getSystemService(Context.NOTIFICATION_SERVICE)).notify(Trabajo.nListo++, b.build());
        });
    }

    @JavascriptInterface public boolean puedeCompartir() { return true; }

    // ── Trabajo largo ──
    /** Exportar o crear: la app sigue aunque se salga o se apague la pantalla. */
    @JavascriptInterface
    public void trabajo(String estado, String titulo, String texto, int avance) {
        boolean termina = "fin".equals(estado) || "error".equals(estado);
        if ("inicio".equals(estado)) pedirNotificaciones();
        if (web instanceof WebPapuchon) ((WebPapuchon) web).sostener(!termina);
        Trabajo.actualizar(act, estado, titulo, texto, avance);
        if (termina) pantalla("normal");
    }

    /** "despierta": no se apaga sola; "oscura": negra y al mínimo de brillo, sin barras (sigue trabajando
     *  como si estuviera prendida); "normal": como antes. */
    @JavascriptInterface
    public void pantalla(String modo) {
        act.runOnUiThread(() -> {
            Window w = act.getWindow(); WindowManager.LayoutParams lp = w.getAttributes();
            View d = w.getDecorView();
            if ("normal".equals(modo)) {
                w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            } else {
                w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                boolean oscura = "oscura".equals(modo);
                lp.screenBrightness = oscura ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_OFF : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                d.setSystemUiVisibility(oscura ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : View.SYSTEM_UI_FLAG_VISIBLE);
            }
            w.setAttributes(lp);
        });
    }

    // ── Para reportar errores ──
    @JavascriptInterface
    public void copiar(String texto) {
        act.runOnUiThread(() -> {
            ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Detalle del error", texto));
            Toast.makeText(act, "Copiado: pegalo en el chat", Toast.LENGTH_SHORT).show();
        });
    }

    /** Teléfono, Android y versión del WebView (en el informe de errores). */
    @JavascriptInterface
    public String info() {
        JSONObject j = new JSONObject();
        try {
            j.put("android", Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
            j.put("telefono", Build.MANUFACTURER + " " + Build.MODEL);
            if (Build.VERSION.SDK_INT >= 26 && WebView.getCurrentWebViewPackage() != null) j.put("webview", WebView.getCurrentWebViewPackage().versionName);
            j.put("app", act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName);
        } catch (Exception e) { /* lo que se pudo */ }
        return j.toString();
    }

    @JavascriptInterface
    public void abrirLink(String url) {
        act.runOnUiThread(() -> { try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { /* sin navegador */ } });
    }

    @JavascriptInterface
    public void compartirTexto(String texto) {
        act.runOnUiThread(() -> act.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texto), "Mandar")));
    }
}

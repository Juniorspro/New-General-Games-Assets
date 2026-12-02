# Código de Android compartido

Lo usan las dos apps (`estudio-papuchon/android` y `miniaturas/android`); cada
`armar.sh` lo compila junto con su `Principal.java`.

- `PuenteBase.java`: lo que la página le pide a Android por
  `window.AndroidPapuchon`: descargar (`abrir`/`escribir`/`cerrar`/`cancelar`)
  a Descargas/Papuchon (MediaStore en Android 10+, carpeta pública con permiso
  antes); si no deja, a la carpeta del tipo (Películas, Imágenes, Música) y
  por último a la carpeta propia de la app. Cada paso devuelve `"error:…"` con
  el motivo de cada intento (la página lo muestra y se puede copiar) y
  `cerrar` devuelve la carpeta donde quedó. Aviso de "Descarga completa" que
  abre el archivo; compartir; abrir links; `trabajo(...)`; `pantalla(modo)`
  ("despierta", "oscura": brillo en cero con la app al frente, "normal");
  `copiar(texto)`; `info()` (Android, teléfono, WebView y versión, para el
  informe de errores).
- `WebPapuchon.java`: WebView que, mientras hay un trabajo, le dice a Chromium
  que sigue visible aunque se apague la pantalla (si no, frena los cuadros y
  los temporizadores), y avisa a la página con `window.__appAtras` y los
  eventos `papuchon-atras`/`papuchon-adelante` (desde `onStart`/`onStop`).
- `Trabajo.java`: servicio en primer plano (tipo `dataSync`) con aviso de
  progreso y WakeLock parcial (tope 3 h), mientras se exporta o se crea. Sin
  esto Android duerme o mata la app al salir o apagar la pantalla.

Cada app declara en su manifiesto el servicio `ar.papuchon.comun.Trabajo` y los
permisos FOREGROUND_SERVICE, FOREGROUND_SERVICE_DATA_SYNC, WAKE_LOCK,
POST_NOTIFICATIONS y WRITE_EXTERNAL_STORAGE (maxSdk 28).

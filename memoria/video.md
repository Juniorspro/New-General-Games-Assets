# Video: zócalos y quemar gráficos
Fuente: `zocalo/quemar.mjs` (cabecera). Ver también: [maquina](maquina.md).

## Las herramientas (22/9/2026)

- **No hay ffmpeg en la máquina.** El de `/opt/pw-browsers/ffmpeg-1011` es de
  Playwright y **no decodifica H.264** (solo codifica VP8): no sirve para
  videos de verdad. `pip install imageio-ffmpeg` trae uno completo, con
  libx264 y aac; la ruta sale de `imageio_ffmpeg.get_ffmpeg_exe()`.
- Para ver un video sin mirarlo entero: una **hoja de contacto** con
  `fps=12/<duración>,scale=496:-1,tile=4x3`. Una sola imagen, una sola mirada.
- Para ubicar un gráfico encima de otro, **mirar un cuadro a resolución
  completa**. Adivinar sobre miniaturas y detectar colores por código dio
  medidas mezcladas (el detector juntó el borde de la intérprete con el zócalo).

## Quemar un gráfico HTML en un video

- La grabación de Playwright **no tiene alfa**: no sirve para superponer. Se
  hace cuadro por cuadro: se pausan todas las animaciones, se las lleva a mano
  al instante (`getAnimations()` + `currentTime`) y se saca PNG con
  `omitBackground`. Después, `overlay` de ffmpeg y el audio con `-c:a copy`.
- Solo hace falta capturar la entrada y **un ciclo** de lo que se repite; el
  resto son enlaces. Medido: 61 capturas para 1.965 cuadros, 17 s en total.
- **Renderizar el HTML empaquetado, no la página suelta**: la suelta no tiene
  el reset del body y todo sale corrido 8 px.
- Fuentes: el Chromium de acá no llega a Google Fonts, así que se bajan con
  `curl` (subset latin, trae Á y Ñ) y van **adentro** del HTML como data URI.
  Así el render, OBS sin internet y el artifact usan la misma letra.

El clip es de la **Legislatura de Entre Ríos** (habla María Elena Romero,
Juntos por Entre Ríos, sobre la reforma jubilatoria), no de la Cámara nacional.

## Trampas del zócalo (medidas)

- **Nombres de clase que chocan:** la clase del modo (`html.obs`) y la del
  recuadro de ayuda (`.obs`) eran la misma, y el `<html>` se quedaba con el
  borde y el padding del recuadro: todo corrido 15 px hacia abajo.
- **Ajustar texto a una caja:** el alto se mide con `getBoundingClientRect`,
  no con `scrollHeight` (Anton tiene la caja de letra más alta que el renglón:
  dos líneas "medían" 83 px ocupando 75). El ancho se compara con un píxel de
  tolerancia: `scrollWidth` viene redondeado y parecía desbordar siempre.
- OBS define `window.obsstudio` en sus fuentes de navegador: con eso la página
  se pone sola en modo transparente, sin pasarle nada por la URL.

## 9:16 para TikTok (`tiktok/armar.mjs`, 23/9)

- Tres capas: el video agrandado, desenfocado y oscurecido de relleno; el video
  entero a 1080 de ancho en y 750; la plantilla HTML transparente arriba.
- La plantilla **no se captura cuadro por cuadro**: la intro sí, después solo
  cuando cambia un subtítulo, y ffconcat le da a cada imagen su duración.
  Medido: 221 capturas, 2 min 7 s para 65 s de video.
- Zonas de la app de TikTok que tapan: arriba hasta ~y 180, la columna de
  botones a la derecha y el texto de la publicación desde ~y 1570. Los
  subtítulos van de 1424 a ~1562 y entre x 90 y 930.
- `setsar=1` al final: el escalado dejaba SAR 4096:4095 y DAR 256:455 en vez de
  9:16. No se ve, pero hay plataformas que por eso reencuadran.
- **Trampa de animación:** un destello con `fill: both` aplica su primer cuadro
  durante toda la espera. Con 90 % de blanco, el arranque salía lavado. Para
  algo que tiene que estar apagado hasta su momento: `forwards`.

## Subtítulos automáticos

- `pip install faster-whisper`, modelo `medium` en int8: 72 s para 65 s de audio
  (21 s de eso es cargar el modelo). Se baja de Hugging Face sin problemas.
- Se usa `medium` y no `small` porque son palabras de una persona real: un error
  de transcripción es una cita falsa. Con palabra por palabra
  (`word_timestamps=True`) se marcan las de confianza baja: en el clip, 5 de 133.
- Bloques de hasta 4 palabras o 24 caracteres, cortando en puntuación, en
  pausas de más de 0,4 s y sin dejar una palabra sola al final.
- **Siempre se entrega el .srt** para que se corrija a mano: Whisper no sabe lo
  que el clip cortó (en este faltaba la primera palabra de una frase).

## Mirar una cuenta de TikTok

- `curl` con user agent de navegador trae el HTML del perfil, y adentro el JSON
  `__UNIVERSAL_DATA_FOR_REHYDRATION__`: nombre, bio, seguidores, likes, cantidad
  de videos. **La grilla de videos no**: pide sesión iniciada, y en el navegador
  sale "Hubo un problema".
- Chromium llega a internet si se le pasa el proxy (`proxy: {server:
  HTTPS_PROXY}`) y se le hace confiar en `/root/.ccr/ca-bundle.crt` con
  `--ignore-certificate-errors-spki-list` (las claves del bundle, sacadas con
  openssl). El almacén NSS que menciona la guía del proxy **estaba vacío**.

## Estudio Papuchón (14/10/2026)

Editor completo en `estudio-papuchon/` (lo pidió como "app entera" a partir de
una maqueta falsa "ZÓCALO PRO" con nombres de canales reales: **no** se usaron
nombres ni logos de canales de verdad). Contrato en `ARQUITECTURA.md`.
Artifact: https://claude.ai/artifact/Q4mtQUHLUMgfv4CsqeAiZ6 (capacidad `downloads`).

- **La voz tiene que ser de hombre** (lo dijo: "Hombre tiene que ser"). Daniela
  (es_AR) es mujer: descartada. Va Piper `es_MX-claude-high` (63 MB, Apache-2.0).
  Receta probada en `ARQUITECTURA.md § Voces`. Medido: 5,7 s de audio en 2,3 s;
  faster-whisper la transcribe bien. En el artifact no anda (CSP no deja bajar
  el modelo): solo githack o el descargable.
- **Exportar cuadro por cuadro**: buscar (`currentTime =`) cada cuadro cuesta
  ~150 ms; dejar el `<video>` reproducir hasta que `requestVideoFrameCallback`
  muestra el cuadro pedido y pausar baja a 17-50 ms. 12 s de video 1080×1920:
  70 s → 46 s en el Chromium sin GPU de acá (que además codifica VP9 por
  software: no tiene H.264 ni AAC; un Chrome normal usa H.264/AAC).
- **Pico de audio**: con el compresor solo llegaba a 0,0 dB; con ganancia 0,85
  después queda en −0,8 dB.
- **Celular**: sin `<meta name="viewport">` propio, abierto con file:// o
  githack se arma a 980 px (la vista de escritorio). El artifact lo agrega solo,
  el resto no.
- **Celular**: el inspector como hoja de abajo tapaba la línea de tiempo apenas
  se elegía un clip; ahora se abre con "Editar" (los gráficos nuevos sí lo abren).
- Subtítulos: los tiempos de las palabras se guardan **relativos al bloque**
  (si se mueve el bloque, el karaoke sigue).
- Prueba sin cabeza: `scratchpad/ep/p2.mjs` (importa un WebM, viste, voz,
  música, exporta y baja el MP4); `galeria.mjs` dibuja las 20 plantillas en 9:16
  y 16:9. Los videos de prueba de terceros quedan fuera del repo.
- **APK** (14/10, lo pidió: "Y si me das el APK mejor"): `estudio-papuchon/android/`,
  sin Gradle: aapt2 + javac `--release 8` + d8 + zipalign + apksigner
  (`armar.sh`). El d8 de build-tools **34** se cae con un NullPointerException
  interno en una clase anónima; el de la **35** anda. El editor se sirve desde
  los assets con `https://appassets.androidplatform.net/` interceptado en
  `shouldInterceptRequest` (contexto seguro → WebCodecs e IndexedDB). Guardar y
  compartir van por `window.AndroidPapuchon` en pedazos base64 de 768 KB a
  MediaStore. No hay emulador acá (sin /dev/kvm): la parte web se probó con
  Playwright en ese mismo origen y un puente falso; en un celular real, sin
  probar.
- **Estilo CapCut** (14/10, "está medio cargado… desplazarte con el dedo"): raya
  blanca fija al medio y la línea de tiempo se desliza (scroll nativo ↔
  `Motor.ir`, con una marca para no realimentarse); toque elige, mantener
  apretado 380 ms mueve (touchmove no pasivo con preventDefault), dos dedos
  zoom; sin carriles vacíos ni cabeceras; en el celular la barra de abajo pasa
  a las herramientas del clip y cada una abre solo su parte del inspector.
- **Trampa medida**: mientras un `<video>` busca, `readyState` baja a 1 y
  `loadeddata` no vuelve a llegar: esperarlo colgaba la vista 8 s en negro al
  deslizar. Para buscar alcanza con `readyState >= 1`; y mientras busca se
  sigue dibujando el último cuadro.
- **Recortar y Acortar (30/10, "no tiene para recortar imagen o vídeo")**:
  `js/ui-recorte.js`. El clip guarda `recorte` {x,y,w,h} de 0 a 1 **sobre el
  archivo**, más `giro` y `espejo`; el compositor recorta, gira y espeja en ese
  orden (`geometria`/`pintarGeo`). La ventana muestra la vista ya girada y
  convierte con `aVista`/`aArchivo` (ida y vuelta probada en las 8
  combinaciones). Usa su propio `<video>` y lo suelta al cerrar (decodificador).
  Prueba: video WebM de 4 cuadrantes de color; recortado al rojo da 81/81
  puntos rojos en la vista y 16/16 amarillos al exportar el cuadrante amarillo.
- **Segundo plano (30/10, "no descarga en segundo plano")**: servicio
  `dataSync` + WakeLock + prioridad del renderer (código común en
  `herramientas/android-papuchon/`); el exportador espera el evento `dequeue`
  del codificador en vez de `setTimeout` (con la app atrás se frenan) y usa sus
  propios `<video>` (prefijo "x") para no pelearse con la vista previa. Probado
  con `document.hidden` forzado; en un teléfono, sin comprobar.
- **Trampa**: `index.html` de Estudio no tenía `<meta charset="utf-8">`; servido
  sin charset (python http.server, file://) los .js se leían como Latin-1 y no
  arrancaba nada. El APK y githack mandan utf-8, por eso no se veía.
- **La llave de firma se pierde con el contenedor** (`~/.papuchon/estudio.jks`,
  fuera del repo a propósito): con la nueva, Android no deja actualizar y hay
  que desinstalar (se borra lo guardado en la app). Avisarlo siempre.
- **Arreglado en la 1.2.0**: `onPause` evaluaba `window.Motor && Motor.parar()`,
  pero `Motor` es `const` global y no cuelga de `window` (lo mismo `Tienda`,
  `Efectos`…: en las pruebas, `typeof Tienda`). Ahora es
  `typeof Motor !== "undefined" && Motor.parar()`.
- **Exportar con la app atrás, en un teléfono real: sin comprobar.** Dudas que
  solo se ven ahí: si el WebView frena el GPU del canvas o el `<video>` cuando
  la ventana no se ve (en la prueba sin cabeza, `document.hidden` forzado,
  anda). Si el porcentaje del aviso se queda quieto, mirar eso primero.
- **1.2.0 (2/12, "No descarga, dice error… con la pantalla apagada… agregá
  superposición… al estirar la línea de tiempo es medio molesto… más de 20-25
  funciones como CapCut")**. El error de descarga **no se vio** (no mandó
  captura): se atacó por todos lados y ahora la app lo dice y lo copia.
  - **Trampa**: `canvas.toBlob` puede devolver `null` o no llamar nunca (lienzo
    grande, GPU perdida con la pantalla apagada). En Miniaturas eso terminaba
    en `blob.size` de `null` = "error". `aBlob(cv, tipo, q)` en `base.js` de
    las dos apps: tope de 15 s y, si no, `toDataURL`. Probable causa del error,
    **sin comprobar** en un teléfono.
  - Guardar en Android: Descargas → carpeta del tipo → carpeta de la app, y
    `"error:<motivo de cada intento>"` en vez de un `null` mudo; la página
    reintenta con otro nombre. `Registro` (las dos apps) junta los errores con
    la versión, el Android y el WebView (`AndroidPapuchon.info()`), y la
    `CajaError` tiene "Copiar el error" y "Mandarlo".
  - **Pantalla apagada**: lo único que Android garantiza es la app al frente.
    "Apagar la pantalla" = `FLAG_KEEP_SCREEN_ON` + brillo 0 + capa negra (sola a
    los 20 s sin tocar, o ya con el botón; un toque la prende). Si igual se apaga con el botón: `WebPapuchon`
    miente la visibilidad mientras hay trabajo, el lienzo de exportar va por
    procesador (`lienzoCPU`, `willReadFrequently`) y un vigía avisa "se frenó"
    en el aviso en vez de fallar; al volver (`papuchon-adelante`) sigue, sin
    dibujar cuadros viejos. **En un teléfono, sin comprobar.**
  - Línea de tiempo: manijas **afuera** del clip (26 px), globo con la
    duración, se corre sola contra el borde, imán (12 px / zoom) a la raya y a
    bordes de otros clips. **Trampa de la prueba**: un clip de video no se
    estira más que su archivo, ni empieza antes del segundo 0 del archivo
    (`desde = 0`): la prueba esperaba más y era la app la que tenía razón.
  - Funciones nuevas: `js/efectos.js` (filtros con intensidad, ajustes,
    mezclas, máscaras, croma, animaciones, fotogramas clave con smoothstep,
    14 efectos de pista), `js/ui-mas.js` (inspector, paneles), `js/respaldo.js`
    (ZIP sin comprimir con CRC32 propio; restaurar suma, no borra). Máscara y
    croma se dibujan en una capa por procesador. Invertir: el audio usa
    `Medios.audioBufferReverso`, el video busca cuadro a cuadro.
  - Pruebas sin cabeza con un `AndroidPapuchon` falso (`addInitScript`) en
    `scratchpad/prueba/`: `ep-capcut.cjs` (28 OK), `ep-linea.cjs` (14 OK:
    manijas, imán, exportar 480p a 24 cuadros, guardar al 2.º intento, error
    copiado), `mini2.cjs` (12 OK). Video de prueba: 4 cuadrantes de color.
  - **La llave de firma se perdió otra vez** (contenedor nuevo): la 1.2.0 se
    firmó con otra y hay que desinstalar la 1.1.0. Desde la 1.2.0 está la copia
    de seguridad (Inicio → Guardar copia de todo) para la próxima vez.

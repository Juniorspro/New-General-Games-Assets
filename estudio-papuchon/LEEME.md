# Estudio Papuchón

Editor de video en el navegador para **Noticias El Papuchón**. Metés tus videos,
les ponés encima los gráficos del canal y sacás un MP4 listo para TikTok.

Abrilo acá: https://raw.githack.com/juniorspro/new-general-games-assets/claude/papa-del-patron-3cpe64/estudio-papuchon/index.html

## Qué hace

- **Tus videos, fotos y audios**: se importan (o se sueltan encima) y quedan
  guardados en el navegador. No se sube nada a ningún lado.
- **Línea de tiempo**: cortar (S), recortar desde los bordes, mover, duplicar,
  deshacer. Pistas de video, encima (recuadros), gráficos, subtítulos, voz,
  música y efectos.
- **Recortar** un video o una foto, como en CapCut: recuadro con esquinas,
  proporción libre, como el video, como el recuadro, 9:16, 16:9, 1:1 o 4:5;
  girar de a 90° y espejo. Se ve en la vista previa y sale igual al exportar.
- **Acortar**: dónde empieza y termina el clip (deslizadores) o "cortar el
  principio/final acá", en la raya.
- **Gráficos del canal** (20, dibujados por código, se animan solos): mosca con
  el logo y EN VIVO, marca de agua, intro, cierre "seguinos", zócalos (último
  momento, noche, persona), ticker, placa de último momento, sellos (EXCLUSIVO,
  FALSO, URGENTE…), titular con palabra resaltada, cita, ubicación, fecha,
  fuente, barra de progreso, cortina, círculo y flecha, texto libre.
- **Vestir con el canal**: un botón pone intro, mosca, zócalo, ticker, barra de
  progreso y cierre ajustados a lo que dura el video.
- **Voz de locutor (hombre)** generada en el navegador a partir de un guion,
  con tres tonos y velocidad. Crea los subtítulos palabra por palabra. La
  primera vez baja el modelo (63 MB); después anda sin internet.
- **Subtítulos** estilo TikTok (karaoke amarillo, caja, contorno, banda roja),
  de la voz, de un texto pegado o de un archivo SRT.
- **Música y efectos** hechos acá mismo (sin derechos de nadie): cuatro
  cortinas y nueve efectos. La música baja sola cuando habla la voz.
- **Mi marca**: nombre, @usuario, colores y logo propio; cambia todos los gráficos.
- **Modo filmable**: filmás con el celular con la mosca, el zócalo y el ticker
  encima, con apuntador. Lo grabado entra al editor.
- **Exportar**: MP4 1080×1920 (o 720p, o 480p "chica"), a 24, 30 o 60 cuadros,
  cuadro por cuadro, igual a la vista previa. También foto de portada y **solo
  el audio** (WAV).

### Desde la 1.2.0 (estilo CapCut)

- **Superposición**: botón propio en el riel; foto o video encima, con pasar a
  la pista principal y volver.
- **Línea de tiempo más cómoda para estirar**: las manijas están **afuera** del
  clip y miden lo que un dedo (26 px); mientras se estira, un globo dice la
  duración y la línea **se corre sola** al llegar al borde; **imán** que pega
  a la raya y a los bordes de otros clips (botón Imán en la línea, o Ajustes → Pistas);
  carriles de 40 px en el celular.
- **Efectos** (pista propia, 14): temblor, latido, zoom rápido, glitch, RGB,
  VHS, flash, blanco y negro, película, desenfoque, viñeta, destello, confeti,
  espejo. Con intensidad y duración.
- **Filtros** (15, con intensidad) y **Ajustes**: brillo, contraste,
  saturación, temperatura, matiz, viñeta.
- **Animación** de entrada (10), salida (8) y combo (5), para clips y gráficos;
  **fotogramas clave** de posición, tamaño, giro y opacidad (rombos en la línea).
- **Máscaras** (círculo, redondeada, corazón, estrella, degradado, línea),
  **croma** (verde, azul, blanco, negro o el color que se elija), **modos de mezcla** (10),
  **opacidad**, marco con grosor y sombra.
- **Invertir** (reproducir al revés, con el audio), **congelar cuadro**,
  **extraer el audio**, **reemplazar** el archivo, **copiar y pegar estilo**.
- **Efectos de voz**: robot, radio, teléfono, megáfono, eco, cueva.
- **Transiciones** (13) y **movimientos** de cámara (8); **fondo del lienzo**
  desenfocado, de color o degradado.
- **Stickers** (9) y animaciones de texto nuevas.
- **Pistas**: ocultar, silenciar y bloquear cada una.
- **Copia de seguridad**: todos los proyectos y archivos en un ZIP, y
  restaurarla (sirve para reinstalar o cambiar de teléfono).
- **Si algo falla**: caja con el motivo, "Copiar el error" y "Mandarlo";
  queda anotado en Ajustes → Errores.

## Dónde anda qué

| | githack / archivo descargado | vista de claude.ai |
|---|---|---|
| Editar, gráficos, música, exportar | sí | sí (guardar pasa por el botón de descarga) |
| Voz generada | sí | no (no deja bajar el modelo) |
| Cámara y micrófono | sí (githack) | no |

## App de Android (APK)

`android/` tiene la app: un WebView con el editor adentro (letras incluidas, anda
sin internet salvo la voz la primera vez). Guarda los videos en
Descargas/Papuchon y los comparte con el menú de Android. Se arma con
`bash estudio-papuchon/android/armar.sh salida.apk` (baja solo las herramientas de
Android; no hace falta Android Studio). La llave de firma queda en `~/.papuchon/`,
fuera del repo: si se pierde, para instalar una versión nueva hay que
desinstalar la anterior.

**Segundo plano** (desde la 1.1.0): mientras exporta, la app queda en primer
plano para Android (servicio con aviso de progreso y la CPU despierta), así
sigue con la pantalla apagada o en otra app. Al terminar, el video **se
descarga solo** en Descargas/Papuchon con el aviso de "Descarga completa"
(tocándolo se abre). El código de Android que comparten Estudio y Miniaturas
está en `herramientas/android-papuchon/`.

**Pantalla apagada** (desde la 1.2.0): al exportar se puede tocar **"Apagar la
pantalla (sigue trabajando)"**: la pantalla queda negra y sin brillo pero la
app sigue al frente, que es lo único que Android garantiza. Un toque la
prende. Si se apaga de verdad con el botón, la app sigue lo que puede (lienzo
por procesador, WebView que se hace la visible) y, si se frena, avisa en vez
de fallar; al volver, retoma.

**Guardar** (1.2.0): prueba Descargas/Papuchon, después la carpeta del tipo
(Películas, Imágenes, Música) y por último la carpeta de la app; si todo
falla, dice por qué con cada intento y se puede copiar.

## Por dentro

Ver `ARQUITECTURA.md`. Scripts clásicos en `js/`, React 18 + htm sin compilar.
Para armar el archivo de un solo HTML:
`python3 herramientas/descargable/empaquetar.py estudio-papuchon/index.html salida.html`
(desde la raíz del repo).

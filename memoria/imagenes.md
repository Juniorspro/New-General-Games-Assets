# Generar imágenes
Ver también: [rezona](rezona.md).

## Qué usar hoy (22/9/2026)

- **Higgsfield por MCP.** Medido: modelo `gpt_image_2_5`, **1 crédito** por
  imagen de 1024x1024, unos 40 s de punta a punta. Saldo el 22/9: 4.454
  créditos, plan team. **Es otra bolsa: no toca los créditos de Rezona.**
- `get_cost: true` cotiza sin generar. Conviene antes de una tanda.
- Medido el 23/9 en el historial: `gpt_image_2_5` cobró **0,25** por imagen
  (sale como "GPT Image 2.5 Flare"), no 1 como decía la cotización del 22/9;
  sacar el fondo (`remove_background`) cuesta 1 y tarda ~1 minuto en cola.
- Escribe bien texto con tildes: "EL PAPUCHÓN" y "ÚLTIMO MOMENTO" salieron
  perfectos en las dos variantes del logo.
- El saldo es de un **plan team**: otros gastan de la misma bolsa. El 22/9 entre
  las 16:38 y las 16:44 (hora argentina) se fueron ~306 créditos en 3D Rigging,
  Tripo Image to 3D y Nano Banana que no fueron de esta sesión. Si el saldo no
  cierra, mirar `transactions` antes de sacar conclusiones.
- Rezona está caído para generar (ver [rezona](rezona.md)). No insistir sin
  antes leer esa nota.

## Pixel art: el render no es pixel art

- Medido: un render de "pixel art" de 1024px trajo **34.387 colores únicos**.
  Es un dibujo que *parece* pixel art. Para un juego no sirve: no se paletiza,
  no escala limpio y pesa casi 1 MB.
- **No hay cuadrícula global.** Los bordes vienen en bandas de 1-2 px por
  antialiasing, y las distancias más repetidas entre bordes caen en 9-13 px,
  que no dividen 1024.
- **Dos formas de "medir la grilla" que NO funcionan**, para no volver a
  probarlas: el error medio por celda **crece siempre** (13, 23, 36, 53 para
  lados de 8, 16, 32 y 64), porque una celda sobre un borde tiene varianza alta
  aunque la grilla sea la correcta; y barrer n de 48 a 96 buscando el mínimo
  **baja monótono**, así que el "mejor" es siempre el último del rango.
- Conclusión: **el tamaño del sprite es una decisión, no una medición.** 64x64
  va bien: divide 1024 exacto y el dibujo ocupa ~80 píxeles de ancho.

## Cómo se convierte bien

- El color de cada celda es el **más frecuente**, no el promedio: promediando,
  el contorno oscuro se mezcla con el relleno y la silueta queda con halo.
- Paleta con `MAXCOVERAGE` de Pillow, no la de fábrica: los ojos y la nariz son
  cuatro píxeles y el método por defecto se los come.
- La vista ampliada va con `Image.NEAREST`. Cualquier otro filtro lo suaviza y
  arruina lo que se acaba de ganar.
- Pillow **no viene** en la máquina: `pip install pillow`.
- (sin comprobar) El conversor quedó escrito en el scratchpad de la sesión del
  22/9 y **no se commiteó**, así que se perdió con el contenedor. Si hace falta
  otra vez, se reescribe con lo de arriba.

## Voz (23/9/2026)

- Higgsfield `seed_audio` hace voz en castellano con las voces preset en
  inglés: la mejor para un gaucho fue **Barrett**
  (`d603a8cd-3fe1-55e0-9245-617a2589131e`), Whisper la da como español al 96%.
  **0,1 crédito por frase.** Viene con silencio de sobra: recortar con
  `silenceremove` y apurar un 8% (`atempo=1.08`).
- Sus modelos de **música y efectos no se pueden usar sueltos** (solo dentro de
  su generador de juegos): para eso no hay Higgsfield.
- Ojo con `jobs_wait`: los ids son los que devuelve `generate_audio_batch`, no
  otros (si no, "Generation not found").

## Miniaturas: motores de imagen desde una página (20/10/2026)

App en `miniaturas/`. Lo medido ese día, desde el navegador (todos con CORS):

- **Rezona por API**: imagen 16:9 (`size: "1280x720"`, sale 1376×768) en **46 s**,
  costó ~81 (había otros gastando). Muy buena. **Su CORS solo acepta `*.rezona.ai`**
  (comodín: cualquier subdominio): desde githack o la app no se puede llamar
  desde la página. En el APK lo hace Java. La URL pública `/pv/…` tampoco manda
  CORS: el APK la sirve desde su propio origen (`/rz-pv/…`). Proyecto de la app:
  `McbMhHEtLH` (id 10253704), queda creado.
- **Login por dispositivo** de Rezona: el link vence a los **600 s**. Se pierde si
  la persona no lo ve a tiempo: mejor que la app tenga su propio botón de conectar.
- **AI Horde** anónimo (`apikey: 0000000000`): gratis y sin límite, pero el tope
  de tamaño **cambia con la demanda** (vi 1024×1024, 760×760 y 642×642 el mismo
  día; el mensaje dice "requests over WxH"). Deliberate 768×448 tardó 29 s;
  con SDXL o modelos con cola, más de 6–18 minutos. `dry_run: true` cotiza sin
  encolar. Desde Python, Cloudflare corta con **error 1010** si no se manda un
  User-Agent de navegador.
- **Pollinations** sin llave: **1 imagen cada 45 s por IP** (402 `FREE_LIMIT` con
  los segundos que faltan); modelo `sana`, 1024×576 máx., **pone su marca** abajo
  a la derecha aunque se pida `nologo`. Texto (`text.pollinations.ai`): 1 cada
  30 s, ~20 s de demora; con curl anda, pero al Chromium sin cabeza lo frena con
  403 (Cloudflare): en el teléfono, sin comprobar.
- **Hugging Face Spaces** (Gradio, `/gradio_api/call/infer`): cuota ZeroGPU por IP;
  desde esta máquina, 0 s ("exceeded your ZeroGPU quota"). En un teléfono, sin
  comprobar.
- Recorte de persona: MediaPipe `selfie_multiclass_256x256` (16 MB de
  storage.googleapis.com, que el artifact de claude.ai bloquea). Sumar solo las
  máscaras 1–4 y quedarse con las manchas con cara: la 5 ("otros") se llevaba el
  auto en llamas del fondo.
- Las páginas abiertas con file:// sin `<meta charset="utf-8">` rompen los .js con
  acentos ("Invalid or unexpected token"): ponerlo siempre.
- **Rezona para el papá (20/10)**: el usuario aprobó una llave aparte para la app
  (`~/.papuchon/rezona-miniaturas.json`, fuera del repo) y pidió **uso ilimitado**
  ("nono uso ilimitado nomás"): `TOPE_REZONA` vale 0 por defecto. La llave va en el
  APK con XOR (no aparece con `grep rz_live`); el APK no se publica. Se revoca en
  rezona.ai/api-keys sin tocar la llave principal.
- **Recortar en Miniaturas (30/10, "no tiene para recortar imagen o vídeo")**:
  `js/recortador.js` (ventanas por `pedirModal(tipo)` → promesa). Foto **o
  video** → cuadro → recorte (con "Usar entera") → persona. El giro y el espejo
  se aplican a la vista y el recuadro se marca sobre ella: así se ve lo que sale.
  Fondo y persona guardan la original (`base`) y el `corte`, para volver a
  recortar. **Trampa**: el APK abría el selector solo con `image/*` fijo en
  Java: los videos no aparecían. Ahora lee `getAcceptTypes()`.
- **Trampa del recuadro**: el canvas medía `clientWidth` del marco (que tiene
  6 px de relleno) y `max-width: 100%` lo achataba (326×190 en vez de 16:9).
  Restar el relleno. Lo agarró la prueba de proporciones, no la vista.
- **Rezona (30/10)**: el contenedor nuevo perdió la llave; dos links de
  dispositivo vencieron sin aprobar (duran 600 s). El APK 1.1.0 sale sin llave:
  se conecta desde Motores. Para meterla adentro hace falta que el usuario
  apruebe en el momento.
- **Miniaturas 1.2.0 (2/12, "No descarga, dice error… agregá superposición")**:
  el "error" al guardar seguramente era `toBlob` devolviendo `null` (ver
  [video](video.md) § Estudio, 1.2.0: `aBlob`, `lienzoCPU`, guardar con
  relevo, `Registro`); **sin comprobar** en el teléfono, no mandó captura.
  Superposición = elemento `imagen` en `c.elementos` (foto o cuadro de video,
  recortada, con o sin fondo, forma, borde, sombra); `Diseno.aplicar` la
  conserva al cambiar de diseño (antes se borraban los elementos). Las
  imágenes se guardan aparte y se borran con la creación.

# Aura Lite 64

Android 5.1.1 ARM64 en un único HTML, con escritorio, teclado, notas, calculadora, dibujo, archivos, audio y un instalador de APK. Android corre dentro de una máquina virtual WebAssembly en tu navegador. Las apps y el disco de datos se quedan en el dispositivo.

**[Descargar el HTML ligero en ZIP](https://github.com/Juniorspro/New-General-Games-Assets/raw/refs/heads/aura-lite/Aura-Lite-64.zip)** · **[Descargar el ZIP sin conexión](https://github.com/Juniorspro/New-General-Games-Assets/raw/refs/heads/aura-lite/Aura-Lite-64-Offline.zip)** · [Sumas SHA-256](SHA256SUMS)

![Escritorio de Aura en Full HD con la barra de instalación y guardado](docs/Escritorio.png)

[Probar en el navegador](https://rawcdn.githack.com/Juniorspro/New-General-Games-Assets/01c13dc7a4c5bfaf7dc9bebf18ce80fe325bd8b4/Aura-Lite-64.html) · Elegí **Open the page** en el aviso de GitHack. El enlace usa un servicio externo con publicidad y una sola CPU virtual. Para pruebas con tus propios APK, usá el archivo local.

## Qué descargar

| Opción | Descarga | Cuándo conviene |
| --- | ---: | --- |
| HTML ligero | 167 kB | Carga unos 57,7 MB la primera vez y pide otros bloques cuando hacen falta. |
| HTML ligero con descarga completa | 90,6 MB de bloques | Seleccioná Ajustes → Descarga → Completa antes de iniciar. Guardá el HTML en tu dispositivo. |
| ZIP sin conexión | 92,0 MB | Extraé el archivo y usá el HTML de 121,0 MB. Ya contiene el sistema entero. |

El [HTML ligero suelto](Aura-Lite-64.html) también se puede guardar desde GitHub. Si ves código en lugar de una descarga, usá el ZIP. Los tamaños están en unidades decimales. El HTML sin conexión ocupa algo más porque incorpora los bloques como texto Base64. Las dos versiones usan la misma imagen del sistema. La carpeta de fuentes se descarga por separado si querés reconstruirlo.

## Cómo arrancar

1. Abrí el HTML en Chrome o Edge de escritorio actualizado con **WebAssembly JSPI**. Para usar varios núcleos, seguí las instrucciones de abajo.
2. En Ajustes, elegí resolución automática o seleccioná 1280 × 720, 1600 × 900 o 1920 × 1080. El perfil inicial usa WebGL turbo, 1088 MiB y hasta dos CPU virtuales. Tu navegador necesita memoria adicional.
3. Tocá **Iniciar Android**. En el modo ligero, **Ver bloques** muestra la carga paralela. El gestor usa hasta seis conexiones, comprueba SHA-256 y retoma las descargas parciales cuando el servidor admite rangos.
4. Usá **Instalar APK** o arrastrá un archivo. Después, entrá en **Apps**. La revisión inicial muestra la arquitectura y los requisitos que puede leer. Android comprueba la firma al instalar.

### Modo de varios núcleos

Desde la carpeta del archivo, ejecutá uno de estos comandos con Python 3. No hace falta instalar paquetes de Python.

| Archivo | Linux o macOS | Windows |
| --- | --- | --- |
| Ligero | `python3 -x Aura-Lite-64.html` | `py -3 -x Aura-Lite-64.html` |
| Sin conexión | `python3 -x Aura-Lite-64-Offline.html` | `py -3 -x Aura-Lite-64-Offline.html` |

Abrí **http://127.0.0.1:8722/**. El servidor incluido sirve ese HTML únicamente en tu equipo. Mantené la terminal abierta mientras usás Aura. Cuando termines, apagá Android y presioná Ctrl+C. El modo de archivo directo suele usar una CPU. Para un alojamiento HTTPS propio, habilitá `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: require-corp` si querés usar dos o cuatro CPU virtuales.

## Qué APK funciona

- Un archivo `.apk` individual, de hasta 384 MiB, con firma v1 y `minSdkVersion` de hasta 22. Elegí la edición **arm64-v8a** o una aplicación sin bibliotecas nativas.
- La instalación rápida reduce el trabajo de compilación. La opción **Optimizar ejecución** dedica más tiempo a instalar y puede acelerar el uso posterior.
- Las bibliotecas exclusivamente x86_64, x86 o ARM de 32 bits requieren otro sistema. Los archivos XAPK, APKS y paquetes divididos necesitan una versión universal en un solo APK.
- La compatibilidad con OpenGL ES 2.0 es experimental. WebGL compatible ofrece una segunda ruta de presentación. Android funciona sin red, servicios de Google ni WebView. Una aplicación que exija estas funciones o una versión posterior puede fallar.
- **Usá únicamente APK de confianza.** Android 5.1.1 es antiguo y funciona con SELinux en modo permisivo. Esta edición está pensada para pruebas. Evitá iniciar sesión, introducir contraseñas o guardar datos sensibles.

## Guardado y controles

La barra ofrece Atrás, Inicio, Recientes, instalación, sonido, pantalla completa, estadísticas, guardado y apagado. Se admiten ratón, teclado y hasta cinco puntos táctiles según el navegador y dispositivo. Para cambiar de orientación, girá el dispositivo. Si la app exige otra orientación, Aura conserva su proporción.

**Guardar y seguir** escribe el disco local. **Suspender y salir** guarda además la memoria comprimida para volver a la misma pantalla. Cerrá las apps 3D antes de suspender. Para cambiar la resolución o los núcleos, apagá Android y volvé a iniciarlo.

Usá el mismo navegador, perfil y origen para recuperar tus datos. Abrir desde un archivo, desde localhost o desde un sitio web puede dar acceso a discos distintos. Una sesión temporal pierde los cambios al salir. El navegador puede eliminar datos locales al borrar el almacenamiento del sitio o si le falta espacio.

## Rendimiento y verificación

El medidor separa los cuadros enviados por Android de los dibujados por el navegador. Los 240 o 300 Hz configurables son un objetivo de refresco virtual. Los FPS visibles dependen del hardware, la pantalla, el navegador y la app.

La prueba de la distribución completa en Chromium de escritorio descargó y verificó los 128 bloques de GitHub. Con dos CPU virtuales y 1920 × 1080 llegó al escritorio en 45,6 s. Reanudó desde el disco local en 4,9 s con la red desconectada. El equipo de prueba usaba un navegador sin ventana y gráficos de software. Los tiempos no predicen el rendimiento de un celular concreto.

[Créditos y licencias](legal/README.md) · [Instrucciones para compilar y verificar los bloques](BUILD.md) · [Fuentes](sources)

Aura es una adaptación independiente basada en AOSP, Linux, unkernel y Wasmdroid. Esta rama contiene el sistema, Aura y los materiales para reproducir la compilación.

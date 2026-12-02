"use strict";
// ════════════════════════════════════════════════════════════════════════
// Estudio Papuchón — base: constantes, la marca por defecto, utilidades y
// qué puede hacer el navegador en el que corre (githack, artifact o archivo).
// ════════════════════════════════════════════════════════════════════════
const EP = {
  VERSION: "1.2.0",
  FORMATOS: {
    "9:16": { id: "9:16", nombre: "Vertical", detalle: "TikTok, Reels, Shorts", ancho: 1080, alto: 1920 },
    "16:9": { id: "16:9", nombre: "Horizontal", detalle: "YouTube", ancho: 1920, alto: 1080 },
    "1:1": { id: "1:1", nombre: "Cuadrado", detalle: "Feed", ancho: 1080, alto: 1080 },
    "4:5": { id: "4:5", nombre: "Retrato", detalle: "Instagram", ancho: 1080, alto: 1350 },
  },
  FPS: 30,
  // Lo que tapa la app de TikTok en 9:16 (medido, memoria/video.md).
  SEGURA_916: { arriba: 180, abajo: 1570, derecha: 940, subsY: [1424, 1562] },
  MARCA: {
    nombre: "Noticias El Papuchón", usuario: "@elpapuchon", firma: "",
    rojo: "#E01B24", rojoOscuro: "#9E0E14", amarillo: "#FFC21A", naranja: "#FF7A00",
    blanco: "#FFFFFF", negro: "#0B0B0D", gris: "#1C1C21",
    logoActivo: "logo-papuchon",
  },
};

function id(prefijo = "x") { return prefijo + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
function suave(a, b, t) { const x = clamp((t - a) / (b - a || 1e-6), 0, 1); return x * x * (3 - 2 * x); }
const facil = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
function rebote(t) { t = clamp(t, 0, 1); const c = 1.70158, d = c + 1; return 1 + d * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
function fmtTiempo(s, decimas = false) {
  s = Math.max(0, s || 0); const m = Math.floor(s / 60), r = s - m * 60;
  return m + ":" + (decimas ? r.toFixed(1).padStart(4, "0") : String(Math.floor(r)).padStart(2, "0"));
}
function leerLS(k, d) { try { const v = localStorage.getItem("ep:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function guardarLS(k, v) { try { localStorage.setItem("ep:" + k, JSON.stringify(v)); } catch (e) { /* modo privado: no pasa nada */ } }
function demorar(fn, ms) { let t = 0; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function copia(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
// Color "marca.rojo" → el de la marca vigente; un #hex pasa igual.
function color(c, marca) { if (typeof c === "string" && c.startsWith("marca.")) return (marca || EP.MARCA)[c.slice(6)] || "#fff"; return c || "#fff"; }

const Plataforma = (() => {
  // Dentro de claude.ai la página tiene window.claude.use; ahí la CSP no deja bajar
  // modelos ni usar cámara o micrófono, y descargar pasa por la capacidad "downloads".
  const artifact = !!(window.claude && typeof window.claude.use === "function");
  const tactil = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  // Dentro de la app de Android (android/): guardar y compartir pasan por Java.
  const android = typeof window.AndroidPapuchon === "object" && window.AndroidPapuchon !== null;
  // Adentro de la app de Android, guardar y compartir pasan por Java en pedazos base64.
  // Java prueba Descargas, la carpeta del tipo de archivo y la de la app; si algo falla, borra
  // lo que quedó a medias y devuelve el motivo, que se muestra y se puede copiar.
  async function aAndroid(blob, nombre, compartir) {
    const A = window.AndroidPapuchon, h = String(A.abrir(nombre, blob.type || "application/octet-stream") || "");
    if (!h || h.startsWith("error")) throw new Error("Android no dejó crear el archivo: " + h.replace(/^error:/, ""));
    try {
      const T = 786432;   // múltiplo de 3: cada pedazo se pasa a base64 sin relleno en el medio
      for (let o = 0; o < blob.size; o += T) {
        const u8 = new Uint8Array(await blob.slice(o, o + T).arrayBuffer()); let s = "";
        for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
        const r = A.escribir(h, btoa(s));
        if (r !== true && r !== "ok") throw new Error("No se pudo escribir el archivo: " + String(r).replace(/^error:/, ""));
      }
      const r = String(A.cerrar(h, !!compartir)); if (r.startsWith("error")) throw new Error("No se pudo terminar el archivo: " + r.replace(/^error:/, ""));
      ultimaCarpeta = r === "true" || r === "false" ? "" : r;
      return "guardado";
    } catch (e) { try { if (A.cancelar) A.cancelar(h); } catch (x) { /* app vieja */ } throw e; }
  }
  let ultimaCarpeta = "";
  // Un segundo intento con otro nombre (si el primero chocó con algo), y cada falla queda anotada.
  async function aAndroidConReintento(blob, nombre, compartir) {
    try { return await aAndroid(blob, nombre, compartir); }
    catch (e) {
      Registro.anotar("guardar " + nombre, e, Math.round(blob.size / 1024) + " KB, " + (blob.type || "sin tipo"));
      await esperar(500);
      try { return await aAndroid(blob, nombre.replace(/(\.\w+)$/, "-" + Date.now().toString(36).slice(-4) + "$1"), compartir); }
      catch (e2) { Registro.anotar("guardar (2º intento)", e2); throw e2; }
    }
  }
  function pantalla(modo) { if (android && typeof window.AndroidPapuchon.pantalla === "function") try { window.AndroidPapuchon.pantalla(modo); } catch (e) { /* app vieja */ } }
  const caps = {};
  function capacidad(n) {
    if (!artifact) return Promise.resolve(null);
    if (!caps[n]) caps[n] = Promise.race([window.claude.use(n).catch(() => null), esperar(10000).then(() => null)]);
    return caps[n];
  }
  let ia = false;
  capacidad("sample").then((s) => { ia = !!s; });
  function puede(cosa) {
    switch (cosa) {
      case "camara": case "microfono": return !artifact && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      case "vozNeural": return !artifact && typeof WebAssembly === "object";
      case "compartir": if (android) return !!window.AndroidPapuchon.puedeCompartir(); try { return !artifact && !!navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.mp4", { type: "video/mp4" })] }); } catch (e) { return false; }
      case "ia": return ia;
      case "webcodecs": return typeof VideoEncoder !== "undefined" && typeof AudioEncoder !== "undefined";
      default: return true;
    }
  }
  async function guardarArchivo(blob, nombre) {
    if (android) return aAndroidConReintento(blob, nombre, false);
    if (artifact) {
      const d = await capacidad("downloads");
      if (!d) throw new Error("Desde acá no se puede descargar. Abrí el editor desde el link de githack.");
      await d.save({ filename: nombre, data: blob }); return "guardado";
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); return "descargado";
  }
  async function compartir(blob, nombre, texto) {
    if (android) return aAndroidConReintento(blob, nombre, true);
    const f = new File([blob], nombre, { type: blob.type });
    await navigator.share({ files: [f], title: nombre, text: texto || "" });
  }
  // Trabajo largo (exportar): en Android, servicio con aviso de progreso que sigue con la app
  // atrás o la pantalla apagada; en el navegador, se pide que la pantalla no se apague.
  let bloqueo = null;
  function trabajo(estado, titulo, texto = "", avance = -1) {
    if (android && typeof window.AndroidPapuchon.trabajo === "function") { try { window.AndroidPapuchon.trabajo(estado, titulo, texto, Math.round(avance)); } catch (e) { /* app vieja */ } return; }
    if (estado === "inicio" && navigator.wakeLock && !bloqueo) navigator.wakeLock.request("screen").then((w) => { bloqueo = w; }).catch(() => {});
    if ((estado === "fin" || estado === "error") && bloqueo) { bloqueo.release().catch(() => {}); bloqueo = null; }
  }
  return { artifact, android, tactil, capacidad, puede, guardarArchivo, compartir, trabajo, pantalla, get ultimaCarpeta() { return ultimaCarpeta; } };
})();
// ── Registro de errores: los últimos, con lo justo para saber qué pasó. Se copian para mandarlos.
const Registro = (() => {
  let lista = leerLS("errores", []);
  function anotar(donde, e, extra) {
    if (e && e.name === "AbortError") return "cancelado";
    const msj = e && typeof e === "object" ? (e.name && e.name !== "Error" ? e.name + ": " : "") + (e.message || "") : String(e);
    const pila = e && e.stack ? String(e.stack).split("\n").slice(1, 4).map((x) => x.trim()).join(" | ") : "";
    lista = [...lista, { cuando: new Date().toISOString().slice(0, 19).replace("T", " "), donde, msj: msj.slice(0, 400), pila: pila.slice(0, 300), extra: extra ? String(extra).slice(0, 300) : "" }].slice(-15);
    guardarLS("errores", lista);
    return msj;
  }
  function texto() {
    let info = navigator.userAgent;
    try { if (window.AndroidPapuchon && window.AndroidPapuchon.info) info = window.AndroidPapuchon.info(); } catch (e) { /* app vieja */ }
    const l = lista.slice(-6).reverse().map((x) => `[${x.cuando}] ${x.donde}: ${x.msj}${x.extra ? " · " + x.extra : ""}${x.pila ? " · " + x.pila : ""}`);
    return [`Estudio Papuchón ${EP.VERSION} · ${info}`, ...(l.length ? l : ["(sin errores anotados)"])].join("\n");
  }
  async function copiar() {
    const t = texto();
    try { if (window.AndroidPapuchon && window.AndroidPapuchon.copiar) { window.AndroidPapuchon.copiar(t); return true; } } catch (e) { /* app vieja */ }
    try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; }
  }
  addEventListener("error", (ev) => { if (ev.error) anotar("página", ev.error); });
  addEventListener("unhandledrejection", (ev) => anotar("promesa", ev.reason || "sin motivo"));
  return { anotar, texto, copiar, get lista() { return lista; }, borrar() { lista = []; guardarLS("errores", lista); } };
})();

// Canvas que se dibuja con el procesador y no con la placa de video: con la pantalla apagada
// Android frena la placa del WebView, y un canvas común se queda a mitad (toBlob no vuelve más).
function lienzoCPU(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return { c, g: c.getContext("2d", { willReadFrequently: true }) }; }
// toBlob que no se cuelga: si no vuelve en `ms` o vuelve vacío, sale por toDataURL (sincrónico).
function aBlob(cv, tipo = "image/jpeg", q = 0.92, ms = 15000) {
  return new Promise((ok) => {
    let listo = false;
    const plan = () => {
      if (listo) return; listo = true;
      try { const u = cv.toDataURL(tipo, q), b = atob(u.slice(u.indexOf(",") + 1)), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); ok(a.length ? new Blob([a], { type: tipo }) : null); } catch (e) { ok(null); }
    };
    const t = setTimeout(plan, ms);
    try { cv.toBlob((b) => { if (listo) return; clearTimeout(t); if (b && b.size) { listo = true; ok(b); } else plan(); }, tipo, q); } catch (e) { clearTimeout(t); plan(); }
  });
}
// Dónde quedó un archivo guardado por la app de Android, dicho en castellano.
function carpetaLinda(r) {
  const s = String(r || "");
  if (s.startsWith("Android/data")) return "la carpeta de la app (" + s + ")";
  return s.replace(/^Download/, "Descargas").replace(/^Movies/, "Películas").replace(/^Pictures/, "Imágenes").replace(/^Music/, "Música") || "Descargas/Papuchon";
}


"use strict";
// ════════════════════════════════════════════════════════════════════════
// Miniaturas Papuchón — base: formatos, utilidades, dónde corre (web, app
// de Android o claude.ai) y el guardado en IndexedDB.
// ════════════════════════════════════════════════════════════════════════
const MP = {
  VERSION: "1.2.0",
  // Tamaños finales de cada red (lo que se exporta).
  FORMATOS: {
    youtube: { id: "youtube", nombre: "YouTube", detalle: "1280×720", ancho: 1280, alto: 720 },
    vertical: { id: "vertical", nombre: "Shorts · TikTok · Reels", detalle: "1080×1920", ancho: 1080, alto: 1920 },
    cuadrado: { id: "cuadrado", nombre: "Instagram", detalle: "1080×1080", ancho: 1080, alto: 1080 },
    retrato: { id: "retrato", nombre: "Instagram vertical", detalle: "1080×1350", ancho: 1080, alto: 1350 },
    portada: { id: "portada", nombre: "Portada de canal", detalle: "2560×1440", ancho: 2560, alto: 1440 },
  },
  MARCA: { nombre: "Noticias El Papuchón", rojo: "#E01B24", rojoOscuro: "#9E0E14", amarillo: "#FFC21A", naranja: "#FF7A00" },
};

function id(prefijo = "x") { return prefijo + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const esperar = (ms, senal) => new Promise((ok, mal) => {
  const t = setTimeout(ok, ms);
  if (senal) senal.addEventListener("abort", () => { clearTimeout(t); mal(new DOMException("cancelado", "AbortError")); }, { once: true });
});
function copia(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function leerLS(k, d) { try { const v = localStorage.getItem("mp:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function guardarLS(k, v) { try { localStorage.setItem("mp:" + k, JSON.stringify(v)); } catch (e) { /* modo privado */ } }
// Número pseudoazaroso repetible (para que el mismo pedido dé el mismo fondo local).
function azar(semilla) { let s = semilla >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const semillaNueva = () => Math.floor(Math.random() * 2147483647);
function cargarImagen(src) {
  return new Promise((ok, mal) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => ok(im); im.onerror = () => mal(new Error("no se pudo abrir la imagen")); im.src = src; });
}
async function blobAImagen(blob) { const u = URL.createObjectURL(blob); try { const im = await cargarImagen(u); im._url = u; return im; } catch (e) { URL.revokeObjectURL(u); throw e; } }

const Plataforma = (() => {
  const artifact = !!(window.claude && typeof window.claude.use === "function");
  const android = typeof window.AndroidPapuchon === "object" && window.AndroidPapuchon !== null;
  let caps = {};
  function capacidad(n) {
    if (!artifact) return Promise.resolve(null);
    if (!caps[n]) caps[n] = Promise.race([window.claude.use(n).catch(() => null), esperar(10000).then(() => null)]);
    return caps[n];
  }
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
  async function guardarArchivo(blob, nombre) {
    if (android) return aAndroidConReintento(blob, nombre, false);
    if (artifact) {
      const d = await capacidad("downloads");
      if (!d) throw new Error("Desde acá no se puede descargar. Abrí la app desde el link de githack.");
      await d.save({ filename: nombre, data: blob }); return "guardado";
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); return "descargado";
  }
  function puedeCompartir() {
    if (android) return !!window.AndroidPapuchon.puedeCompartir();
    try { return !artifact && !!navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] }); } catch (e) { return false; }
  }
  async function compartir(blob, nombre) {
    if (android) return aAndroidConReintento(blob, nombre, true);
    await navigator.share({ files: [new File([blob], nombre, { type: blob.type })], title: nombre });
  }
  // Rezona solo anda desde la app: su API no acepta pedidos de páginas que no sean de rezona.ai,
  // y la llave vive en Java (nunca pasa por la página).
  const conRezona = android && typeof window.AndroidPapuchon.rezonaDisponible === "function";
  // Trabajo largo (crear): en Android, servicio con aviso de progreso que sigue aunque se salga
  // de la app o se apague la pantalla; en el navegador, se pide que la pantalla no se apague.
  let bloqueo = null;
  function trabajo(estado, titulo, texto = "", avance = -1) {
    if (android && typeof window.AndroidPapuchon.trabajo === "function") { try { window.AndroidPapuchon.trabajo(estado, titulo, texto, Math.round(avance)); } catch (e) { /* app vieja */ } return; }
    if (estado === "inicio" && navigator.wakeLock && !bloqueo) navigator.wakeLock.request("screen").then((w) => { bloqueo = w; }).catch(() => {});
    if ((estado === "fin" || estado === "error") && bloqueo) { bloqueo.release().catch(() => {}); bloqueo = null; }
  }
  return {
    artifact, android, conRezona, capacidad, guardarArchivo, puedeCompartir, compartir, trabajo, pantalla,
    get rezona() { return conRezona && !!window.AndroidPapuchon.rezonaDisponible(); }, get ultimaCarpeta() { return ultimaCarpeta; },
  };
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
    return [`Miniaturas ${MP.VERSION} · ${info}`, ...(l.length ? l : ["(sin errores anotados)"])].join("\n");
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


// ── Guardado: IndexedDB (las imágenes pesan; localStorage no alcanza). En memoria si no se puede.
const Almacen = (() => {
  const STORES = ["creaciones", "imagenes", "config"];
  const mem = Object.fromEntries(STORES.map((s) => [s, new Map()]));
  let db = null;
  const abierto = new Promise((ok) => {
    try {
      const r = indexedDB.open("miniaturas-papuchon", 1);
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
      r.onsuccess = () => { db = r.result; ok(); }; r.onerror = r.onblocked = () => ok();
    } catch (e) { ok(); }
  });
  async function op(store, modo, fn) {
    await abierto; if (!db) return fn(null, mem[store]);
    return new Promise((ok, mal) => {
      const tx = db.transaction(store, modo), s = tx.objectStore(store); let res; const r = fn(s);
      if (r) r.onsuccess = () => { res = r.result; };
      tx.oncomplete = () => ok(res); tx.onerror = tx.onabort = () => mal(tx.error || new Error("No se pudo guardar"));
    });
  }
  const leer = (st, k) => op(st, "readonly", (s, m) => (s ? s.get(k) : m.get(k)));
  const poner = (st, k, v) => op(st, "readwrite", (s, m) => (s ? s.put(v, k) : m.set(k, v)));
  const sacar = (st, k) => op(st, "readwrite", (s, m) => (s ? s.delete(k) : m.delete(k)));
  const todos = (st) => op(st, "readonly", (s, m) => (s ? s.getAll() : [...m.values()]));
  return {
    guardarImagen: (k, blob) => poner("imagenes", k, blob), imagen: (k) => leer("imagenes", k), borrarImagen: (k) => sacar("imagenes", k),
    guardarCreacion: (c) => poner("creaciones", c.id, c), creacion: (k) => leer("creaciones", k), borrarCreacion: (k) => sacar("creaciones", k),
    creaciones: async () => (await todos("creaciones")).sort((a, b) => b.editada - a.editada),
    config: async (k, d) => { const v = await leer("config", k); return v === undefined ? d : v; }, guardarConfig: (k, v) => poner("config", k, v),
  };
})();

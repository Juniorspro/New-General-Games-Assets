"use strict";
// ════════════════════════════════════════════════════════════════════════
// Compositor: dibuja un cuadro del proyecto en un canvas. Lo usan la vista
// previa y la exportación, así lo que ves es lo que sale.
// Orden: pista de video (con su transición) → encima → gráficos → subtítulos.
// Las coordenadas son las del proyecto (1080×1920 en vertical); la vista
// previa achica con setTransform.
// ════════════════════════════════════════════════════════════════════════
const Compositor = (() => {
  const TRANSICIONES = {
    ninguna: "Corte", fundido: "Fundido", negro: "Por negro", flash: "Flash blanco",
    deslizar: "Deslizar", subir: "Subir", zoom: "Zoom", alejar: "Alejar", girar: "Girar", desenfoque: "Desenfoque",
    barrido: "Barrido", circulo: "Círculo", glitch: "Glitch", papuchon: "Cortina del canal",
  };
  const FILTROS = Efectos.FILTROS;
  const ENCUADRES = { relleno: "Entero con fondo", cubrir: "Llenar pantalla", contener: "Entero con barras" };
  const MOVIMIENTOS = {
    ninguno: "Quieto", acercar: "Acercar lento", alejar: "Alejar lento", zoomRapido: "Zoom rápido", paneoDer: "Paneo a la derecha",
    paneoIzq: "Paneo a la izquierda", subir: "Subir", bajar: "Bajar", girarSuave: "Girar suave",
  };
  const MARCOS = { ninguno: "Sin marco", blanco: "Blanco", rojo: "Rojo", amarillo: "Amarillo", negro: "Negro" };
  const LIENZOS = { desenfoque: "Desenfocado", color: "Color", degradado: "Degradado" };

  // Lienzo chico para el fondo borroso: se dibuja el cuadro a 36 px y se estira.
  const chico = document.createElement("canvas"); chico.width = 36; chico.height = 64;
  const gChico = chico.getContext("2d");

  const ancho = (fu) => fu.videoWidth || fu.width || 16, alto = (fu) => fu.videoHeight || fu.height || 9;
  // Qué fuente (video o imagen) corresponde a un clip y en qué segundo del archivo.
  // `pre` separa los <video> de la exportación de los del editor: si compartían, el editor
  // (al volver a la app, al tocar algo) los movía de lugar en medio de la exportación.
  function clave(pista, indice, pre = "") { return pre + (pista.tipo === "video" ? "v" + (indice % 2) : pista.id); }
  function tiempoFuente(c, t) {
    const v = c.velocidad || 1, ts = c.reversa ? c.hasta - (t - c.inicio) * v - 0.02 : c.desde + (t - c.inicio) * v;   // al revés: del final al principio
    return clamp(ts, 0, Math.max(0, (c.largo || c.hasta) - 0.04));
  }
  function fuente(c, k) {
    const d = Medios.datos(c.medio); if (!d) return null;
    if (d.tipo === "imagen") return Medios.imagenYa(c.medio);
    if (d.tipo !== "video") return null;
    // Mientras busca (readyState 1) se sigue mostrando el último cuadro, así no parpadea en negro.
    const v = Medios.video(c.medio, k); if (!v) return null;
    if (v.readyState >= 2) { v._tuvo = true; return v; }
    return v._tuvo ? v : null;
  }
  // Lo visible de la pista principal en t: el clip y, si hay transición, el vecino.
  function capasPrincipal(pista, t, pre = "") {
    const cs = pista.clips, out = [];
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i], a = c.inicio, b = Proyecto.fin(c);
      if (t >= a && t < b) {
        out.push({ c, i, k: clave(pista, i, pre), mezcla: 1, rol: "actual" });
        // Transición de entrada de este clip: la mitad cae antes del corte, la mitad después.
        const tr = c.transicion, prev = cs[i - 1];
        if (prev && tr && tr.tipo !== "ninguna" && t < a + tr.dur / 2) out.unshift({ c: prev, i: i - 1, k: clave(pista, i - 1, pre), rol: "previo", tr, x: (t - (a - tr.dur / 2)) / tr.dur });
        const sig = cs[i + 1], ts = sig && sig.transicion;
        if (ts && ts.tipo !== "ninguna" && t >= b - ts.dur / 2) out.push({ c: sig, i: i + 1, k: clave(pista, i + 1, pre), rol: "siguiente", tr: ts, x: (t - (b - ts.dur / 2)) / ts.dur });
        break;
      }
    }
    return out;
  }
  // Todo lo que tiene que estar cargado y en su lugar para dibujar t (lo usa el motor y la exportación).
  function fuentesEn(p, t, pre = "") {
    const r = [];
    for (const k of p.pistas) {
      if (k.oculta) continue;
      if (k.tipo === "video") for (const x of capasPrincipal(k, t, pre)) r.push({ c: x.c, k: x.k, ts: tiempoFuente(x.c, t), pista: k });
      else if (k.tipo === "superpuesta") for (const c of k.clips) if (t >= c.inicio && t < Proyecto.fin(c)) r.push({ c, k: pre + k.id, ts: tiempoFuente(c, t), pista: k });
    }
    return r;
  }

  // Recorte (pedazo del cuadro), giro de a 90° y espejo de cada clip: se aplican antes de encuadrar.
  function geometria(fu, c) {
    const FW = ancho(fu), FH = alto(fu), rc = c.recorte, giro = (((c.giro || 0) % 360) + 360) % 360, rot = giro === 90 || giro === 270;
    const sx = rc ? rc.x * FW : 0, sy = rc ? rc.y * FH : 0, sw = Math.max(1, rc ? rc.w * FW : FW), sh = Math.max(1, rc ? rc.h * FH : FH);
    return { sx, sy, sw, sh, giro, rot, espejo: !!c.espejo, fw: rot ? sh : sw, fh: rot ? sw : sh };
  }
  // Dibuja el pedazo recortado, girado y espejado ocupando el rectángulo (X, Y, A, B) de la pantalla.
  function pintarGeo(g, fu, geo, X, Y, A, B) {
    if (!geo.giro && !geo.espejo) { g.drawImage(fu, geo.sx, geo.sy, geo.sw, geo.sh, X, Y, A, B); return; }
    g.save(); g.translate(X + A / 2, Y + B / 2); if (geo.espejo) g.scale(-1, 1); if (geo.giro) g.rotate((geo.giro * Math.PI) / 180);
    const dw = geo.rot ? B : A, dh = geo.rot ? A : B; g.drawImage(fu, geo.sx, geo.sy, geo.sw, geo.sh, -dw / 2, -dh / 2, dw, dh); g.restore();
  }
  // `lienzo`: con qué se llena lo que no cubre el cuadro en modo "relleno" (solo la pista principal).
  function dibujarFuente(ctx, fu, W, H, enc, c, t, lienzo) {
    const geo = geometria(fu, c), fw = geo.fw, fh = geo.fh, modo = (enc && enc.modo) || "relleno";
    let z = (enc && enc.zoom) || 1, mx = 0, my = 0, giro = 0;
    const mov = enc && enc.movimiento, d = Proyecto.dur(c), q = clamp((t - c.inicio) / d, 0, 1);
    if (mov === "acercar") z *= 1 + 0.12 * q; else if (mov === "alejar") z *= 1.12 - 0.12 * q;
    else if (mov === "zoomRapido") z *= 1 + 0.25 * facil(clamp((t - c.inicio) / 0.35, 0, 1));
    else if (mov === "paneoDer" || mov === "paneoIzq") { z *= 1.14; mx = (mov === "paneoDer" ? 1 : -1) * (q - 0.5) * 0.1; }
    else if (mov === "subir" || mov === "bajar") { z *= 1.14; my = (mov === "bajar" ? 1 : -1) * (q - 0.5) * 0.1; }
    else if (mov === "girarSuave") { z *= 1.1; giro = (q - 0.5) * 0.07; }
    const cubre = Math.max(W / fw, H / fh), entra = Math.min(W / fw, H / fh);
    const e = (modo === "cubrir" ? cubre : entra) * z, w = fw * e, h = fh * e;
    const x = (W - w) / 2 + (((enc && enc.x) || 0) + mx) * W, y = (H - h) / 2 + (((enc && enc.y) || 0) + my) * H;
    if (modo === "relleno" && lienzo && (w < W - 1 || h < H - 1)) {
      const tipo = lienzo.tipo || "desenfoque";
      if (tipo === "color") { ctx.fillStyle = lienzo.color || "#000"; ctx.fillRect(0, 0, W, H); }
      else if (tipo === "degradado") { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, lienzo.color || EP.MARCA.rojo); g.addColorStop(1, lienzo.color2 || "#000"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
      else {
        // Fondo: el mismo cuadro, borroso y oscurecido, llenando la pantalla.
        const ec = Math.max(chico.width / fw, chico.height / fh);
        gChico.clearRect(0, 0, chico.width, chico.height);
        pintarGeo(gChico, fu, geo, (chico.width - fw * ec) / 2, (chico.height - fh * ec) / 2, fw * ec, fh * ec);
        ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
        ctx.drawImage(chico, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1);
        ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(0, 0, W, H); ctx.restore();
      }
    }
    if (giro) { ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(giro); ctx.translate(-(x + w / 2), -(y + h / 2)); pintarGeo(ctx, fu, geo, x, y, w, h); ctx.restore(); }
    else pintarGeo(ctx, fu, geo, x, y, w, h);
  }
  function opacidadFundido(c, t) {
    let a = 1; const d = Proyecto.dur(c), r = t - c.inicio;
    if (c.fundidoEntrada > 0) a *= clamp(r / c.fundidoEntrada, 0, 1);
    if (c.fundidoSalida > 0) a *= clamp((d - r) / c.fundidoSalida, 0, 1);
    return a;
  }

  function principal(ctx, p, k, t, W, H, rec) {
    const capas = capasPrincipal(k, t, rec.prefijo || ""); if (!capas.length) return;
    const lienzo = p.lienzo || { tipo: "desenfoque" };
    const pinta = (x, extra) => {
      const fu = fuente(x.c, x.k); if (!fu) return false;
      ctx.save(); if (extra) extra();
      Efectos.color(ctx, x.c, () => dibujarFuente(ctx, fu, W, H, x.c.encuadre, x.c, t, lienzo), W, H);
      ctx.restore(); return true;
    };
    const act = capas.find((x) => x.rol === "actual"), otra = capas.find((x) => x.rol !== "actual");
    if (!otra) {
      ctx.save(); ctx.globalAlpha = opacidadFundido(act.c, t) * clamp(act.c.opacidad != null ? act.c.opacidad : 1, 0, 1);
      Efectos.transformar(ctx, Efectos.animacion(act.c.anim, t - act.c.inicio, Proyecto.dur(act.c)), W / 2, H / 2, W, H);
      pinta(act); ctx.restore();
      return;
    }
    // Transición entre `de` y `a` con avance x (0→1).
    const de = otra.rol === "previo" ? otra : act, a = otra.rol === "previo" ? act : otra, x = clamp(otra.x, 0, 1), tipo = otra.tr.tipo;
    if (tipo === "fundido") { pinta(de); pinta(a, () => { ctx.globalAlpha = x; }); }
    else if (tipo === "negro" || tipo === "flash") {
      pinta(x < 0.5 ? de : a);
      ctx.fillStyle = tipo === "negro" ? "#000" : "#fff"; ctx.globalAlpha = 1 - Math.abs(x - 0.5) * 2; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    } else if (tipo === "deslizar") {
      const e = facil(x);
      pinta(de, () => ctx.translate(-W * e, 0)); pinta(a, () => ctx.translate(W * (1 - e), 0));
    } else if (tipo === "zoom") {
      const e = x < 0.5 ? x * 2 : (x - 0.5) * 2;
      if (x < 0.5) pinta(de, () => { ctx.translate(W / 2, H / 2); ctx.scale(1 + e * 0.6, 1 + e * 0.6); ctx.translate(-W / 2, -H / 2); });
      else pinta(a, () => { ctx.translate(W / 2, H / 2); ctx.scale(1.6 - e * 0.6, 1.6 - e * 0.6); ctx.translate(-W / 2, -H / 2); });
      ctx.fillStyle = "#fff"; ctx.globalAlpha = (1 - Math.abs(x - 0.5) * 2) * 0.5; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    } else if (tipo === "subir") {
      const e = facil(x);
      pinta(de, () => ctx.translate(0, -H * e)); pinta(a, () => ctx.translate(0, H * (1 - e)));
    } else if (tipo === "alejar") {
      pinta(a); pinta(de, () => { const s = 1 - 0.5 * facil(x); ctx.globalAlpha = 1 - x; ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2); });
    } else if (tipo === "girar") {
      const e = x < 0.5 ? x * 2 : (1 - x) * 2, cual = x < 0.5 ? de : a;
      pinta(cual, () => { ctx.translate(W / 2, H / 2); ctx.rotate((x < 0.5 ? 1 : -1) * e * Math.PI * 0.5); ctx.scale(1 - 0.4 * e, 1 - 0.4 * e); ctx.translate(-W / 2, -H / 2); });
    } else if (tipo === "desenfoque") {
      const b = (1 - Math.abs(x - 0.5) * 2) * 26;
      pinta(de, () => { if (Efectos.filtroOK && b > 0.5) ctx.filter = `blur(${b.toFixed(1)}px)`; });
      pinta(a, () => { ctx.globalAlpha = suave(0.3, 0.7, x); if (Efectos.filtroOK && b > 0.5) ctx.filter = `blur(${b.toFixed(1)}px)`; });
    } else if (tipo === "barrido" || tipo === "circulo") {
      pinta(de);
      pinta(a, () => {
        ctx.beginPath(); const e = facil(x);
        if (tipo === "circulo") ctx.arc(W / 2, H / 2, Math.hypot(W, H) * 0.5 * e, 0, Math.PI * 2);
        else { const L = (W + H) * e; ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.lineTo(0, L); }
        ctx.clip();
      });
    } else if (tipo === "glitch") {
      pinta(x < 0.5 ? de : a);
      const i = Math.floor(x * 30), f = 1 - Math.abs(x - 0.5) * 2;
      if (f > 0.15) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); Efectos.aplicarFx(ctx, "glitch", i / 30, 1, 1.4 * f); ctx.restore(); }
    } else if (tipo === "papuchon") {
      // Cortina con los colores del canal: barra roja y amarilla cruzando en diagonal y el sol en el medio.
      pinta(x < 0.5 ? de : a);
      const m = rec.marca || EP.MARCA, e = suave(0, 1, x), dx = lerp(-W * 1.6, W * 1.6, e);
      ctx.save(); ctx.translate(W / 2 + dx, H / 2); ctx.rotate(-0.25);
      ctx.fillStyle = m.amarillo; ctx.fillRect(-W * 0.95, -H, W * 1.9, H * 2);
      ctx.fillStyle = m.rojo; ctx.fillRect(-W * 0.8, -H, W * 1.6, H * 2);
      ctx.restore();
      Plantillas.sol(ctx, W / 2 + dx * 0.15, H / 2, Math.min(W, H) * 0.22, e * 3, 1 - Math.abs(x - 0.5) * 1.6);
      if (rec.logo) {
        const al = 1 - Math.abs(x - 0.5) * 2.2; if (al > 0) { const lw = Math.min(W, H) * 0.62, lh = lw * rec.logo.height / rec.logo.width; ctx.globalAlpha = al; ctx.drawImage(rec.logo, (W - lw) / 2 + dx * 0.15, (H - lh) / 2, lw, lh); ctx.globalAlpha = 1; }
      }
    } else pinta(act);
  }

  // La caja de un clip de encima en el segundo t (con sus fotogramas clave, si tiene).
  function cajaEn(c, t) { return c.caja ? Efectos.enClave(c.claves, t - c.inicio, { ...c.caja, opacidad: c.opacidad != null ? c.opacidad : 1 }) : null; }
  // Capa de trabajo para máscara y croma (por procesador cuando el destino lo es: croma lee píxeles).
  const capas = new Map();
  function capa(ctx, w, h) {
    let L = capas.get("c"); if (!L) { const c = document.createElement("canvas"); L = { c, g: c.getContext("2d", { willReadFrequently: true }) }; capas.set("c", L); }
    if (L.c.width !== w || L.c.height !== h) { L.c.width = w; L.c.height = h; }
    return L;
  }
  function superpuesta(ctx, c, t, W, H, k, esc = 1) {
    const fu = fuente(c, k), cj = cajaEn(c, t); if (!fu || !cj) return;
    const r = t - c.inicio, an = Efectos.animacion(c.anim, r, Proyecto.dur(c), "pop");   // los de antes entraban con pop
    const m = cj.marco && cj.marco !== "ninguno" ? (cj.grosor != null ? cj.grosor : 10) : 0, col = { blanco: "#fff", rojo: EP.MARCA.rojo, amarillo: EP.MARCA.amarillo, negro: "#000" }[cj.marco] || "#fff";
    const enc = c.encuadre || { modo: "cubrir" }, op = Efectos.operacion(c.mezcla), sombra = c.sombra !== false && op === "source-over";
    const conMascara = c.mascara && c.mascara.forma && c.mascara.forma !== "ninguna", conCroma = c.croma && c.croma.activo;
    const al = opacidadFundido(c, t) * clamp(cj.opacidad, 0, 1);
    ctx.save(); ctx.globalAlpha = al;
    Efectos.transformar(ctx, an, cj.x + cj.ancho / 2, cj.y + cj.alto / 2, W, H);
    ctx.translate(cj.x + cj.ancho / 2, cj.y + cj.alto / 2); if (cj.rot) ctx.rotate(cj.rot);
    const x = -cj.ancho / 2, y = -cj.alto / 2, rad = cj.radio || 0;
    if (conMascara || conCroma) {
      // El cuadro va a una capa aparte: croma → máscara; después se pega con la mezcla (y la sombra sigue la forma).
      const pw = Math.max(1, Math.round(cj.ancho * esc)), ph = Math.max(1, Math.round(cj.alto * esc)), L = capa(ctx, pw, ph);
      L.g.save(); L.g.setTransform(1, 0, 0, 1, 0, 0); L.g.clearRect(0, 0, pw, ph); L.g.setTransform(esc, 0, 0, esc, 0, 0);
      if (rad) { L.g.beginPath(); L.g.roundRect ? L.g.roundRect(0, 0, cj.ancho, cj.alto, rad) : L.g.rect(0, 0, cj.ancho, cj.alto); L.g.clip(); }
      Efectos.color(L.g, c, () => dibujarFuente(L.g, fu, cj.ancho, cj.alto, enc, c, t, null), cj.ancho, cj.alto);
      L.g.restore();
      Efectos.croma(L.g, pw, ph, c.croma); Efectos.mascara(L.g, c.mascara, pw, ph);
      if (sombra) { ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10; }
      ctx.globalCompositeOperation = op; ctx.drawImage(L.c, x, y, cj.ancho, cj.alto);
    } else {
      if (sombra) { ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10; }
      if (m) { ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - m, y - m, cj.ancho + m * 2, cj.alto + m * 2, rad + m) : ctx.rect(x - m, y - m, cj.ancho + m * 2, cj.alto + m * 2); ctx.fill(); }
      else if (op === "source-over" && sombra) { ctx.fillStyle = "#000"; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, cj.ancho, cj.alto, rad) : ctx.rect(x, y, cj.ancho, cj.alto); ctx.fill(); }
      ctx.shadowColor = "transparent";
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, cj.ancho, cj.alto, rad) : ctx.rect(x, y, cj.ancho, cj.alto); ctx.clip();
      ctx.translate(x, y); ctx.globalCompositeOperation = op;
      Efectos.color(ctx, c, () => dibujarFuente(ctx, fu, cj.ancho, cj.alto, enc, c, t, null), cj.ancho, cj.alto);
    }
    ctx.restore();
    if (cj.etiqueta) {
      ctx.save(); ctx.globalAlpha = al * clamp(an.a, 0, 1); ctx.font = '400 38px "Anton", Impact, sans-serif'; const tw = ctx.measureText(cj.etiqueta.toUpperCase()).width;
      const ex = cj.x - m, ey = cj.y - m - 50;
      ctx.fillStyle = EP.MARCA.rojo; ctx.fillRect(ex, ey, tw + 32, 52); ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(cj.etiqueta.toUpperCase(), ex + 16, ey + 28); ctx.restore();
    }
  }

  // rec: { marca, logo, logos, esc (escala de la vista), sinSubs }
  function dibujar(ctx, p, t, rec = {}) {
    const W = p.formato.ancho, H = p.formato.alto, esc = rec.esc || 1;
    ctx.save(); ctx.setTransform(esc, 0, 0, esc, 0, 0);
    ctx.fillStyle = p.fondo || "#000"; ctx.fillRect(0, 0, W, H);
    for (const k of p.pistas) {
      if (k.oculta) continue;
      if (k.tipo === "video") principal(ctx, p, k, t, W, H, rec);
      else if (k.tipo === "superpuesta") { for (const c of k.clips) if (t >= c.inicio && t < Proyecto.fin(c)) superpuesta(ctx, c, t, W, H, (rec.prefijo || "") + k.id, esc); }
      else if (k.tipo === "fx") { for (const c of k.clips) if (t >= c.inicio && t < Proyecto.fin(c)) Efectos.aplicarFx(ctx, c.fx, t - c.inicio, c.duracion, c.fuerza != null ? c.fuerza : 1); }
      else if (k.tipo === "grafico") { for (const c of k.clips) if (t >= c.inicio && t < Proyecto.fin(c)) Plantillas.dibujarClip(ctx, c, t, W, H, rec); }
      else if (k.tipo === "subtitulos" && !rec.sinSubs) Plantillas.dibujarSubtitulos(ctx, k, t, W, H, rec.marca);
    }
    ctx.restore();
  }

  // Deja cada video exactamente en su cuadro (para exportar o con la vista en pausa).
  // true si llegó a su cuadro; false si se cumplió el tiempo (con la app atrás puede pasar).
  function esperarSeek(v, ms = 4000) {
    return new Promise((ok) => {
      const fin = (si) => { clearTimeout(tm); v.removeEventListener("seeked", bien); ok(si); }, bien = () => fin(true);
      const tm = setTimeout(() => fin(false), ms); v.addEventListener("seeked", bien);
    });
  }
  // Para buscar alcanza con los metadatos. Ojo: mientras busca, readyState baja a 1 y
  // "loadeddata" no vuelve a llegar nunca; esperarlo colgaba la vista 8 s al deslizar.
  async function esperarListo(v, ms = 8000) {
    if (v.readyState >= 1) return;
    await new Promise((ok) => { const fin = () => { clearTimeout(tm); ok(); }; const tm = setTimeout(fin, ms); v.addEventListener("loadedmetadata", fin, { once: true }); });
  }
  // Exportando, buscar (seek) cada cuadro es lento: si el video tiene que avanzar poquito,
  // se lo deja reproducir hasta que muestra el cuadro pedido y se lo vuelve a pausar.
  function avanzarJugando(v, ts, fps, vel) {
    return new Promise((ok) => {
      let listo = false;
      const fin = (r) => { if (listo) return; listo = true; clearTimeout(tm); v.pause(); ok(r); };
      const tm = setTimeout(() => fin(false), 2500);
      const cb = (ahora, md) => { if (listo) return; v._mt = md.mediaTime; if (md.mediaTime >= ts - 0.5 / fps) fin(true); else v.requestVideoFrameCallback(cb); };
      v.requestVideoFrameCallback(cb);
      if (v.playbackRate !== vel) v.playbackRate = vel;
      v.play().catch(() => fin(false));
    });
  }
  // Devuelve true si todos los videos quedaron en su cuadro (la exportación no dibuja uno viejo).
  async function ubicar(p, t, tolerancia = 0.5 / 30, jugar = false, pre = "") {
    const espera = []; let completo = true;
    for (const f of fuentesEn(p, t, pre)) {
      const d = Medios.datos(f.c.medio); if (!d) continue;
      if (d.tipo === "imagen") { if (!Medios.imagenYa(f.c.medio)) espera.push(Medios.imagen(f.c.medio)); continue; }
      if (d.tipo !== "video") continue;
      let v = Medios.video(f.c.medio, f.k);
      if (!v) { await Medios.preparar(f.c.medio); v = Medios.video(f.c.medio, f.k); if (!v) continue; }
      espera.push((async () => {
        await esperarListo(v);
        const fps = p.formato.fps || 30;
        if (jugar && !document.hidden && !window.__appAtras && "requestVideoFrameCallback" in v && v.paused && !v.seeking && v._mt != null && Math.abs(v.currentTime - v._mt) < 0.12 && v._mt <= f.ts + 0.5 / fps && f.ts - v._mt < 1.5) {
          if (v._mt >= f.ts - 0.5 / fps) return;                                  // el cuadro que se ve ya es el pedido
          if (await avanzarJugando(v, f.ts, fps, f.c.velocidad || 1)) return;
        }
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - f.ts) > tolerancia || v.seeking) { const s = esperarSeek(v); v.currentTime = f.ts; if (!(await s)) completo = false; }
        v._mt = v.currentTime;
      })());
    }
    await Promise.all(espera);
    return completo;
  }
  // Recursos de dibujo para la marca vigente (letras, logo propio o el del canal).
  async function recursos(marca) {
    const r = await Plantillas.cargarRecursos(marca);
    let logo = r.logo;
    if (marca.logoMedio) { const im = await Medios.imagen(marca.logoMedio).catch(() => null); if (im) logo = im; }
    return { ...r, logo, marca };
  }
  return { dibujar, ubicar, fuentesEn, capasPrincipal, tiempoFuente, recursos, cajaEn, TRANSICIONES, FILTROS, ENCUADRES, MOVIMIENTOS, MARCOS, LIENZOS };
})();

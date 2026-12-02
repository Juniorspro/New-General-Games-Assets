"use strict";
// ════════════════════════════════════════════════════════════════════════
// Efectos: lo "tipo CapCut" que se le hace a un clip o al cuadro entero.
// - Color: filtros con intensidad y ajustes (brillo, contraste, saturación,
//   matiz, temperatura, viñeta).
// - Modos de mezcla, máscaras con borde suave y croma (pantalla verde).
// - Animaciones de entrada, salida y en bucle; fotogramas clave.
// - Efectos de video sobre el cuadro (temblor, glitch, película vieja…).
// Son funciones de dibujo puras: las usan la vista previa y la exportación
// por igual, así lo que se ve es lo que sale.
// ════════════════════════════════════════════════════════════════════════
const Efectos = (() => {
  const filtroOK = (() => { try { const c = document.createElement("canvas").getContext("2d"); c.filter = "blur(1px)"; return c.filter === "blur(1px)"; } catch (e) { return false; } })();
  const azar = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

  // ── Color ──
  // Cada filtro es una corrección: b brillo, c contraste, s saturación, h matiz (grados), sep sepia,
  // g gris, t temperatura (+ cálido, − frío), v viñeta. La intensidad va de nada (0) al filtro entero (1).
  const FILTROS = {
    ninguno: { nombre: "Normal" },
    vivo: { nombre: "Vivo", s: 0.35, c: 0.08 },
    noticiero: { nombre: "Noticiero", c: 0.12, s: 0.1, b: 0.03 },
    calido: { nombre: "Cálido", sep: 0.25, s: 0.2, t: 0.25 },
    frio: { nombre: "Frío", h: -12, s: -0.1, b: 0.04, t: -0.25 },
    bn: { nombre: "Blanco y negro", g: 1, c: 0.15 },
    archivo: { nombre: "Archivo viejo", sep: 0.6, c: -0.05, b: -0.05, v: 0.3 },
    cine: { nombre: "Cine", c: 0.18, s: 0.12, t: 0.12, h: -6, v: 0.28 },
    atardecer: { nombre: "Atardecer", t: 0.5, s: 0.2, b: 0.02 },
    noche: { nombre: "Noche", b: -0.15, s: -0.25, t: -0.45, h: 8, v: 0.3 },
    retro: { nombre: "Retro", sep: 0.35, s: 0.2, c: -0.08, v: 0.35 },
    dramatico: { nombre: "Dramático", c: 0.35, s: -0.25, b: -0.05, v: 0.45 },
    pastel: { nombre: "Pastel", b: 0.1, s: -0.3, c: -0.12 },
    brillante: { nombre: "Brillante", b: 0.12, s: 0.25, c: 0.05 },
    mate: { nombre: "Mate", c: -0.18, b: 0.06, s: -0.12 },
  };
  const AJUSTES = [
    ["brillo", "Brillo"], ["contraste", "Contraste"], ["saturacion", "Saturación"],
    ["temperatura", "Temperatura"], ["matiz", "Matiz"], ["vineta", "Viñeta"],
  ];
  function correccion(c) {
    const pr = FILTROS[c.filtro && c.filtro.tipo] || {}, k = c.filtro && c.filtro.intensidad != null ? c.filtro.intensidad : 1, a = c.ajuste || {};
    return {
      b: 1 + (pr.b || 0) * k + (a.brillo || 0) * 0.5, c: 1 + (pr.c || 0) * k + (a.contraste || 0) * 0.5, s: Math.max(0, 1 + (pr.s || 0) * k + (a.saturacion || 0)),
      h: (pr.h || 0) * k + (a.matiz || 0) * 180, sep: (pr.sep || 0) * k, g: (pr.g || 0) * k, t: (pr.t || 0) * k + (a.temperatura || 0), v: (pr.v || 0) * k + (a.vineta || 0),
    };
  }
  function cssDe(x) {
    const p = [];
    if (Math.abs(x.b - 1) > 1e-3) p.push(`brightness(${x.b.toFixed(3)})`);
    if (Math.abs(x.c - 1) > 1e-3) p.push(`contrast(${x.c.toFixed(3)})`);
    if (Math.abs(x.s - 1) > 1e-3) p.push(`saturate(${x.s.toFixed(3)})`);
    if (Math.abs(x.h) > 0.05) p.push(`hue-rotate(${x.h.toFixed(1)}deg)`);
    if (x.sep > 1e-3) p.push(`sepia(${x.sep.toFixed(3)})`);
    if (x.g > 1e-3) p.push(`grayscale(${x.g.toFixed(3)})`);
    return p.join(" ");
  }
  const conColor = (c) => !!((c.filtro && c.filtro.tipo && c.filtro.tipo !== "ninguno") || (c.ajuste && Object.values(c.ajuste).some((v) => Math.abs(v || 0) > 1e-3)));
  // Dibuja `fn` con el color del clip; temperatura y viñeta van encima, dentro de (0,0,w,h).
  function color(ctx, c, fn, w, h) {
    if (!conColor(c)) { fn(); return; }
    const x = correccion(c), css = cssDe(x);
    ctx.save(); if (filtroOK && css) ctx.filter = (ctx.filter && ctx.filter !== "none" ? ctx.filter + " " : "") + css; fn(); ctx.restore();   // suma al de una transición
    if (Math.abs(x.t) > 0.01) { ctx.save(); ctx.globalCompositeOperation = "soft-light"; ctx.fillStyle = x.t > 0 ? `rgba(255,136,0,${Math.min(0.9, x.t * 0.55)})` : `rgba(0,120,255,${Math.min(0.9, -x.t * 0.55)})`; ctx.fillRect(0, 0, w, h); ctx.restore(); }
    if (x.v > 0.01) vineta(ctx, w, h, x.v);
  }
  function vineta(ctx, w, h, v) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${Math.min(0.95, v)})`);
    ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.restore();
  }

  // ── Mezcla ──
  const MEZCLAS = {
    normal: ["Normal", "source-over"], pantalla: ["Pantalla", "screen"], multiplicar: ["Multiplicar", "multiply"], superponer: ["Superponer", "overlay"],
    luzSuave: ["Luz suave", "soft-light"], aclarar: ["Aclarar", "lighten"], oscurecer: ["Oscurecer", "darken"], sumar: ["Sumar", "lighter"], diferencia: ["Diferencia", "difference"], color: ["Color", "color"],
  };
  const operacion = (m) => (MEZCLAS[m] || MEZCLAS.normal)[1];

  // ── Máscaras ──
  const MASCARAS = { ninguna: "Ninguna", circulo: "Círculo", redondeada: "Redondeada", corazon: "Corazón", estrella: "Estrella", degradado: "Degradado", linea: "Línea" };
  function camino(g, forma, w, h, m = 0) {
    g.beginPath();
    if (forma === "circulo") g.ellipse(w / 2, h / 2, Math.max(1, w / 2 - m), Math.max(1, h / 2 - m), 0, 0, Math.PI * 2);
    else if (forma === "redondeada") { const r = Math.min(w, h) * 0.18; if (g.roundRect) g.roundRect(m, m, w - 2 * m, h - 2 * m, r); else g.rect(m, m, w - 2 * m, h - 2 * m); }
    else if (forma === "corazon") {
      const cx = w / 2, s = Math.min(w, h) / 2 - m;
      g.moveTo(cx, h / 2 + s * 0.85);
      g.bezierCurveTo(cx - s * 1.6, h / 2 - s * 0.1, cx - s * 0.85, h / 2 - s * 1.25, cx, h / 2 - s * 0.45);
      g.bezierCurveTo(cx + s * 0.85, h / 2 - s * 1.25, cx + s * 1.6, h / 2 - s * 0.1, cx, h / 2 + s * 0.85);
    } else if (forma === "estrella") {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - m, r = R * 0.45;
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r : R; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    } else g.rect(0, 0, w, h);
    g.closePath();
  }
  // Deja en la capa (ya dibujada) solo lo que cae adentro de la máscara.
  function mascara(g, mk, w, h) {
    if (!mk || !mk.forma || mk.forma === "ninguna") return;
    const suave = mk.suave != null ? mk.suave : 0.15;
    g.save(); g.globalCompositeOperation = "destination-in";
    if (mk.forma === "degradado") {
      const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.5 * (1 - suave), w / 2, h / 2, Math.min(w, h) * 0.5 + Math.max(w, h) * 0.1);
      gr.addColorStop(0, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    } else if (mk.forma === "linea") {
      const p = mk.pos != null ? mk.pos : 0.5, s = Math.max(0.005, suave * 0.5), gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(clamp(p - s, 0, 1), "#000"); gr.addColorStop(clamp(p + s, 0, 1), "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    } else {
      const borde = suave * Math.min(w, h) * 0.1;
      if (filtroOK && borde > 0.5) g.filter = `blur(${borde.toFixed(1)}px)`;
      g.fillStyle = "#000"; camino(g, mk.forma, w, h, borde * 1.2); g.fill();
    }
    g.restore();
  }

  // ── Croma: saca un color (verde, azul o el que se elija) ──
  // Se mide la distancia en el plano de color (sin el brillo): así también se va la sombra del verde.
  const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || "") || [0, "00ff00"]; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function croma(g, w, h, cr) {
    if (!cr || !cr.activo || w < 1 || h < 1) return;
    const d = g.getImageData(0, 0, w, h), px = d.data, [kr, kg, kb] = rgb(cr.color || "#00ff00");
    const kcb = -0.1687 * kr - 0.3313 * kg + 0.5 * kb, kcr = 0.5 * kr - 0.4187 * kg - 0.0813 * kb;
    const lim = 18 + (cr.fuerza != null ? cr.fuerza : 0.45) * 110, ancho = 6 + (cr.suave != null ? cr.suave : 0.2) * 90;
    const verde = kg > kr && kg > kb, azul = kb > kr && kb > kg;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], gg = px[i + 1], b = px[i + 2], cb = -0.1687 * r - 0.3313 * gg + 0.5 * b, cR = 0.5 * r - 0.4187 * gg - 0.0813 * b;
      const dist = Math.hypot(cb - kcb, cR - kcr);
      if (dist < lim) { px[i + 3] = 0; continue; }
      if (dist < lim + ancho) px[i + 3] = (px[i + 3] * (dist - lim)) / ancho;
      if (dist < lim + ancho * 2) { if (verde && gg > Math.max(r, b)) px[i + 1] = Math.max(r, b); else if (azul && b > Math.max(r, gg)) px[i + 2] = Math.max(r, gg); }   // sin el reflejo del color
    }
    g.putImageData(d, 0, 0);
  }

  // ── Animaciones ──
  const ENTRADAS = { ninguna: "Ninguna", aparecer: "Aparecer", pop: "Pop", zoom: "Zoom", acercar: "Acercar", izquierda: "Desde la izq.", derecha: "Desde la der.", arriba: "Desde arriba", abajo: "Desde abajo", girar: "Girar", rebote: "Rebote" };
  const SALIDAS = { ninguna: "Ninguna", desaparecer: "Desaparecer", zoom: "Achicar", alejar: "Agrandar", izquierda: "Hacia la izq.", derecha: "Hacia la der.", arriba: "Hacia arriba", abajo: "Hacia abajo", girar: "Girar" };
  const COMBOS = { ninguno: "Ninguno", latido: "Latido", balanceo: "Balanceo", flotar: "Flotar", temblor: "Temblor", girar: "Girar sin parar" };
  // Transformación en el segundo r de un clip que dura d: corrimiento (fracción de pantalla),
  // escala, giro (radianes) y transparencia. `porDefecto` es la entrada que tenía antes (pop).
  function animacion(an, r, d, porDefecto) {
    const o = { dx: 0, dy: 0, s: 1, rot: 0, a: 1 };
    const ent = an && an.entrada != null ? an.entrada : porDefecto || "ninguna", sal = (an && an.salida) || "ninguna", combo = (an && an.combo) || "ninguno";
    const de = Math.min(an && an.durEnt != null ? an.durEnt : ent === "pop" && !an ? 0.3 : 0.5, d * 0.6), ds = Math.min(an && an.durSal != null ? an.durSal : 0.5, d * 0.6);
    if (ent !== "ninguna" && r < de) mover(o, ent, clamp(r / de, 0, 1), true);
    if (sal !== "ninguna" && r > d - ds) mover(o, sal === "desaparecer" ? "aparecer" : sal, clamp((d - r) / ds, 0, 1), false);
    if (combo === "latido") o.s *= 1 + 0.07 * Math.abs(Math.sin(r * Math.PI * 2));
    else if (combo === "balanceo") o.rot += 0.1 * Math.sin(r * 3);
    else if (combo === "flotar") o.dy += 0.025 * Math.sin(r * 2.4);
    else if (combo === "temblor") { o.dx += 0.008 * Math.sin(r * 47); o.dy += 0.008 * Math.cos(r * 53); }
    else if (combo === "girar") o.rot += r * 1.6;
    return o;
  }
  function mover(o, tipo, x, entrando) {
    const e = facil(x);
    switch (tipo) {
      case "aparecer": o.a *= x; break;
      case "pop": o.s *= 0.6 + 0.4 * rebote(x); o.a *= clamp(x * 2, 0, 1); break;
      case "zoom": o.s *= 0.3 + 0.7 * e; o.a *= x; break;
      case "acercar": case "alejar": o.s *= 1.6 - 0.6 * e; o.a *= x; break;
      case "izquierda": o.dx -= (1 - e) * 0.7; break;
      case "derecha": o.dx += (1 - e) * 0.7; break;
      case "arriba": o.dy -= (1 - e) * 0.7; break;
      case "abajo": o.dy += (1 - e) * 0.7; break;
      case "girar": o.rot += (entrando ? -1 : 1) * (1 - e) * Math.PI; o.s *= 0.3 + 0.7 * e; o.a *= x; break;
      case "rebote": o.dy -= (1 - rebote(x)) * 0.5; o.a *= clamp(x * 3, 0, 1); break;
      default: break;
    }
  }
  const quieta = (o) => !o.dx && !o.dy && o.s === 1 && !o.rot && o.a === 1;
  // Aplica la animación alrededor del centro (cx, cy). W y H: la pantalla (para el corrimiento).
  function transformar(ctx, o, cx, cy, W, H) {
    if (quieta(o)) return;
    ctx.translate(cx + o.dx * W, cy + o.dy * H); if (o.rot) ctx.rotate(o.rot); if (o.s !== 1) ctx.scale(o.s, o.s); ctx.translate(-cx, -cy);
    ctx.globalAlpha *= clamp(o.a, 0, 1);
  }

  // ── Fotogramas clave: [{ t (segundos desde el inicio del clip), v: { x, y, ancho, alto, escala, rot, opacidad } }] ──
  function enClave(claves, r, base) {
    if (!claves || !claves.length) return base;
    const ks = claves;
    const mezcla = (a, b, x) => { const o = { ...base }; for (const k of new Set([...Object.keys(a.v), ...Object.keys(b.v)])) { const va = a.v[k] != null ? a.v[k] : base[k], vb = b.v[k] != null ? b.v[k] : base[k]; o[k] = typeof va === "number" && typeof vb === "number" ? va + (vb - va) * x : va; } return o; };
    if (r <= ks[0].t) return { ...base, ...ks[0].v };
    if (r >= ks[ks.length - 1].t) return { ...base, ...ks[ks.length - 1].v };
    let i = 0; while (i < ks.length - 2 && ks[i + 1].t < r) i++;
    return mezcla(ks[i], ks[i + 1], suave(ks[i].t, ks[i + 1].t, r));
  }

  // ── Efectos de video: se aplican al cuadro ya armado (video y superposiciones) ──
  const FX = {
    temblor: "Temblor", latido: "Zoom latido", zoomRapido: "Zoom rápido", glitch: "Glitch", rgb: "Lente RGB", vhs: "VHS",
    flash: "Flash", bn: "Blanco y negro", pelicula: "Película vieja", desenfoque: "Desenfoque", vineta: "Viñeta", destello: "Destello de luz",
    confeti: "Confeti", espejo: "Espejo",
  };
  // Lienzos de trabajo del mismo tamaño que el cuadro (uno por procesador y otro común, según el destino).
  const borradores = new Map();
  function borrador(ctx, n = 0) {
    const cpu = !!(ctx.getContextAttributes && ctx.getContextAttributes().willReadFrequently), k = (cpu ? "c" : "g") + n;
    let b = borradores.get(k);
    if (!b) { const c = document.createElement("canvas"); b = { c, g: c.getContext("2d", cpu ? { willReadFrequently: true } : undefined) }; borradores.set(k, b); }
    if (b.c.width !== ctx.canvas.width || b.c.height !== ctx.canvas.height) { b.c.width = ctx.canvas.width; b.c.height = ctx.canvas.height; }
    return b;
  }
  const copiar = (ctx, n = 0) => { const b = borrador(ctx, n); b.g.setTransform(1, 0, 0, 1, 0, 0); b.g.globalCompositeOperation = "copy"; b.g.drawImage(ctx.canvas, 0, 0); b.g.globalCompositeOperation = "source-over"; return b.c; };
  let ruido = null;
  function grano() {
    if (ruido) return ruido;
    const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), d = g.createImageData(128, 128);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.floor(azar(i) * 255); d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); return (ruido = c);
  }
  // Canales de color por separado, corridos (lente RGB, VHS, glitch).
  function separar(ctx, cw, ch, corr) {
    const fuente = copiar(ctx, 0), tmp = borrador(ctx, 1);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cw, ch); ctx.globalCompositeOperation = "lighter";
    for (const [col, dx] of [["#f00", -corr], ["#0f0", 0], ["#00f", corr]]) {
      tmp.g.setTransform(1, 0, 0, 1, 0, 0); tmp.g.globalCompositeOperation = "copy"; tmp.g.drawImage(fuente, 0, 0);
      tmp.g.globalCompositeOperation = "multiply"; tmp.g.fillStyle = col; tmp.g.fillRect(0, 0, cw, ch); tmp.g.globalCompositeOperation = "source-over";
      ctx.drawImage(tmp.c, dx, 0);
    }
    ctx.restore();
  }
  // r: segundos desde que empieza el efecto; d: lo que dura; k: fuerza (0 a 1,5).
  function aplicarFx(ctx, tipo, r, d, k = 1) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height, M = Math.min(cw, ch), cuadro = Math.floor(r * 30);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const redibujar = (s, dx = 0, dy = 0, rot = 0) => { const f = copiar(ctx); ctx.clearRect(0, 0, cw, ch); ctx.translate(cw / 2 + dx, ch / 2 + dy); if (rot) ctx.rotate(rot); ctx.scale(s, s); ctx.drawImage(f, -cw / 2, -ch / 2); ctx.setTransform(1, 0, 0, 1, 0, 0); };
    switch (tipo) {
      case "temblor": { const A = M * 0.018 * k; redibujar(1.05, Math.sin(r * 61) * A, Math.cos(r * 47) * A, Math.sin(r * 29) * 0.01 * k); break; }
      case "latido": redibujar(1 + 0.09 * k * Math.pow(Math.abs(Math.sin(r * Math.PI * 2)), 3)); break;
      case "zoomRapido": redibujar(1 + 0.28 * k * facil(clamp(r / 0.22, 0, 1))); break;
      case "glitch": {
        const fuerte = azar(cuadro * 3.1) > 0.45;
        if (fuerte) separar(ctx, cw, ch, Math.round(M * 0.012 * k));
        const f = copiar(ctx), n = 3 + Math.floor(azar(cuadro) * 5);
        for (let i = 0; i < n; i++) { const y = Math.floor(azar(cuadro * 7 + i) * ch), h = Math.max(2, Math.floor(azar(cuadro * 11 + i) * ch * 0.08)), dx = (azar(cuadro * 13 + i) - 0.5) * M * 0.12 * k; ctx.drawImage(f, 0, y, cw, h, dx, y, cw, h); }
        break;
      }
      case "rgb": separar(ctx, cw, ch, Math.round(M * (0.006 + 0.006 * Math.abs(Math.sin(r * 4))) * k)); break;
      case "vhs": {
        separar(ctx, cw, ch, Math.round(M * 0.005 * k));
        ctx.globalAlpha = 0.14 * k; ctx.fillStyle = "#000"; for (let y = 0; y < ch; y += 4) ctx.fillRect(0, y, cw, 2);
        ctx.globalAlpha = 0.35 * k; const yb = ((r * 0.35) % 1) * ch; ctx.fillStyle = "#fff"; ctx.globalCompositeOperation = "overlay"; ctx.fillRect(0, yb, cw, ch * 0.05);
        break;
      }
      case "flash": { const fase = (r % 0.8) / 0.8; ctx.globalAlpha = clamp(1 - fase * 4, 0, 1) * k; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cw, ch); break; }
      case "bn": if (filtroOK) { const f = copiar(ctx); ctx.filter = `grayscale(${clamp(k, 0, 1)}) contrast(1.12)`; ctx.globalCompositeOperation = "copy"; ctx.drawImage(f, 0, 0); } break;
      case "desenfoque": if (filtroOK) { const f = copiar(ctx); ctx.filter = `blur(${(M * 0.012 * k).toFixed(1)}px)`; ctx.drawImage(f, 0, 0); } break;
      case "pelicula": {
        if (filtroOK) { const f = copiar(ctx); ctx.filter = `sepia(${0.65 * clamp(k, 0, 1)}) contrast(1.06) brightness(${(0.95 + 0.05 * Math.sin(r * 37)).toFixed(3)})`; ctx.globalCompositeOperation = "copy"; ctx.drawImage(f, 0, 0); ctx.filter = "none"; ctx.globalCompositeOperation = "source-over"; }
        ctx.globalAlpha = 0.22 * k; ctx.globalCompositeOperation = "overlay"; const pat = ctx.createPattern(grano(), "repeat"); ctx.translate(-azar(cuadro) * 128, -azar(cuadro + 5) * 128); ctx.fillStyle = pat; ctx.fillRect(0, 0, cw + 128, ch + 128); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 0.5 * k; ctx.strokeStyle = "rgba(20,15,10,.8)"; ctx.lineWidth = Math.max(1, M * 0.002);
        for (let i = 0; i < 3; i++) if (azar(cuadro * 17 + i) > 0.5) { const x = azar(cuadro * 19 + i) * cw; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (azar(i) - 0.5) * 8, ch); ctx.stroke(); }
        ctx.globalAlpha = 1; vineta(ctx, cw, ch, 0.45 * k);
        break;
      }
      case "vineta": vineta(ctx, cw, ch, 0.75 * k); break;
      case "destello": {
        ctx.globalCompositeOperation = "screen";
        for (let i = 0; i < 2; i++) {
          const x = cw * (0.15 + 0.7 * ((azar(i + 1) + r * (0.12 + i * 0.07)) % 1)), y = ch * (0.2 + 0.5 * azar(i + 9)), R = M * (0.55 + 0.25 * Math.sin(r * 1.3 + i));
          const g = ctx.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, i ? `rgba(255,80,140,${0.55 * k})` : `rgba(255,170,40,${0.6 * k})`); g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
        }
        break;
      }
      case "confeti": {
        const n = Math.round(70 * k), cols = ["#FFC21A", "#E01B24", "#ffffff", "#1F6FEB", "#16A34A", "#FF7A00"];
        for (let i = 0; i < n; i++) {
          const v = 0.25 + azar(i * 3) * 0.35, y = ((azar(i * 5) + r * v) % 1.1) * ch - ch * 0.05, x = azar(i * 7) * cw + Math.sin(r * 2 + i) * M * 0.03, s = M * (0.008 + azar(i * 11) * 0.012);
          ctx.save(); ctx.translate(x, y); ctx.rotate(r * (2 + azar(i) * 4) + i); ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(-s, -s * 0.5, s * 2, s); ctx.restore();
        }
        break;
      }
      case "espejo": { const f = copiar(ctx); ctx.translate(cw, 0); ctx.scale(-1, 1); ctx.drawImage(f, 0, 0, cw / 2, ch, 0, 0, cw / 2, ch); break; }
      default: break;
    }
    ctx.restore();
  }

  return {
    FILTROS, AJUSTES, correccion, cssDe, color, conColor, vineta, filtroOK,
    MEZCLAS, operacion, MASCARAS, mascara, camino, croma,
    ENTRADAS, SALIDAS, COMBOS, animacion, transformar, quieta, enClave,
    FX, aplicarFx, azar,
  };
})();

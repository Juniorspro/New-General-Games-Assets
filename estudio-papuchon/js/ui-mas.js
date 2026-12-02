"use strict";
// ════════════════════════════════════════════════════════════════════════
// Lo nuevo del editor (tipo CapCut): las acciones (superposición, efectos,
// congelar, extraer audio, reemplazar, copiar y pegar estilo…), las partes
// del inspector (animación, ajustes de color, opacidad y mezcla, máscara,
// croma, voz, fotogramas clave) y los paneles de efectos y stickers.
// ════════════════════════════════════════════════════════════════════════
const ESTILO = ["filtro", "ajuste", "anim", "mascara", "croma", "mezcla", "opacidad", "sombra", "vozEfecto", "limpiar"];
Object.assign(Acciones, {
  // Superposición (como en CapCut): un video o una foto encima del video, en la raya.
  async superposicion() { const r = await importarArchivos(await elegirArchivos("video/*,image/*")); for (const m of r) Acciones.agregarMedio(m, "superpuesta"); },
  agregarEfecto(fx) {
    let nuevo = null; const t = Motor.tiempo();
    Tienda.cambiar((p) => { const r = Proyecto.agregarEfecto(p, fx, t, 2); nuevo = r.clip; return r.p; }, "efecto " + Efectos.FX[fx]);
    if (nuevo) { Acciones.elegir(nuevo.id); Tienda.aviso(Efectos.FX[fx] + " en la raya (2 s): estiralo en la línea de tiempo", "ok", 2200); }
  },
  // Congelar: una foto del cuadro de la raya, 2 segundos, con el mismo aspecto que el clip.
  async congelar() {
    const s = Tienda.get(), p = s.proyecto, t = Motor.tiempo(), k = Proyecto.pista(p, "video"), b = s.seleccion && Proyecto.buscarClip(p, s.seleccion);
    const c = b && b.pista.tipo === "video" && t >= b.clip.inicio && t <= Proyecto.fin(b.clip) ? b.clip : k.clips.find((x) => t >= x.inicio && t < Proyecto.fin(x));
    if (!c) { Tienda.aviso("Poné la raya sobre un clip de la pista principal", "info"); return; }
    const m = Medios.datos(c.medio); if (!m) return;
    try {
      let fu = null, v = null;
      if (m.tipo === "imagen") fu = await Medios.imagen(c.medio);
      else {
        v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = Medios.url(c.medio) || (await Medios.preparar(c.medio));
        await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = () => mal(new Error("no se pudo abrir el video")); });
        v.currentTime = Compositor.tiempoFuente(c, t); await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 4000); }); fu = v;
      }
      const W = fu.videoWidth || fu.width, H = fu.videoHeight || fu.height, { c: cv, g } = lienzoCPU(W, H); g.drawImage(fu, 0, 0, W, H);
      if (v) { v.removeAttribute("src"); v.load(); }
      const blob = await aBlob(cv, "image/jpeg", 0.92); if (!blob) throw new Error("no se pudo copiar el cuadro");
      const medio = await Medios.importar(new File([blob], "Cuadro congelado " + fmtTiempo(t) + ".jpg", { type: "image/jpeg" }), null, { origen: "congelado" });
      let nuevo = null; Tienda.cambiar((q) => { const r = Proyecto.congelar(q, c.id, t, medio, 2); nuevo = r.clip; return r.p || r; }, "congelar cuadro");
      if (nuevo) { Acciones.elegir(nuevo.id); Tienda.aviso("Cuadro congelado, 2 segundos (estiralo si querés más)", "ok", 3000); }
    } catch (e) { Tienda.aviso("No se pudo congelar: " + Registro.anotar("congelar", e), "error", 6000); }
  },
  extraerAudio() {
    const cid = Tienda.get().seleccion; if (!cid) return; let a = null;
    Tienda.cambiar((p) => { const r = Proyecto.extraerAudio(p, cid); a = r.clip; return r.p; }, "extraer audio");
    if (a) Tienda.aviso("El audio quedó en su propia pista y el clip, mudo", "ok", 3000);
  },
  async reemplazar() {
    const cid = Tienda.get().seleccion, b = cid && Proyecto.buscarClip(Tienda.get().proyecto, cid); if (!b) return;
    const m0 = Medios.datos(b.clip.medio) || {}, [m] = await importarArchivos(await elegirArchivos(m0.tipo === "audio" ? "audio/*" : "video/*,image/*", false)); if (!m) return;
    Tienda.cambiar((p) => Proyecto.reemplazar(p, cid, m), "reemplazar"); Tienda.aviso("Reemplazado: queda en el mismo lugar y con los mismos efectos", "ok", 3000);
  },
  aSuperposicion() { const cid = Tienda.get().seleccion, p = Tienda.get().proyecto; if (cid) Tienda.cambiar((q) => Proyecto.aSuperposicion(q, cid, p.formato.ancho, p.formato.alto), "a superposición"); },
  aPrincipal() { const cid = Tienda.get().seleccion; if (cid) Tienda.cambiar((q) => Proyecto.aPrincipal(q, cid, Motor.tiempo()), "a la pista principal"); },
  invertir() { const cid = Tienda.get().seleccion, b = cid && Proyecto.buscarClip(Tienda.get().proyecto, cid); if (b) { Tienda.cambiar((q) => Proyecto.cambiarClip(q, cid, { reversa: !b.clip.reversa }), "invertir"); Tienda.aviso(b.clip.reversa ? "Al derecho otra vez" : "Invertido: la vista va a saltitos, el video exportado sale fluido", "ok", 3200); } },
  copiarEstilo() {
    const s = Tienda.get(), b = s.seleccion && Proyecto.buscarClip(s.proyecto, s.seleccion); if (!b) return;
    const est = {}; for (const k of ESTILO) if (b.clip[k] != null) est[k] = copia(b.clip[k]);
    Tienda.set({ portaEstilo: est }); Tienda.aviso("Estilo copiado: elegí otro clip y tocá Pegar estilo", "ok", 2600);
  },
  pegarEstilo() {
    const s = Tienda.get(), est = s.portaEstilo; if (!s.seleccion || !est) return;
    // Primero se borra lo de ese clip (si no, las partes se mezclarían con las del estilo nuevo).
    Tienda.cambiar((q) => Proyecto.cambiarClip(Proyecto.cambiarClip(q, s.seleccion, Object.fromEntries(ESTILO.map((k) => [k, null]))), s.seleccion, est), "pegar estilo");
    Tienda.aviso("Estilo pegado", "ok", 1400);
  },
});
const ponerClip = (c, cambios, etiqueta) => Acciones.cambiar(c.id, cambios, etiqueta);
const pct = (v) => Math.round(v * 100) + " %";

// ── Partes del inspector ──
function SecAnimacion({ c, porDefecto = "ninguna" }) {
  const an = c.anim || {}, pon = (o) => ponerClip(c, { anim: o }, "animación"), ent = an.entrada || porDefecto;
  return html`<${Campo} etiqueta="Entrada"><${Opciones} valor=${ent} opciones=${deObjeto(Efectos.ENTRADAS)} alCambiar=${(v) => pon({ entrada: v })} /><//>
    ${ent !== "ninguna" && html`<${Deslizador} id="anim-de" etiqueta="Duración de la entrada" valor=${an.durEnt ?? 0.5} min=${0.1} max=${2} paso=${0.05} formato=${seg} alCambiar=${(v) => pon({ durEnt: v })} />`}
    <${Campo} etiqueta="Salida"><${Opciones} valor=${an.salida || "ninguna"} opciones=${deObjeto(Efectos.SALIDAS)} alCambiar=${(v) => pon({ salida: v })} /><//>
    ${an.salida && an.salida !== "ninguna" && html`<${Deslizador} id="anim-ds" etiqueta="Duración de la salida" valor=${an.durSal ?? 0.5} min=${0.1} max=${2} paso=${0.05} formato=${seg} alCambiar=${(v) => pon({ durSal: v })} />`}
    <${Campo} etiqueta="En bucle"><${Opciones} valor=${an.combo || "ninguno"} opciones=${deObjeto(Efectos.COMBOS)} alCambiar=${(v) => pon({ combo: v })} /><//>`;
}
function SecAjuste({ c }) {
  const a = c.ajuste || {};
  return html`${Efectos.AJUSTES.map(([k, n]) => html`<${Deslizador} key=${k} id=${"aj-" + k} etiqueta=${n} valor=${a[k] || 0} min=${k === "vineta" ? 0 : -1} max=${1} paso=${0.02}
      formato=${(v) => (v > 0 ? "+" : "") + Math.round(v * 100)} alCambiar=${(v) => ponerClip(c, { ajuste: { [k]: v } }, n.toLowerCase())} />`)}
    <div class="fila"><${Boton} chico tipo="fantasma" onClick=${() => Tienda.cambiar((q) => Proyecto.cambiarClip(q, c.id, { ajuste: null }), "sin ajustes")}>Restablecer<//></div>`;
}
function SecFiltro({ c }) {
  const fl = c.filtro || {};
  return html`<${Campo} etiqueta="Filtro"><${Opciones} valor=${fl.tipo || "ninguno"} opciones=${deObjeto(Efectos.FILTROS)} alCambiar=${(v) => ponerClip(c, { filtro: { tipo: v } }, "filtro")} /><//>
    ${fl.tipo && fl.tipo !== "ninguno" && html`<${Deslizador} id="filtro-int" etiqueta="Intensidad" valor=${fl.intensidad ?? 1} min=${0} max=${1} paso=${0.05} formato=${pct} alCambiar=${(v) => ponerClip(c, { filtro: { intensidad: v } }, "intensidad")} />`}`;
}
function SecMezcla({ c, encima }) {
  return html`<${Deslizador} id="opacidad" etiqueta="Opacidad" valor=${c.opacidad ?? 1} min=${0} max=${1} paso=${0.02} formato=${pct} alCambiar=${(v) => ponerClip(c, { opacidad: v }, "opacidad")} />
    ${encima && html`<${Campo} etiqueta="Modo de mezcla"><${Opciones} valor=${c.mezcla || "normal"} opciones=${Object.entries(Efectos.MEZCLAS).map(([v, x]) => ({ v, etiqueta: x[0] }))} alCambiar=${(v) => ponerClip(c, { mezcla: v }, "mezcla")} /><//>
      <${Chequeo} id="sombra" etiqueta="Sombra" valor=${c.sombra !== false} alCambiar=${(v) => ponerClip(c, { sombra: v }, "sombra")} />`}`;
}
function SecMascara({ c }) {
  const m = c.mascara || {}, forma = m.forma || "ninguna";
  return html`<${Campo} etiqueta="Forma"><${Opciones} valor=${forma} opciones=${deObjeto(Efectos.MASCARAS)} alCambiar=${(v) => ponerClip(c, { mascara: { forma: v } }, "máscara")} /><//>
    ${forma !== "ninguna" && html`<${Deslizador} id="masc-suave" etiqueta="Borde suave" valor=${m.suave ?? 0.15} min=${0} max=${1} paso=${0.05} formato=${pct} alCambiar=${(v) => ponerClip(c, { mascara: { suave: v } }, "borde suave")} />`}
    ${forma === "linea" && html`<${Deslizador} id="masc-pos" etiqueta="Dónde corta" valor=${m.pos ?? 0.5} min=${0} max=${1} paso=${0.02} formato=${pct} alCambiar=${(v) => ponerClip(c, { mascara: { pos: v } }, "máscara")} />`}`;
}
const COLORES_CROMA = [["#00FF00", "Verde"], ["#0047FF", "Azul"], ["#FFFFFF", "Blanco"], ["#000000", "Negro"]];
function SecCroma({ c }) {
  const cr = c.croma || {}, col = (cr.color || "#00FF00").toUpperCase();
  return html`<${Chequeo} id="croma-si" etiqueta="Sacar un color (pantalla verde)" valor=${!!cr.activo} alCambiar=${(v) => ponerClip(c, { croma: { activo: v, color: col } }, "croma")} />
    ${cr.activo && html`<${Campo} etiqueta="Color a sacar"><div class="fila">${COLORES_CROMA.map(([v, n]) => html`<button key=${v} type="button" class=${"muestra-color" + (col === v ? " si" : "")} style=${{ background: v }} title=${n} aria-label=${n} onClick=${() => ponerClip(c, { croma: { color: v } }, "croma")}></button>`)}
        <input type="color" aria-label="Otro color" value=${col.toLowerCase()} onInput=${(e) => ponerClip(c, { croma: { color: e.target.value.toUpperCase() } }, "croma")} /></div><//>
      <${Deslizador} id="croma-fuerza" etiqueta="Cuánto saca" valor=${cr.fuerza ?? 0.45} min=${0} max=${1} paso=${0.02} formato=${pct} alCambiar=${(v) => ponerClip(c, { croma: { fuerza: v } }, "croma")} />
      <${Deslizador} id="croma-suave" etiqueta="Borde suave" valor=${cr.suave ?? 0.2} min=${0} max=${1} paso=${0.02} formato=${pct} alCambiar=${(v) => ponerClip(c, { croma: { suave: v } }, "croma")} />`}`;
}
function SecVoz({ c }) {
  return html`<${Campo} etiqueta="Efecto de voz"><${Opciones} valor=${c.vozEfecto || "ninguno"} opciones=${deObjeto(Mezcla.VOCES)} alCambiar=${(v) => ponerClip(c, { vozEfecto: v === "ninguno" ? null : v }, "efecto de voz")} /><//>
    <${Chequeo} id="limpiar" etiqueta="Limpiar la voz (menos zumbido y ruido de fondo)" valor=${!!c.limpiar} alCambiar=${(v) => ponerClip(c, { limpiar: v }, "limpiar voz")} />
    <div class="fila"><${Boton} chico icono="play" onClick=${() => { Motor.ir(c.inicio + 0.01); Motor.reproducir(); }}>Escuchar desde el clip<//></div>`;
}
// Fotogramas clave: se pone uno, se mueve la raya, se cambia el lugar o el tamaño y se pone otro.
function SecClaves({ c, pista }) {
  const t = useTiempo(), r = t - c.inicio, dentro = r >= -0.01 && r <= Proyecto.dur(c) + 0.01, ks = c.claves || [], aca = ks.find((k) => Math.abs(k.t - r) < 0.05);
  const valores = () => {
    if (pista.tipo === "superpuesta") { const cj = Compositor.cajaEn(c, t); return { x: cj.x, y: cj.y, ancho: cj.ancho, alto: cj.alto, rot: cj.rot || 0, opacidad: cj.opacidad }; }
    const cj = Efectos.enClave(c.claves, r, c.caja || {}); return { x: cj.x || 0, y: cj.y || 0, escala: cj.escala || 1, rot: cj.rot || 0 };
  };
  return html`<div class="rotulo">Fotogramas clave</div>
    <div class="nota">Poné una clave, mové la raya, cambiá el lugar o el tamaño en la vista y queda otra: entre las dos se mueve solo.</div>
    <div class="fila"><${Boton} chico icono="diamante" tipo=${aca ? "activo" : ""} desactivado=${!dentro} onClick=${() => Tienda.cambiar((q) => (aca ? Proyecto.quitarClave(q, c.id, aca.t) : Proyecto.ponerClave(q, c.id, clamp(r, 0, Proyecto.dur(c)), valores())), aca ? "quitar clave" : "fotograma clave")}>${aca ? "Quitar esta clave" : "Poner una clave acá"}<//>
      ${ks.length > 0 && html`<${Boton} chico tipo="fantasma" onClick=${() => Tienda.cambiar((q) => Proyecto.cambiarClip(q, c.id, { claves: undefined }), "sin claves")}>Quitar todas (${ks.length})<//>`}</div>
    ${ks.length > 0 && html`<div class="fila">${ks.map((k) => html`<button key=${k.t} type="button" class=${"chip-clave" + (aca === k ? " si" : "")} onClick=${() => Motor.ir(c.inicio + k.t + 0.001)}>◆ ${durTxt(k.t)}</button>`)}</div>`}`;
}
function SecMas({ pista, c }) {
  const m = (c.medio && Medios.datos(c.medio)) || {}, principal = pista.tipo === "video", encima = pista.tipo === "superpuesta", porta = useTienda((e) => e.portaEstilo);
  return html`<div class="grilla-acciones">
    ${principal && html`<${Boton} icono="congelar" onClick=${Acciones.congelar}>Congelar cuadro<//>`}
    ${(m.tipo === "video" || m.tipo === "audio") && html`<${Boton} icono="invertir" activo=${!!c.reversa} onClick=${Acciones.invertir}>${c.reversa ? "Al derecho" : "Invertir"}<//>`}
    ${m.tipo === "video" && m.tieneAudio !== false && html`<${Boton} icono="musica" onClick=${Acciones.extraerAudio}>Extraer el audio<//>`}
    ${c.medio && html`<${Boton} icono="subir" onClick=${Acciones.reemplazar}>Reemplazar<//>`}
    ${principal && html`<${Boton} icono="superponer" onClick=${Acciones.aSuperposicion}>Pasar a superposición<//>`}
    ${encima && html`<${Boton} icono="medios" onClick=${Acciones.aPrincipal}>Pasar a la pista principal<//>`}
    <${Boton} icono="copiar" onClick=${Acciones.copiarEstilo}>Copiar estilo<//>
    <${Boton} icono="varita" desactivado=${!porta} onClick=${Acciones.pegarEstilo}>Pegar estilo<//>
  </div>`;
}
function InspEfecto({ c, todo }) {
  const D = Proyecto.duracion(Tienda.get().proyecto);
  return html`${todo && html`<div class="nota">Afecta al video y a lo que está encima; los textos y gráficos quedan limpios.</div>`}
    <${Campo} etiqueta="Efecto"><${Opciones} valor=${c.fx} opciones=${deObjeto(Efectos.FX)} alCambiar=${(v) => ponerClip(c, { fx: v }, "efecto")} /><//>
    <${Deslizador} id="fx-fuerza" etiqueta="Fuerza" valor=${c.fuerza ?? 1} min=${0.1} max=${1.5} paso=${0.05} formato=${pct} alCambiar=${(v) => ponerClip(c, { fuerza: v }, "fuerza")} />
    <${Deslizador} id="fx-dur" etiqueta="Duración" valor=${c.duracion} min=${0.2} max=${Math.max(30, Math.ceil(D))} paso=${0.1} formato=${seg} alCambiar=${(v) => ponerClip(c, { duracion: v }, "duración")} />
    <div class="fila"><${Boton} chico onClick=${() => ponerClip(c, { inicio: 0, duracion: D }, "todo el video")}>Todo el video<//><${Boton} chico onClick=${() => ponerClip(c, { inicio: Motor.tiempo() }, "a la raya")}>Empezar en la raya<//></div>`;
}

// ── Paneles ──
function MuestraEfecto({ fx }) {
  const ref = useRef(null), p = useTienda((e) => e.proyecto);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const W = p.formato.ancho, H = p.formato.alto, e = 120 / W; cv.width = 120; cv.height = Math.round(H * e);
    const g = cv.getContext("2d"); g.setTransform(e, 0, 0, e, 0, 0); g.drawImage(fondoDeMuestra(W, H), 0, 0);
    g.fillStyle = EP.MARCA.amarillo; g.font = `400 ${W * 0.16}px Anton, Impact, sans-serif`; g.textAlign = "center"; g.fillText("ABC", W / 2, H * 0.42);
    Efectos.aplicarFx(g, fx, 0.37, 2, 1);
  }, [fx, p.formato.id]);
  return html`<canvas ref=${ref} style=${{ aspectRatio: `${p.formato.ancho} / ${p.formato.alto}` }}></canvas>`;
}
function PanelEfectos() {
  return html`<div class="nota">Tocá uno: se pone donde está la raya, 2 segundos (lo estirás en la línea de tiempo). Afecta al video y a lo de encima.</div>
    <div class="galeria">${Object.entries(Efectos.FX).map(([k, n]) => html`<button key=${k} type="button" class="plantilla" onClick=${() => Acciones.agregarEfecto(k)}><${MuestraEfecto} fx=${k} /><span>${n}</span></button>`)}</div>`;
}
function PanelStickers() {
  const p = useTienda((e) => e.proyecto);
  return html`<div class="nota">Se ponen en la raya; los movés y agrandás con el dedo en la vista.</div>
    <div class="galeria">${Plantillas.lista.filter((x) => x.grupo === "stickers").map((pl) => html`<button key=${pl.id} type="button" class="plantilla" title=${pl.descripcion} onClick=${() => Acciones.agregarGrafico(pl.id)}>
      <${MuestraPlantilla} pl=${pl} formato=${p.formato} t=${1.2} /><span>${pl.nombre}</span></button>`)}</div>`;
}

// ── Ajustes del proyecto: lienzo, pistas, imán, copia de seguridad, errores ──
function SecLienzo() {
  const p = useTienda((e) => e.proyecto), l = p.lienzo || { tipo: "desenfoque" }, marca = useTienda((e) => e.marca);
  const pon = (o) => Tienda.cambiar((q) => ({ ...q, lienzo: { ...(q.lienzo || { tipo: "desenfoque" }), ...o } }), "lienzo");
  return html`<${Campo} etiqueta="Lienzo (alrededor del video cuando no llena la pantalla)"><${Opciones} valor=${l.tipo} opciones=${deObjeto(Compositor.LIENZOS)} alCambiar=${(v) => pon({ tipo: v })} /><//>
    ${l.tipo !== "desenfoque" && html`<${Color} valor=${l.color || "#0B0B0D"} alCambiar=${(v) => pon({ color: color(v, marca) })} />`}
    ${l.tipo === "degradado" && html`<div class="nota">Y abajo:</div><${Color} valor=${l.color2 || "#0B0B0D"} alCambiar=${(v) => pon({ color2: color(v, marca) })} />`}`;
}
function SecPistas() {
  const p = useTienda((e) => e.proyecto), pistas = p.pistas.filter((k) => k.clips.length || k.tipo === "video"), iman = useTienda((e) => e.iman !== false);
  const cambiar = (k, o, et) => Tienda.cambiar((q) => Proyecto.cambiarPista(q, k.id, o), et);
  return html`<div class="rotulo">Pistas</div>
    <div class="lista">${pistas.map((k) => html`<div key=${k.id} class="item"><div><b>${k.nombre}</b><small>${k.clips.length} ${k.clips.length === 1 ? "clip" : "clips"}</small></div>
      <${Boton} chico icono=${k.oculta ? "ojoNo" : "ojo"} tipo="fantasma" titulo=${k.oculta ? "Mostrar la pista" : "Ocultar la pista"} onClick=${() => cambiar(k, { oculta: !k.oculta }, "ocultar pista")} />
      ${["video", "superpuesta", "audio"].includes(k.tipo) && html`<${Boton} chico icono=${k.silenciada ? "mudo" : "parlante"} tipo="fantasma" titulo=${k.silenciada ? "Activar el sonido" : "Silenciar la pista"} onClick=${() => cambiar(k, { silenciada: !k.silenciada }, "silenciar pista")} />`}
      <${Boton} chico icono="candado" tipo=${k.bloqueada ? "activo" : "fantasma"} titulo=${k.bloqueada ? "Desbloquear" : "Bloquear (que no se mueva sin querer)"} onClick=${() => cambiar(k, { bloqueada: !k.bloqueada }, "bloquear pista")} /></div>`)}</div>
    <${Chequeo} id="iman" etiqueta="Imán: los bordes se pegan a la raya y a los otros clips" valor=${iman} alCambiar=${(v) => { guardarLS("iman", v); Tienda.set({ iman: v }); }} />`;
}
function SecRespaldo() {
  const [haciendo, setHaciendo] = useState(null), [av, setAv] = useState(0);
  const guardar = async () => {
    setHaciendo("guardar"); setAv(0);
    try { const r = await Respaldo.crear(setAv); await Plataforma.guardarArchivo(r.blob, r.nombre); Tienda.aviso(`Copia guardada: ${r.proyectos} videos y ${r.medios} archivos (${pesoTxt(r.blob.size)})`, "ok", 6000); }
    catch (e) { Tienda.aviso("No se pudo hacer la copia: " + Registro.anotar("copia de seguridad", e), "error", 7000); }
    setHaciendo(null);
  };
  const restaurar = async () => {
    const [f] = await elegirArchivos(".zip,application/zip,application/x-zip-compressed", false); if (!f) return;
    setHaciendo("restaurar");
    try { const r = await Respaldo.restaurar(f); Tienda.aviso(`Listo: volvieron ${r.proyectos} videos y ${r.medios} archivos`, "ok", 6000); Tienda.set({ versionMedios: (Tienda.get().versionMedios || 0) + 1, versionProyectos: (Tienda.get().versionProyectos || 0) + 1 }); }
    catch (e) { Tienda.aviso("No se pudo restaurar: " + Registro.anotar("restaurar copia", e), "error", 7000); }
    setHaciendo(null);
  };
  return html`<div class="rotulo">Copia de seguridad</div>
    <div class="nota">Todos tus videos, archivos y tu marca en un solo ZIP en Descargas. Con eso no perdés nada si cambiás de teléfono o reinstalás la app.</div>
    <div class="fila"><${Boton} icono="exportar" desactivado=${!!haciendo} onClick=${guardar}>${haciendo === "guardar" ? `Armando… ${Math.round(av * 100)} %` : "Guardar copia de todo"}<//>
      <${Boton} icono="subir" desactivado=${!!haciendo} onClick=${restaurar}>${haciendo === "restaurar" ? "Restaurando…" : "Restaurar una copia"}<//></div>`;
}
function SecErrores() {
  const [, setN] = useState(0), l = Registro.lista, u = l[l.length - 1];
  return html`<div class="rotulo">Si algo falla</div>
    <div class="nota">${l.length ? `Hay ${l.length} ${l.length === 1 ? "error anotado" : "errores anotados"}. El último: ${u.donde} — ${u.msj}` : "No hay errores anotados."}</div>
    <div class="fila"><${Boton} chico icono="copiar" onClick=${async () => Tienda.aviso((await Registro.copiar()) ? "Copiado: pegalo en el chat" : "No se pudo copiar", "ok")}>Copiar el error<//>
      ${Plataforma.android && html`<${Boton} chico icono="compartir" onClick=${() => window.AndroidPapuchon.compartirTexto(Registro.texto())}>Mandarlo<//>`}
      ${l.length > 0 && html`<${Boton} chico tipo="fantasma" onClick=${() => { Registro.borrar(); setN((n) => n + 1); }}>Borrar la lista<//>`}</div>`;
}

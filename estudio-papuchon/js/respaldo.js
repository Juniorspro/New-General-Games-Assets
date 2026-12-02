"use strict";
// ════════════════════════════════════════════════════════════════════════
// Copia de seguridad: todos los proyectos, los archivos y la marca en un
// solo ZIP (sin comprimir: los videos ya vienen comprimidos, y así es rápido
// y se abre con cualquier programa). Sirve para cambiar de teléfono o para
// reinstalar la app sin perder nada (al desinstalar se borra lo guardado).
// ════════════════════════════════════════════════════════════════════════
const Respaldo = (() => {
  const TABLA = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  async function crc32(blob) {
    let c = 0xffffffff; const T = 4 << 20;
    for (let o = 0; o < blob.size; o += T) { const u = new Uint8Array(await blob.slice(o, o + T).arrayBuffer()); for (let i = 0; i < u.length; i++) c = TABLA[(c ^ u[i]) & 0xff] ^ (c >>> 8); }
    return (c ^ 0xffffffff) >>> 0;
  }
  // archivos: [{ nombre, blob }] → Blob ZIP ("stored"). alAvance(f) va de 0 a 1.
  async function zip(archivos, alAvance) {
    const partes = [], central = [], enc = new TextEncoder(); let off = 0, hecho = 0;
    const total = archivos.reduce((s, a) => s + a.blob.size, 0) || 1;
    for (const a of archivos) {
      const nom = enc.encode(a.nombre), crc = await crc32(a.blob), n = a.blob.size;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, n, true); lh.setUint32(22, n, true);
      lh.setUint16(26, nom.length, true); lh.setUint16(28, 0, true);
      partes.push(lh.buffer, nom, a.blob);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, n, true); ch.setUint32(24, n, true);
      ch.setUint16(28, nom.length, true); ch.setUint32(42, off, true);
      central.push(ch.buffer, nom);
      off += 30 + nom.length + n; hecho += n; if (alAvance) alAvance(hecho / total);
    }
    const tamC = central.reduce((s, x) => s + x.byteLength, 0), fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true); fin.setUint32(12, tamC, true); fin.setUint32(16, off, true);
    return new Blob([...partes, ...central, fin.buffer], { type: "application/zip" });
  }
  // Blob ZIP → Map(nombre → Blob), sin cargarlo entero en memoria.
  async function leerZip(blob) {
    const fin = new DataView(await blob.slice(Math.max(0, blob.size - 22)).arrayBuffer());
    if (blob.size < 22 || fin.getUint32(0, true) !== 0x06054b50) throw new Error("Ese archivo no es una copia de seguridad del Estudio");
    const n = fin.getUint16(10, true), tam = fin.getUint32(12, true), off = fin.getUint32(16, true);
    const cd = new DataView(await blob.slice(off, off + tam).arrayBuffer()), dec = new TextDecoder(), out = new Map();
    let q = 0;
    for (let i = 0; i < n; i++) {
      const sz = cd.getUint32(q + 20, true), nl = cd.getUint16(q + 28, true), xl = cd.getUint16(q + 30, true), cl = cd.getUint16(q + 32, true), lo = cd.getUint32(q + 42, true);
      const nombre = dec.decode(new Uint8Array(cd.buffer, q + 46, nl)), lh = new DataView(await blob.slice(lo, lo + 30).arrayBuffer());
      const ini = lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      out.set(nombre, blob.slice(ini, ini + sz)); q += 46 + nl + xl + cl;
    }
    return out;
  }
  async function crear(alAvance) {
    const proyectos = await Almacen.proyectos(), medios = await Almacen.medios(), marca = await Almacen.config("marca", null);
    const archivos = [{ nombre: "estudio.json", blob: new Blob([JSON.stringify({ app: "Estudio Papuchón", version: EP.VERSION, creado: Date.now(), proyectos, medios, marca })], { type: "application/json" }) }];
    for (const m of medios) { const b = await Almacen.blob(m.id); if (b) archivos.push({ nombre: "medios/" + m.id, blob: b }); }
    const d = new Date(), fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { blob: await zip(archivos, alAvance), nombre: `papuchon-copia-${fecha}.zip`, proyectos: proyectos.length, medios: medios.length };
  }
  // Suma lo de la copia a lo que ya hay (no borra nada; lo que tiene el mismo id se reemplaza).
  async function restaurar(blob) {
    const z = await leerZip(blob), j = z.get("estudio.json");
    if (!j) throw new Error("Esa copia no tiene el índice (estudio.json)");
    const datos = JSON.parse(await j.text());
    for (const m of datos.medios || []) { const b = z.get("medios/" + m.id); if (b) await Almacen.guardarMedio(m, new Blob([b], { type: m.mime || "" })); }
    for (const p of datos.proyectos || []) await Almacen.guardarProyecto(p);
    if (datos.marca) await Tienda.guardarMarca(datos.marca);
    await Medios.cargarTodos();
    return { proyectos: (datos.proyectos || []).length, medios: (datos.medios || []).length };
  }
  return { crear, restaurar, zip, leerZip, crc32 };
})();

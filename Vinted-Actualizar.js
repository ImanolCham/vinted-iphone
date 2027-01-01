// Vinted Finder · actualizar.
// Baja la última versión de TODOS los scripts (la app y este mismo) y los pone en su sitio.
// Lo guardado (búsquedas, inventario, fotos) no se toca: está en otra carpeta.
// Si algo falla a medias, no se cambia nada. Ejecútalo cuando la app te avise de que hay versión nueva.

const BASE = "https://raw.githubusercontent.com/ImanolCham/vinted-iphone/main/";

// ---- Comprobaciones sin iPhone ----

// Lee el manifiesto: { numero, novedades, scripts: [{ archivo, longitud }] }. Devuelve null si no vale.
function leerManifiesto(texto) {
  let m;
  try { m = JSON.parse(texto); } catch (e) { return null; }
  if (!m || !Number.isInteger(m.numero) || !Array.isArray(m.scripts) || !m.scripts.length) return null;
  const bien = (s) => s && /^[A-Za-z0-9-]+\.js$/.test(s.archivo) && Number.isInteger(s.longitud) && s.longitud > 1000;
  if (!m.scripts.every(bien)) return null;
  return { numero: m.numero, novedades: Array.isArray(m.novedades) ? m.novedades.filter((x) => typeof x === "string") : [], scripts: m.scripts };
}

// Lo bajado tiene que ser el script entero: misma longitud que dice el manifiesto y la cabecera de siempre.
function scriptCompleto(texto, script) {
  const t = String(texto || "");
  return t.length === script.longitud && t.startsWith("// Vinted Finder");
}

// Scriptable apunta arriba del archivo sus ajustes (el icono, «Compartir»…): al actualizar se conservan.
function cabecera(texto) {
  const m = String(texto || "").match(/^\/\/ Variables used by Scriptable\.\n(?:\/\/ (?:These|icon-color|share-sheet|always-run)[^\n]*\n)*/);
  return m ? m[0] : "";
}

if (typeof module !== "undefined") module.exports = { leerManifiesto, scriptCompleto, cabecera, BASE };

// ---- Lo que se ejecuta en el iPhone ----

async function avisar(titulo, mensaje) {
  const a = new Alert();
  a.title = titulo;
  a.message = mensaje;
  a.addAction("Vale");
  await a.present();
}

async function bajar(nombre) {
  const req = new Request(BASE + nombre + "?t=" + Date.now());
  req.headers = { "Cache-Control": "no-cache" };
  const texto = await req.loadString();
  if (req.response.statusCode !== 200) throw new Error(nombre + ": GitHub contestó " + req.response.statusCode);
  return texto;
}

async function actualizar() {
  const fmNube = FileManager.iCloud();
  const fmLocal = FileManager.local();
  // Cada script se guarda donde ya esté (iCloud o el iPhone); si es nuevo, en el iPhone.
  const sitio = (archivo) => (fmNube.fileExists(fmNube.joinPath(fmNube.documentsDirectory(), archivo)) ? fmNube : fmLocal);
  let man;
  const nuevos = [];
  try {
    man = leerManifiesto(await bajar("manifiesto.json"));
    if (!man) return avisar("No se ha podido actualizar", "La lista de scripts no es válida. No se ha cambiado nada.");
    for (const s of man.scripts) {
      const texto = await bajar(s.archivo);
      if (!scriptCompleto(texto, s)) return avisar("No se ha podido actualizar", s.archivo + " ha llegado incompleto (GitHub puede tardar un par de minutos en servir lo último). No se ha cambiado nada: prueba otra vez en un rato.");
      nuevos.push({ archivo: s.archivo, texto });
    }
  } catch (e) {
    return avisar("No se ha podido actualizar", "Sin conexión o GitHub no contesta (" + e.message + "). No se ha cambiado nada.");
  }
  // Ya está todo bajado y comprobado: ahora sí se escribe. Este mismo script, el último.
  nuevos.sort((a, b) => (a.archivo === "Vinted-Actualizar.js") - (b.archivo === "Vinted-Actualizar.js"));
  const cambiados = [];
  try {
    for (const n of nuevos) {
      const fm = sitio(n.archivo);
      const ruta = fm.joinPath(fm.documentsDirectory(), n.archivo);
      const hay = fm.fileExists(ruta);
      // Si falta sitio, el iPhone deja en iCloud lo que no se usa, y así no se puede leer: se pide antes
      if (hay) await Promise.race([fm.downloadFileFromiCloud(ruta), new Promise((ok) => { Timer.schedule(15000, false, ok); })]);
      const viejo = hay ? fm.readString(ruta) : null;
      const nuevo = cabecera(viejo) + n.texto;
      if (viejo === nuevo) continue;
      if (viejo && n.archivo === "Vinted-Gangas.js") fm.writeString(fm.joinPath(fm.documentsDirectory(), "Vinted-Gangas-anterior.js"), viejo);
      fm.writeString(ruta, nuevo);
      cambiados.push(n.archivo.replace(/\.js$/, ""));
    }
  } catch (e) {
    return avisar("No se ha podido actualizar", "No se ha podido guardar en el iPhone (" + e.message + "). Mira si queda sitio y vuelve a ejecutarlo.");
  }
  if (!cambiados.length) return avisar("Ya está al día", "Tienes la última versión (la " + man.numero + ").");
  const novedades = man.novedades.length ? "\n\nNovedades:\n· " + man.novedades.join("\n· ") : "";
  await avisar("Actualizado a la versión " + man.numero, "Puestos al día: " + cambiados.join(", ") + ". Tus búsquedas y tu inventario siguen igual." + novedades);
}

if (typeof Script !== "undefined") (async () => { await actualizar(); Script.complete(); })();

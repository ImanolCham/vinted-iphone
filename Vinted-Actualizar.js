// Vinted Finder · actualizar.
// Baja la última versión de Vinted-Gangas desde GitHub y la pone en su sitio.
// Lo guardado (búsquedas, inventario, fotos) no se toca: está en otra carpeta.
// Ejecútalo cuando te avise de que hay versión nueva.

const ORIGEN = "https://raw.githubusercontent.com/ImanolCham/vinted-iphone/main/Vinted-Gangas.js";
const NOMBRE = "Vinted-Gangas.js";
const COPIA = "Vinted-Gangas-anterior.js";

// ---- Comprobaciones sin iPhone ----

// Lo bajado tiene que parecer de verdad el script (no una página de error ni un archivo cortado).
function parecePaquete(texto) {
  const t = String(texto || "");
  if (t.length < 20000) return false;
  if (!t.startsWith("// Vinted Finder")) return false;
  if (!/Script\.complete\(\);\s*\}\)\(\);\s*$/.test(t)) return false; // si se cortó, no acaba así
  return ["function abrirApp", "function htmlApp", "function crearArticulo", "function leerPagina"].every((f) => t.includes(f));
}

if (typeof module !== "undefined") module.exports = { parecePaquete, ORIGEN };

// ---- Lo que se ejecuta en el iPhone ----

async function avisar(titulo, mensaje) {
  const a = new Alert();
  a.title = titulo;
  a.message = mensaje;
  a.addAction("Vale");
  await a.present();
}

async function actualizar() {
  let texto;
  try {
    const req = new Request(ORIGEN);
    req.headers = { "Cache-Control": "no-cache" };
    texto = await req.loadString();
    if (req.response.statusCode !== 200) return avisar("No se ha podido actualizar", "GitHub contestó " + req.response.statusCode + ". Si el repositorio es privado, la descarga no funciona.");
  } catch (e) {
    return avisar("No se ha podido actualizar", "Sin conexión (" + e.message + "). No se ha cambiado nada.");
  }
  if (!parecePaquete(texto)) return avisar("No se ha podido actualizar", "Lo que he bajado no parece el script completo. No se ha cambiado nada.");
  // El script vive en la carpeta de Scriptable, en iCloud o en el iPhone según cómo lo tengas.
  const fmNube = FileManager.iCloud();
  const nube = fmNube.fileExists(fmNube.joinPath(fmNube.documentsDirectory(), NOMBRE));
  const fm = nube ? fmNube : FileManager.local();
  const ruta = fm.joinPath(fm.documentsDirectory(), NOMBRE);
  const viejo = fm.fileExists(ruta) ? fm.readString(ruta) : null;
  if (viejo === texto) return avisar("Ya está al día", "Tienes la última versión.");
  if (viejo) fm.writeString(fm.joinPath(fm.documentsDirectory(), COPIA), viejo);
  fm.writeString(ruta, texto);
  await avisar("Actualizado", "Ya tienes la última versión de Vinted-Gangas" + (viejo ? " (la de antes queda guardada como «Vinted-Gangas-anterior»)" : "") + ". Ábrela como siempre; tus búsquedas y tu inventario siguen igual.");
}

if (typeof Script !== "undefined") (async () => { await actualizar(); Script.complete(); })();

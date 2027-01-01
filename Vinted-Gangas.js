// Vinted Finder · gangas.
// App para el iPhone: recuadros con foto como en Vinted, abre al instante con lo último que se leyó y se pone al día sola.
// Lee la página de búsqueda de vinted.es y la búsqueda de Wallapop, las mezcla, se queda con lo que de verdad es lo buscado
// y marca como ganga lo que está bastante por debajo del precio normal (la mediana).
// Toca un recuadro para abrir el anuncio en su sitio. Las búsquedas se añaden y se quitan desde la propia app (＋ Nueva y ⋯).
// Pestaña «Inventario»: lo que compras (con ＋ en un recuadro o a mano) y lo que vendes, con el beneficio de cada cosa.
// Sirve también como widget (se pone al día cada media hora y deja listo lo que verá la app).

// ===== LO QUE SE PUEDE CAMBIAR A MANO =====
const DESCARTAR_PERFUME = ["inspire", "inspirado", "inspired", "inspiration", "dupe", "replica", "imitacion", "huile", "aceite", "muestra", "echantillon", "decant", "vacio", "vide", "empty", "caja", "box only"];
// La primera vez que se abre solo hay esta búsqueda; después se cambian desde la app.
const BUSQUEDAS_INICIALES = [
  { id: "stronger-with-you", nombre: "Stronger with You", texto: "Stronger with You", descartar: DESCARTAR_PERFUME, porMl: true, maxPrecio: null },
];
const DESCUENTO_GANGA = 0.3; // ganga = al menos un 30 % más barato que lo normal
const MINIMO_PARA_COMPARAR = 4; // con menos anuncios no se calcula lo «normal»
const MINUTOS_VIEJO = 2; // al abrir, si lo guardado es más viejo, se vuelve a leer
const MOSTRAR = 40; // anuncios que se enseñan de cada plataforma por búsqueda
const PAGINAS = 2; // páginas de resultados que se leen (cada una trae unos 48 anuncios): más datos, mejor precio «normal»
const PAGINAS_WALLAPOP = 4; // las suyas son pequeñas: unos 10 anuncios y 100 veces menos peso que una de Vinted
const MINUTOS_NUEVO = 60; // un anuncio es «Nuevo» si se vio por primera vez hace menos de esto
const DOMINIO = "www.vinted.es";
const VERSION = 17; // la misma que scriptable/version.json: si hay una más nueva publicada, la app avisa
const WALLAPOP = "https://api.wallapop.com/api/v3/search?"; // contesta sin galletas ni sesión
const REVISIONES_POR_VEZ = 6; // anuncios que han dejado de salir y se miran cada vez, por si se han vendido
const DIAS_VIGILANDO = 30;
const PUBLICADO = "https://raw.githubusercontent.com/ImanolCham/vinted-iphone/main/";
const MINUTOS_ENTRE_COMPROBACIONES = 15; // cada cuánto mira, al abrir, si hay versión nueva
const HORAS_DETALLE = 6; // likes y valoración del vendedor se vuelven a mirar pasado este tiempo
const DETALLES_POR_VEZ = 12; // anuncios que se miran de uno en uno cada vez (primero las mejores gangas)
// =====================================

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

// ---------- Cálculos sin iPhone (se prueban con Node) ----------

function sinAcentos(t) {
  return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function quitarEntidades(t) {
  return String(t || "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

function numero(t) {
  const s = String(t).replace(/\s/g, "");
  const n = /,\d{1,2}$/.test(s) ? parseFloat(s.replace(/\./g, "").replace(",", ".")) : parseFloat(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

// alt = «título, marca: X, estado: Y, 5.00 €, 5.95 €»  (el orden de marca/estado/talla puede variar)
function leerAlt(alt) {
  const t = quitarEntidades(alt).trim();
  const fin = t.match(/(\d[\d.,]*)\s*€\s*,\s*(\d[\d.,]*)\s*€\s*$/);
  const fin1 = fin ? null : t.match(/(\d[\d.,]*)\s*€\s*$/);
  if (!fin && !fin1) return null;
  const precio = numero(fin ? fin[1] : fin1[1]);
  const total = fin ? numero(fin[2]) : precio;
  if (precio == null) return null;
  const resto = t.slice(0, t.length - (fin ? fin[0].length : fin1[0].length)).replace(/[,\s]+$/, "");
  const corte = resto.search(/,\s*(marca|estado|talla|tamaño|tamano)\s*:/i);
  const titulo = (corte < 0 ? resto : resto.slice(0, corte)).trim();
  const campo = (n) => {
    const m = resto.match(new RegExp("(?:^|,)\\s*" + n + "\\s*:\\s*([^,]+)", "i"));
    return m ? m[1].trim() : "";
  };
  return { titulo, precio, total, marca: campo("marca"), estado: campo("estado"), talla: campo("talla") || campo("tamaño") || campo("tamano") };
}

function leerPagina(html) {
  const h = String(html || "");
  const re = /<img\b[^>]*?data-testid="product-item-id-(\d+)--image--img"[^>]*>/g;
  const vistos = new Set();
  const salida = [];
  let m;
  while ((m = re.exec(h))) {
    const id = m[1];
    if (vistos.has(id)) continue;
    vistos.add(id);
    const etiqueta = m[0];
    const alt = (etiqueta.match(/\balt="([^"]*)"/) || [])[1];
    const foto = (etiqueta.match(/\bsrc="([^"]*)"/) || [])[1];
    const d = alt ? leerAlt(alt) : null;
    if (!d || !d.titulo) continue;
    salida.push(Object.assign({ id, foto: foto ? quitarEntidades(foto) : null }, d));
  }
  return salida;
}

// ---- Wallapop ----
// Lo que no dice ningún anuncio de Wallapop (marca, estado, talla, lo que se paga en total) va vacío.
// Los mililitros y la marca buscada se miran también en la descripción (que no se guarda): en el título faltan a menudo.
// Devuelve { anuncios, siguiente } («siguiente» sirve para pedir otra página) o null si no es lo que se esperaba.
function leerPaginaWallapop(texto, cfg) {
  let j;
  try { j = JSON.parse(texto); } catch (e) { return null; }
  const items = j && j.data && j.data.section && j.data.section.payload && j.data.section.payload.items;
  if (!Array.isArray(items)) return null;
  const anuncios = [];
  for (const it of items) {
    const precio = it && it.price ? it.price.amount : null;
    if (!it || !it.id || !it.title || !it.web_slug || !Number.isFinite(precio) || (it.price.currency && it.price.currency !== "EUR")) continue;
    const foto = it.images && it.images[0] && it.images[0].urls;
    const env = it.shipping;
    const entero = sinAcentos(it.title + " " + (it.description || ""));
    const tamanos = new Set((entero.match(/\d+(?:[.,]\d+)?\s*ml\b/g) || []).map(mililitros)); // si habla de varios, no se sabe cuál es
    anuncios.push({
      id: "w-" + it.id, plataforma: "wallapop", titulo: String(it.title).trim(), precio, total: null, marca: ((cfg && cfg.marcas) || []).find((m) => entero.includes(sinAcentos(m))) || "", estado: "", talla: "",
      mlDicho: tamanos.size === 1 ? [...tamanos][0] : null,
      foto: foto ? foto.medium || foto.small || foto.big || null : null,
      url: "https://es.wallapop.com/item/" + encodeURIComponent(it.web_slug),
      envio: env ? !!(env.item_is_shippable && env.user_allows_shipping) : null, // null = no lo dice
      ciudad: (it.location && it.location.city) || "",
      reservado: !!(it.reserved && it.reserved.flag),
      publicado: Number.isFinite(it.created_at) ? it.created_at : null,
    });
  }
  return { anuncios, siguiente: (j.meta && j.meta.next_page) || null };
}

// La dirección que se pide a Wallapop. De los filtros solo entiende las palabras y el precio; el resto se mira aquí.
function urlWallapop(cfg, siguiente) {
  if (siguiente) return WALLAPOP + "next_page=" + encodeURIComponent(siguiente);
  return WALLAPOP + ["keywords=" + encodeURIComponent(textoBuscado(cfg)), "source=search_box", "order_by=newest", cfg.minPrecio != null ? "min_sale_price=" + cfg.minPrecio : "", cfg.maxPrecio != null ? "max_sale_price=" + cfg.maxPrecio : ""].filter(Boolean).join("&");
}

const PLATAFORMAS = { vinted: "Vinted", wallapop: "Wallapop" };
const plataformaDe = (a) => a.plataforma || "vinted"; // lo guardado antes de la versión 11 es todo de Vinted
const quiereWallapop = (cfg) => !cfg.plataformas || cfg.plataformas.includes("wallapop");
// Dónde se lee una búsqueda. Sin palabras (solo un enlace con filtros de Vinted) a Wallapop no hay qué preguntarle.
const plataformasDe = (cfg) => (quiereWallapop(cfg) && textoBuscado(cfg) ? ["vinted", "wallapop"] : ["vinted"]);
// Los mejores de cada plataforma: con un tope para todos juntos, los de Vinted (que son muchos más) no dejaban ver ninguno de Wallapop.
function seEnsenan(l) {
  const van = {};
  return l.filter((a) => { const p = plataformaDe(a); van[p] = (van[p] || 0) + 1; return van[p] <= MOSTRAR; });
}
// En qué orden se ven. «nuevo»: el orden en que los da cada plataforma (lo último primero), intercalando las dos.
const ORDENES = ["ganga", "precio", "nuevo"];
function ordenar(l, orden) {
  if (orden !== "precio" && orden !== "nuevo") return l; // ya vienen por descuento
  const cuanto = (a) => (orden === "nuevo" ? a.puesto : a.total != null ? a.total : a.precio);
  return l.slice().sort((a, b) => !!a.reservado - !!b.reservado || cuanto(a) - cuanto(b));
}
const urlAnuncio = (a) => a.url || "https://" + DOMINIO + "/items/" + a.id;

function mililitros(titulo) {
  const m = String(titulo || "").match(/(\d+(?:[.,]\d+)?)\s*ml\b/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(",", "."));
  return n >= 2 && n <= 1000 ? n : null;
}

// La misma prenda se anuncia con varios nombres (y en varios idiomas).
const SINONIMOS = [["jersey", "jersei", "sueter", "pullover", "pull", "sweater", "jumper"], ["sudadera", "sweatshirt", "hoodie", "sweat"], ["zapatillas", "deportivas", "sneakers", "bambas"], ["chaqueta", "cazadora", "jacket"], ["pantalon", "pantalones", "trousers"], ["camiseta", "t-shirt", "tshirt"]];
const variantes = (p) => SINONIMOS.find((g) => g.includes(p) || g.includes(p.replace(/s$/, ""))) || [p];

// Por qué se descarta un anuncio (o null si vale). La marca va aparte del título, así que las palabras buscadas se miran en los dos.
// Lo que el anuncio no dice (la talla; en Wallapop, tampoco el estado) no sirve para descartarlo.
function motivo(a, cfg) {
  const t = sinAcentos(a.titulo);
  const marca = sinAcentos(a.marca);
  const todo = t + " " + marca;
  const palabras = (cfg.palabras || cfg.texto.split(/\s+/)).map(sinAcentos).filter(Boolean);
  if (!palabras.every((p) => variantes(p).some((x) => todo.includes(x)))) return "el título";
  if ((cfg.descartar || []).some((d) => t.includes(sinAcentos(d)))) return "las palabras a descartar";
  if ((cfg.maxPrecio != null && a.precio > cfg.maxPrecio) || (cfg.minPrecio != null && a.precio < cfg.minPrecio)) return "el precio";
  if ((cfg.estados || []).length && plataformaDe(a) !== "wallapop" && !cfg.estados.some((x) => sinAcentos(x) === sinAcentos(a.estado))) return "el estado";
  if ((cfg.marcas || []).length && !cfg.marcas.some((x) => todo.includes(sinAcentos(x)))) return "la marca";
  const trozos = sinAcentos(a.talla).split(/[\s/,]+/).filter(Boolean);
  if ((cfg.tallas || []).length && trozos.length && !cfg.tallas.some((x) => trozos.includes(sinAcentos(x).trim()))) return "la talla";
  return null;
}

const esLoBuscado = (a, cfg) => !motivo(a, cfg);

function mediana(valores) {
  const v = valores.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// Devuelve los anuncios buenos con «valor» (lo que se compara), «descuento» y «ganga».
function valorar(anuncios, cfg) {
  const buenos = anuncios.filter((a) => esLoBuscado(a, cfg)).map((a) => {
    const ml = cfg.porMl ? mililitros(a.titulo) || a.mlDicho || null : null;
    const valor = cfg.porMl ? (ml ? a.precio / ml : null) : a.precio;
    return Object.assign({}, a, { ml, valor });
  });
  const comparables = buenos.filter((a) => a.valor != null);
  const normal = comparables.length >= MINIMO_PARA_COMPARAR ? mediana(comparables.map((a) => a.valor)) : null;
  const lista = buenos.map((a) => {
    const descuento = normal && a.valor != null ? 1 - a.valor / normal : null;
    // lo que quedaría vendiéndolo a lo normal, descontando lo que se paga (en Wallapop no se sabe el envío)
    const gana = normal && a.valor != null ? Math.round((normal * (a.ml || 1) - (a.total != null ? a.total : a.precio)) * 100) / 100 : null;
    return Object.assign(a, { descuento, gana, ganga: !a.reservado && descuento != null && descuento >= DESCUENTO_GANGA });
  });
  lista.sort((a, b) => !!a.reservado - !!b.reservado || (b.descuento == null ? -9 : b.descuento) - (a.descuento == null ? -9 : a.descuento) || (a.descuento == null ? a.precio - b.precio : 0)); // los que no se pueden comparar, por precio
  const cuenta = {};
  let ejemplo = null; // un anuncio quitado por la marca, para ver qué dice Vinted de él
  for (const a of anuncios) {
    const m = motivo(a, cfg);
    if (m) cuenta[m] = (cuenta[m] || 0) + 1;
    if (m === "la marca" && !ejemplo) ejemplo = { titulo: a.titulo, marca: a.marca };
  }
  return { normal, comparables: comparables.length, total: buenos.length, leidos: anuncios.length, ejemplo, descartes: Object.entries(cuenta).sort((a, b) => b[1] - a[1]), lista };
}

function dinero(n) {
  return n == null ? "?" : n.toFixed(2).replace(".", ",") + " €";
}

function lineaDe(a, cfg) {
  const partes = [dinero(a.precio)];
  if (a.total != null && a.total !== a.precio) partes.push("pagas " + dinero(a.total));
  if (a.ml) partes.push(a.ml + " ml");
  if (a.estado) partes.push(a.estado);
  if (a.talla) partes.push("talla " + a.talla);
  return partes.join(" · ");
}

function etiquetaDescuento(a) {
  if (a.descuento == null) return "";
  const pct = Math.round(a.descuento * 100);
  return (pct > 0 ? "−" + pct : pct < 0 ? "+" + Math.abs(pct) : "0") + " %";
}

function haceTexto(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "ahora mismo";
  if (m < 60) return "hace " + m + " min";
  const h = Math.floor(m / 60);
  if (h < 24) return "hace " + h + " h";
  const d = Math.floor(h / 24);
  return "hace " + d + (d === 1 ? " día" : " días");
}

function esSi(t) {
  return /^\s*(s|si|sí|y|yes|true|1)\s*$/i.test(String(t || ""));
}

function idDe(nombre, existentes) {
  const base = sinAcentos(nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "busqueda";
  const usados = new Set((existentes || []).map((b) => b.id));
  let id = base;
  for (let i = 2; usados.has(id); i++) id = base + "-" + i;
  return id;
}

const ESTADOS = ["Nuevo con etiquetas", "Nuevo sin etiquetas", "Muy bueno", "Bueno", "Satisfactorio"];
const PARAMETROS_SUELTOS = /^(page|time|search_id|search_session_id|disabled_personalization|catalog_from|currency|per_page|brand_from_suggestions|search_by_image_uuid|search_text|price_from|price_to)$/;

// Una dirección de búsqueda de Vinted (copiada del navegador): saca qué se busca, los precios y el resto de filtros (categoría, color…).
function leerEnlace(t) {
  const s = String(t || "").trim();
  if (!s) return { ok: true, texto: "", extra: "", precioMin: null, precioMax: null };
  const corte = s.indexOf("?") < 0 ? s.length : s.indexOf("?");
  // Vinted pone a veces la categoría o la marca en la propia dirección: /catalog/79-jerseis, /brand/304-lacoste
  const ruta = s.slice(0, corte).match(/\/(catalog|brand)\/(\d+)/);
  if (!/vinted\./i.test(s) || (corte === s.length && !ruta)) return { ok: false };
  const des = (x) => { try { return decodeURIComponent(String(x).replace(/\+/g, " ")); } catch (e) { return String(x); } };
  const out = { ok: true, texto: "", extra: [], precioMin: null, precioMax: null };
  for (const par of s.slice(corte + 1).split("#")[0].split("&")) {
    const k = des(par.split("=")[0]);
    const v = des(par.slice(par.indexOf("=") + 1));
    if (!par.includes("=")) continue;
    if (k === "search_text") out.texto = v.trim();
    else if (k === "price_from") out.precioMin = numero(v);
    else if (k === "price_to") out.precioMax = numero(v);
    else if (k === "order" && v === "newest_first") continue; // es el de siempre
    else if (!PARAMETROS_SUELTOS.test(k) && /^[a-z_]+(\[\])?$/.test(k) && /^[\w.,-]*$/.test(v)) out.extra.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
  }
  if (ruta) {
    const clave = encodeURIComponent(ruta[1] === "brand" ? "brand_ids[]" : "catalog[]");
    if (!out.extra.some((x) => x.startsWith(clave + "="))) out.extra.unshift(clave + "=" + ruta[2]);
  }
  out.extra = out.extra.join("&");
  return out;
}

// Qué filtros de Vinted lleva una búsqueda, dicho en cristiano.
const NOMBRES_FILTRO = { catalog: ["categoría", "categorías"], brand_ids: ["marca", "marcas"], size_ids: ["talla", "tallas"], color_ids: ["color", "colores"], status_ids: ["estado", "estados"], material_ids: ["material", "materiales"], order: ["orden", "orden"] };
function resumenFiltros(extra) {
  const cuenta = {};
  for (const par of String(extra || "").split("&").filter(Boolean)) {
    const k = decodeURIComponent(par.split("=")[0]).replace(/\[\]$/, "").replace(/^catalog_ids$/, "catalog");
    const n = NOMBRES_FILTRO[k] ? k : "otro";
    cuenta[n] = (cuenta[n] || 0) + 1;
  }
  return Object.keys(cuenta).map((k) => (k === "otro" ? cuenta[k] + (cuenta[k] === 1 ? " filtro más" : " filtros más") : cuenta[k] === 1 ? NOMBRES_FILTRO[k][0] : cuenta[k] + " " + NOMBRES_FILTRO[k][1])).join(", ");
}

// Lo que se escribe en el buscador. Con una sola marca puesta, se pide también: si no, se filtraría entre anuncios de cualquier marca.
function textoBuscado(cfg) {
  const marca = (cfg.marcas || []).length === 1 && !/(^|&)brand_ids/.test(cfg.extra || "") ? cfg.marcas[0] : "";
  return marca && !sinAcentos(cfg.texto).includes(sinAcentos(marca)) ? (marca + " " + (cfg.texto || "")).trim() : cfg.texto;
}

// La dirección que se lee en Vinted para esa búsqueda y esa página.
function urlBusqueda(cfg, n) {
  const texto = textoBuscado(cfg);
  return "https://" + DOMINIO + "/catalog?" + (texto ? "search_text=" + encodeURIComponent(texto) + "&" : "") +
    [/(^|&)order=/.test(cfg.extra || "") ? "" : "order=newest_first", cfg.minPrecio != null ? "price_from=" + cfg.minPrecio : "", cfg.maxPrecio != null ? "price_to=" + cfg.maxPrecio : "", cfg.extra || "", n > 1 ? "page=" + n : ""].filter(Boolean).join("&");
}

const lista = (t) => String(t || "").split(",").map((x) => x.trim()).filter(Boolean);

// campos = lo escrito en el formulario (todo texto). «anterior» es la búsqueda que se edita, si la hay.
function crearBusqueda(campos, existentes, anterior) {
  const enl = leerEnlace(campos.enlace);
  if (!enl.ok) return { ok: false, error: "Ese enlace no parece de una búsqueda de Vinted. Haz la búsqueda en Vinted, copia la dirección y pégala aquí." };
  const texto = String(campos.texto || "").trim() || enl.texto;
  if (!texto && !enl.extra) return { ok: false, error: "Escribe qué quieres buscar (o pega un enlace de Vinted con los filtros)." };
  const nombre = String(campos.nombre || "").trim() || texto || "Búsqueda de Vinted";
  const precio = (t, enlace, que) => {
    const x = String(t || "").trim();
    if (!x) return { v: enlace };
    const n = numero(x);
    if (n == null || n < 0) return { error: "El precio " + que + " tiene que ser un número, por ejemplo 60." };
    return { v: n > 0 ? n : null };
  };
  const mx = precio(campos.maxPrecio, enl.precioMax, "máximo");
  if (mx.error) return { ok: false, error: mx.error };
  const mn = precio(campos.minPrecio, enl.precioMin, "mínimo");
  if (mn.error) return { ok: false, error: mn.error };
  if (mn.v != null && mx.v != null && mn.v > mx.v) return { ok: false, error: "El precio mínimo no puede ser mayor que el máximo." };
  const estados = (Array.isArray(campos.estados) ? campos.estados : []).filter((x) => ESTADOS.includes(x));
  const otros = (existentes || []).filter((b) => !anterior || b.id !== anterior.id);
  const id = anterior ? anterior.id : idDe(nombre, otros);
  return { ok: true, busqueda: { id, nombre, texto, descartar: lista(campos.descartar), porMl: esSi(campos.porMl), maxPrecio: mx.v, minPrecio: mn.v, estados, marcas: lista(campos.marcas), tallas: lista(campos.tallas), extra: enl.extra, plataformas: campos.wallapop === "no" ? ["vinted"] : ["vinted", "wallapop"] } };
}

// Dos búsquedas iguales en todo son la misma: se queda la primera, y si se estaba viendo la otra, se pasa a ella.
// (Hasta la versión 6 «Guardar» la apuntaba pero no lo decía, y cada intento dejaba otra igual.)
function sinRepetidas(e) {
  const clave = (b) => sinAcentos(JSON.stringify([b.nombre, b.texto, b.descartar || [], !!b.porMl, b.maxPrecio || 0, b.minPrecio || 0, (b.estados || []).slice().sort(), b.marcas || [], b.tallas || [], b.extra || "", quiereWallapop(b)]));
  const primera = new Map();
  for (const b of e.busquedas) if (!primera.has(clave(b))) primera.set(clave(b), b);
  const viendo = e.busquedas.find((b) => b.id === e.actual);
  return { busquedas: [...primera.values()], actual: viendo ? primera.get(clave(viendo)).id : e.actual };
}

function estaViejo(dato, ahora, minutos) {
  return !dato || !dato.hora || ahora - dato.hora > minutos * 60000;
}

// Junta lo leído ahora con lo de antes: cada anuncio recuerda cuándo se vio por primera vez.
// La primera lectura de una búsqueda no marca nada como nuevo (todo «ya estaba»).
function fusionar(previos, leidos, ahora) {
  const antes = new Map((previos || []).map((a) => [a.id, a]));
  const primera = !previos || !previos.length;
  return leidos.map((a) => {
    const b = antes.get(a.id);
    const n = Object.assign({}, a, { visto: primera ? 0 : b ? b.visto || 0 : ahora });
    const costaba = b ? b.costaba || b.precio : null; // desde cuánto ha bajado, y cuándo fue la última bajada
    if (costaba > a.precio) { n.costaba = costaba; n.bajo = a.precio < b.precio ? ahora : b.bajo || ahora; }
    return n;
  });
}

function esNuevo(a, ahora) {
  return !!a.visto && ahora - a.visto < MINUTOS_NUEVO * 60000;
}

// ---------- Inventario: lo comprado y lo vendido ----------

function hoyISO(d) {
  const z = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate());
}

function fechaValida(t) {
  const m = String(t || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function diasEntre(a, b) {
  const u = (t) => { const m = t.split("-"); return Date.UTC(+m[0], +m[1] - 1, +m[2]); };
  return Math.round((u(b) - u(a)) / 86400000);
}

const redondear = (n) => Math.round(n * 100) / 100;

// Un importe escrito a mano: vacío vale «no hay» (null); algo que no es un número o es negativo, error (NaN).
function importe(t) {
  const x = String(t == null ? "" : t).trim();
  if (!x) return null;
  const n = numero(x);
  return n == null || n < 0 ? NaN : redondear(n);
}

function idArticulo(existentes, ahora) {
  const usados = new Set((existentes || []).map((a) => a.id));
  let id = "a" + ahora.toString(36);
  for (let i = 2; usados.has(id); i++) id = "a" + ahora.toString(36) + "-" + i;
  return id;
}

// campos = lo escrito en el formulario (texto). «anterior» es el artículo que se edita: conserva su venta.
function crearArticulo(c, existentes, anterior, hoy, ahora) {
  const nombre = String(c.nombre || "").trim();
  if (!nombre) return { ok: false, error: "Ponle un nombre." };
  const precio = importe(c.precio);
  if (precio === null) return { ok: false, error: "Pon cuánto pagaste (0 si fue gratis)." };
  if (Number.isNaN(precio)) return { ok: false, error: "El precio tiene que ser un número, por ejemplo 29,99." };
  const gastos = importe(c.gastos);
  if (Number.isNaN(gastos)) return { ok: false, error: "Los gastos (envío…) tienen que ser un número, o dejarlos vacíos." };
  const fecha = String(c.fecha || "").trim() || hoy;
  if (!fechaValida(fecha)) return { ok: false, error: "La fecha no es válida." };
  if (anterior && anterior.venta && fecha > anterior.venta.fecha) return { ok: false, error: "No puedes comprar algo después de haberlo vendido." };
  const id = anterior ? anterior.id : idArticulo(existentes, ahora);
  const desde = c.desde ? String(c.desde) : (anterior && anterior.desde) || null;
  // de dónde salió, con su dirección: el anuncio dejará de estar entre los leídos
  const origen = !anterior && desde && PLATAFORMAS[c.plataforma] ? { plataforma: c.plataforma, url: /^https:\/\/es\.wallapop\.com\/item\//.test(c.url) ? c.url : null } : {};
  const art = Object.assign({}, anterior || {}, origen, { id, nombre, notas: String(c.notas || "").trim().slice(0, 300), desde, compra: { precio, gastos: gastos || 0, fecha } });
  return { ok: true, articulo: art };
}

function venderArticulo(art, c, hoy) {
  const precio = importe(c.precio);
  if (precio === null) return { ok: false, error: "Pon por cuánto lo vendiste." };
  if (Number.isNaN(precio)) return { ok: false, error: "El precio tiene que ser un número, por ejemplo 45." };
  const gastos = importe(c.gastos);
  if (Number.isNaN(gastos)) return { ok: false, error: "Los gastos tienen que ser un número, o dejarlos vacíos." };
  const fecha = String(c.fecha || "").trim() || hoy;
  if (!fechaValida(fecha)) return { ok: false, error: "La fecha no es válida." };
  if (fecha < art.compra.fecha) return { ok: false, error: "No puedes venderlo antes de haberlo comprado." };
  return { ok: true, articulo: Object.assign({}, art, { venta: { precio, gastos: gastos || 0, fecha } }) };
}

const costeTotal = (a) => redondear(a.compra.precio + a.compra.gastos);
const beneficio = (a) => (a.venta ? redondear(a.venta.precio - a.venta.gastos - costeTotal(a)) : null);

function resumenInventario(arts) {
  const stock = arts.filter((a) => !a.venta);
  const vendidos = arts.filter((a) => a.venta);
  const costeVendidos = vendidos.reduce((t, a) => t + costeTotal(a), 0);
  const ben = redondear(vendidos.reduce((t, a) => t + beneficio(a), 0));
  return {
    stock: stock.length,
    invertido: redondear(stock.reduce((t, a) => t + costeTotal(a), 0)),
    vendidos: vendidos.length,
    ingresos: redondear(vendidos.reduce((t, a) => t + a.venta.precio - a.venta.gastos, 0)),
    beneficio: ben,
    margen: costeVendidos > 0 ? ben / costeVendidos : null,
    diasMedios: vendidos.length ? Math.round(vendidos.reduce((t, a) => t + diasEntre(a.compra.fecha, a.venta.fecha), 0) / vendidos.length) : null,
  };
}

function articuloParaPagina(a, hoy, img) {
  const b = beneficio(a);
  return {
    id: a.id, nombre: a.nombre, notas: a.notas || "", desde: a.desde || null, sitio: a.desde ? PLATAFORMAS[plataformaDe(a)] : "", compra: a.compra, venta: a.venta || null,
    vendido: !!a.venta, coste: costeTotal(a), beneficio: b, margen: b != null && costeTotal(a) > 0 ? b / costeTotal(a) : null,
    dias: a.venta ? diasEntre(a.compra.fecha, a.venta.fecha) : Math.max(0, diasEntre(a.compra.fecha, hoy)), img: img || null,
  };
}

// Lo guardado en el archivo, comprobado: devuelve { articulos } o null si no es un inventario.
function leerInventario(texto) {
  let x;
  try { x = JSON.parse(texto); } catch (e) { return null; }
  if (!x || !Array.isArray(x.articulos)) return null;
  const bien = (a) => a && typeof a.id === "string" && typeof a.nombre === "string" && a.compra && Number.isFinite(a.compra.precio) && Number.isFinite(a.compra.gastos) && fechaValida(a.compra.fecha) &&
    (!a.venta || (Number.isFinite(a.venta.precio) && Number.isFinite(a.venta.gastos) && fechaValida(a.venta.fecha)));
  return { articulos: x.articulos.filter(bien) };
}

// Para pegarlo en Excel: separado por tabuladores y con coma decimal.
function tablaInventario(arts) {
  const n = (x) => (x == null ? "" : String(x).replace(".", ","));
  const limpio = (t) => String(t || "").replace(/[\t\r\n]+/g, " ");
  const filas = [["Artículo", "Fecha compra", "Precio compra", "Gastos compra", "Fecha venta", "Precio venta", "Gastos venta", "Beneficio", "Notas"]];
  arts.forEach((a) => filas.push([limpio(a.nombre), a.compra.fecha, n(a.compra.precio), n(a.compra.gastos), a.venta ? a.venta.fecha : "", a.venta ? n(a.venta.precio) : "", a.venta ? n(a.venta.gastos) : "", a.venta ? n(beneficio(a)) : "", limpio(a.notas)]));
  return filas.map((f) => f.join("\t")).join("\n");
}

// De la página de un anuncio: likes, valoración del vendedor (0–5) y número de reviews. null si no se encuentra nada.
function leerDetalle(html) {
  const h = String(html || "");
  const busca = (re) => { const m = h.match(re); return m ? { v: parseFloat(m[1]), i: m.index } : null; };
  const likes = busca(/favourite_count\\*"\s*:\s*(\d+)/);
  const n = busca(/feedback_count\\*"\s*:\s*(\d+)/);
  const rep = busca(/feedback_reputation\\*"\s*:\s*([\d.]+)/);
  if (!likes && !n && !rep) return null;
  const cerca = n ? h.slice(Math.max(0, n.i - 300), n.i + 200) : "";
  return {
    likes: likes ? likes.v : null,
    n: n ? n.v : null,
    rep: rep && n && n.v > 0 ? Math.round(rep.v * 50) / 10 : null,
    pro: /\\*"Pro\\*"/.test(cerca),
  };
}

// ¿Hay una versión más nueva publicada? Devuelve { numero, novedades } o null.
// ---------- Lo que se vende ----------
// Un anuncio que deja de salir puede haberse vendido, haberse borrado o estar más atrás en la lista: hay que mirar su página.

// Junta a los vigilados los que han dejado de salir (de lo buscado) y suelta los que han vuelto. «seguro»: desaparece de en medio,
// con otros más antiguos aún en la lista; esos se miran primero. Cambia x = { vigilados, ventas } y devuelve si ha cambiado.
function vigilar(x, cfg, previos, leidos, ahora) {
  const salen = new Set(leidos.map((a) => a.id));
  const antes = x.vigilados.length;
  x.vigilados = x.vigilados.filter((v) => !(v.busqueda === cfg.id && salen.has(v.a.id)));
  let cambia = x.vigilados.length !== antes;
  const ya = new Set(x.vigilados.concat(x.ventas).filter((v) => v.busqueda === cfg.id).map((v) => v.a.id));
  let ultimo = -1;
  previos.forEach((a, i) => { if (salen.has(a.id)) ultimo = i; });
  previos.forEach((a, i) => {
    if (salen.has(a.id) || ya.has(a.id) || !esLoBuscado(a, cfg)) return;
    const { puesto, bajo, ...resto } = a;
    x.vigilados.push({ busqueda: cfg.id, a: resto, hora: ahora, seguro: i < ultimo, proxima: 0, veces: 0, dudas: 0 });
    cambia = true;
  });
  x.vigilados = x.vigilados.slice(-600);
  return cambia;
}

// Lo que dice la página (o la respuesta) de un anuncio: "vendido", "venta" o null si no está claro.
function comoEsta(texto, plataforma) {
  const t = String(texto || "").replace(/\\"/g, '"');
  if (plataforma === "wallapop") {
    const m = t.match(/"sold"\s*:\s*(?:\{\s*"flag"\s*:\s*)?(true|false)/);
    return m ? (m[1] === "true" ? "vendido" : "venta") : null;
  }
  const cierre = t.match(/"item_closing_action"\s*:\s*(null|"[^"]*")/);
  if (cierre && cierre[1] === '"sold"') return "vendido";
  if (/data-testid="item-status[^"]*"[^>]*>\s*(?:<[^>]+>\s*)*Vendido\b/i.test(t)) return "vendido";
  const hay = t.match(/"availability"\s*:\s*"[^"]*(InStock|SoldOut|OutOfStock)"/);
  if (hay) return hay[1] === "InStock" ? "venta" : "vendido";
  const cerrado = t.match(/"is_closed"\s*:\s*(true|false)/);
  return cerrado && cerrado[1] === "false" ? "venta" : null; // cerrado, pero no se sabe por qué: no se da por vendido
}

// Trozos de la página donde debería decirlo, para poder arreglarlo si no se entiende. Nada de quien vende.
function pistaDe(texto) {
  const t = String(texto || "").replace(/\\"/g, '"');
  return ["item_closing_action", "is_closed", "is_reserved", "is_hidden", "can_buy", "availability", "item-status", "Vendido", "\"sold", "\"reserved", "\"status"].map((p) => {
    const i = t.indexOf(p);
    return i < 0 ? p + ": no" : p + ": " + t.slice(Math.max(0, i - 15), i + p.length + 45).replace(/\s+/g, " ");
  }).join("\n");
}

// Lo vendido de una búsqueda: la lista, el precio de en medio y lo que aún se vigila.
function resumenVentas(x, cfg, ahora) {
  const suyas = x.ventas.filter((v) => v.busqueda === cfg.id && esLoBuscado(v.a, cfg)).sort((a, b) => b.hora - a.hora);
  const valores = suyas.map((v) => { const ml = cfg.porMl ? mililitros(v.a.titulo) || v.a.mlDicho : 1; return ml ? v.a.precio / ml : null; }).filter((n) => n != null);
  const desde = (v) => v.a.publicado || v.a.visto || null; // en Vinted, cuándo se vio por primera vez
  return {
    medio: mediana(valores), cuantos: valores.length, vigilando: x.vigilados.filter((v) => v.busqueda === cfg.id).length, dudas: Object.keys(x.pistas || {}).length,
    lista: suyas.slice(0, 60).map((v) => ({ id: v.a.id, titulo: v.a.titulo, precio: v.a.precio, plataforma: plataformaDe(v.a), foto: v.a.foto, hace: haceTexto(Math.max(0, ahora - v.hora)), dias: desde(v) ? Math.max(0, Math.round((v.hora - desde(v)) / 86400000)) : null })),
  };
}

// ---------- Recomendaciones: lo que hay ahora, por menos de lo que se ha vendido ----------
// Palabras que hacen que sea otro producto aunque salga en la misma búsqueda: un Intensely no vale lo que un Absolutely.
const VERSIONES = [["intensely", "intense"], ["absolutely", "absolu"], ["elixir"], ["parfum", "parfums"], ["toilette", "edt"], ["edp"], ["leather"], ["oud"], ["sandalwood"], ["freeze"], ["amber"], ["tobacco"], ["only"], ["sport"], ["extreme"], ["mujer", "her", "she"], ["nino", "nina", "ninos", "kids", "junior", "infantil"], ["lote", "pack", "set", "estuche"], ["tester", "probador"], ["vacio", "vacia"]];
// Cuáles lleva. «Eau de parfum» y «eau de toilette» son la concentración, que muchos no ponen: no cuentan.
function versionDe(titulo) {
  const t = sinAcentos(titulo).replace(/eau de (parfum|toilette)|\bed[pt]\b/g, " ").split(/[^a-z0-9]+/);
  return VERSIONES.filter((g) => g.some((x) => t.includes(x))).map((g) => g[0]).join("+");
}
const DIAS_DE_VENTAS = 90; // lo vendido hace más ya no dice a cuánto se vende
const GANANCIA_MINIMA = 5;
const mlDe = (a) => mililitros(a.titulo) || a.mlDicho || null;
const esNuevoDeTienda = (a) => /^nuevo/.test(sinAcentos(a.estado)) || /precintad|sin abrir|sin estrenar/.test(sinAcentos(a.titulo));

// A cuánto se ha vendido lo mismo que «a» (misma versión, tamaño parecido): { precio, n } o null.
function vendidoComo(a, cfg, ventas, ahora) {
  const ml = cfg.porMl ? mlDe(a) : 1;
  if (!ml) return null;
  const version = versionDe(a.titulo);
  const valores = [];
  for (const { a: v, busqueda, hora } of ventas) {
    if (busqueda !== cfg.id || v.id === a.id || ahora - hora > DIAS_DE_VENTAS * 86400000 || !esLoBuscado(v, cfg) || versionDe(v.titulo) !== version) continue;
    if (esNuevoDeTienda(v) && !esNuevoDeTienda(a)) continue; // uno sin estrenar se vende más caro
    const suyos = cfg.porMl ? mlDe(v) : 1;
    if (!suyos || suyos / ml > 1.6 || ml / suyos > 1.6) continue; // los botes pequeños salen más caros por mililitro
    valores.push((v.precio / suyos) * ml);
  }
  return valores.length ? { precio: redondear(mediana(valores)), n: valores.length } : null;
}

// De todas las búsquedas, lo que deja más dinero primero. «comprados»: ids de lo que ya está en el inventario.
function recomendar(e, ventas, ahora, comprados) {
  const van = new Map();
  for (const cfg of e.busquedas) {
    if (!ventas.some((v) => v.busqueda === cfg.id)) continue;
    const v = vista(e, cfg);
    for (const a of v ? v.lista : []) {
      if (a.reservado || comprados.has(a.id)) continue;
      const como = vendidoComo(a, cfg, ventas, ahora);
      if (!como) continue;
      const pagas = a.total != null ? a.total : a.precio;
      const gana = redondear(como.precio - pagas);
      if (gana < GANANCIA_MINIMA || gana < pagas * 0.15 || (van.has(a.id) && van.get(a.id).gana >= gana)) continue;
      van.set(a.id, { id: a.id, titulo: a.titulo, foto: a.foto || null, plataforma: plataformaDe(a), envio: a.envio == null ? null : a.envio, busqueda: cfg.nombre, pagas, vendido: como.precio, n: como.n, gana });
    }
  }
  return [...van.values()].sort((a, b) => b.gana - a.gana).slice(0, 30);
}

// ---------- Favoritos ----------
// El número del anuncio en un enlace de Vinted (o en el texto que se comparte desde su app).
function idDeEnlace(t) {
  const m = String(t || "").match(/vinted\.[a-z.]+\/items\/(\d+)/i);
  return m ? m[1] : null;
}

// El anuncio de un enlace (de cualquiera de las dos), o null. En Wallapop el enlace no lleva el número que dan las búsquedas: hace
// de número el final de la dirección, y se sabe que es el mismo anuncio por la dirección.
function anuncioDeEnlace(t) {
  const v = idDeEnlace(t);
  if (v) return { id: v, plataforma: "vinted", url: null };
  const m = String(t || "").match(/wallapop\.com\/item\/([\w-]+)/i);
  return m ? { id: "w-" + m[1], plataforma: "wallapop", url: "https://es.wallapop.com/item/" + m[1] } : null;
}
const mismoAnuncio = (a, b) => a.id === b.id || (!!a.url && a.url === b.url);

// Título, foto y precio de la página de un anuncio. El precio solo de donde se sabe que es el de ESE anuncio (sus metadatos):
// en la página salen precios de otros, y avisar de una bajada falsa es peor que no decir nada.
function leerFicha(html) {
  const h = String(html || "");
  const meta = (n) => {
    const m = h.match(new RegExp('<meta[^>]+property="' + n + '"[^>]+content="([^"]*)"', "i"));
    return m ? quitarEntidades(m[1]).trim() : "";
  };
  let precio = numero(meta("product:price:amount") || meta("og:price:amount") || "");
  if (precio == null) {
    const m = h.match(/"offers"\s*:\s*\{[^{}]*?"price"\s*:\s*"?(\d+(?:\.\d+)?)/);
    precio = m ? parseFloat(m[1]) : null;
  }
  return { titulo: meta("og:title").replace(/\s*[|-]\s*(Vinted|Wallapop)\s*$/i, ""), foto: meta("og:image") || null, precio };
}

function hayVersionNueva(texto, actual) {
  let m;
  try { m = JSON.parse(texto); } catch (e) { return null; }
  if (!m || !Number.isInteger(m.numero) || m.numero <= actual) return null;
  return { numero: m.numero, novedades: Array.isArray(m.novedades) ? m.novedades.filter((x) => typeof x === "string").slice(0, 6) : [] };
}

// Lo que se le da a la página: todo ya calculado, sin nada que decidir allí.
function paraPagina(e, o) {
  const cfg = actual(e);
  const v = cfg ? vista(e, cfg) : null;
  const ventas = cfg && o.ventas ? resumenVentas(o.ventas, cfg, o.ahora) : null;
  // Con bastantes ventas de lo mismo, lo que se ganaría sale de ellas y no de lo que se pide.
  const gana = (a) => {
    if (!a.ganga) return { gana: null, deVentas: false };
    const como = o.ventas ? vendidoComo(a, cfg, o.ventas.ventas, o.ahora) : null;
    if (!como || como.n < MINIMO_PARA_COMPARAR) return { gana: a.gana, deVentas: false };
    return { gana: redondear(como.precio - (a.total != null ? a.total : a.precio)), deVentas: true };
  };
  const dd = (id) => Object.assign({ likes: null, rep: null, n: null }, (o.detalleDe && o.detalleDe(id)) || {});
  return {
    busquedas: e.busquedas.map((b) => ({ id: b.id, nombre: b.nombre, texto: b.texto, maxPrecio: b.maxPrecio == null ? "" : String(b.maxPrecio), minPrecio: b.minPrecio == null ? "" : String(b.minPrecio), estados: b.estados || [], marcas: (b.marcas || []).join(", "), tallas: (b.tallas || []).join(", "), enlace: b.extra ? "https://" + DOMINIO + "/catalog?" + b.extra : "", descartar: (b.descartar || []).join(", "), porMl: !!b.porMl, wallapop: quiereWallapop(b), resumen: resumenFiltros(b.extra) })),
    actual: cfg ? cfg.id : null,
    version: VERSION,
    solo: !!o.solo,
    soloEnvio: !!e.soloEnvio,
    avisos: !!e.avisos,
    orden: e.orden || "ganga",
    conWallapop: !!cfg && plataformasDe(cfg).includes("wallapop"),
    ocupado: !!o.ocupado,
    mensaje: o.mensaje || "",
    vista: ["inventario", "favoritos"].includes(o.vista) ? o.vista : "gangas",
    favs: (o.favs || []).slice().reverse().map((f) => ({ id: f.id, plataforma: plataformaDe(f), url: f.url || null, reservado: !!f.reservado, titulo: f.titulo, precio: f.precio, marca: f.marca || "", estado: f.estado || "", talla: f.talla || "", foto: f.foto || null, img: o.fotoFav ? o.fotoFav(f.id) : null, fuera: !!f.fuera, cambio: f.precio != null && f.guardado != null ? Math.round((f.precio - f.guardado) * 100) / 100 : 0 })),
    favError: o.favError || "",
    hoy: o.hoy,
    nueva: o.nueva || null,
    act: o.act || null,
    ventas: ventas && Object.assign({}, ventas, { medio: ventas.medio == null ? null : ventas.medio * (cfg.porMl ? 100 : 1) }),
    recos: o.ventas ? recomendar(e, o.ventas.ventas, o.ahora, new Set((o.inv || []).map((a) => a.desde).filter(Boolean))) : [],
    inv: { error: o.invError || "", resumen: resumenInventario(o.inv || []), articulos: (o.inv || []).map((a) => articuloParaPagina(a, o.hoy, o.fotoInv ? o.fotoInv(a.id) : null)).sort((a, b) => (b.venta ? b.venta.fecha : b.compra.fecha).localeCompare(a.venta ? a.venta.fecha : a.compra.fecha)) },
    resumen: v ? { nuevos: v.lista.filter((a) => esNuevo(a, o.ahora)).length, total: v.total, leidos: v.leidos, sinEnvio: v.sinEnvio, sitios: v.sitios, descartes: v.descartes, ejemplo: v.ejemplo, buscado: cfg.texto, normal: v.normal == null ? null : (cfg.porMl ? v.normal * 100 : v.normal), porMl: !!cfg.porMl, hace: haceTexto(o.ahora - v.hora), gangas: v.lista.filter((a) => a.ganga).length } : null,
    lista: v ? seEnsenan(ordenar(v.lista, e.orden)).map((a) => ({ id: a.id, plataforma: plataformaDe(a), url: a.url || null, envio: a.envio == null ? null : a.envio, ciudad: a.ciudad || "", reservado: !!a.reservado, ...gana(a), costaba: a.costaba || null, publicado: a.publicado ? haceTexto(Math.max(0, o.ahora - a.publicado)) : "", titulo: a.titulo, precio: a.precio, total: a.total, marca: a.marca, estado: a.estado, talla: a.talla, ml: a.ml, descuento: a.descuento, ganga: a.ganga, nuevo: esNuevo(a, o.ahora), foto: a.foto, img: o.fotoDe ? o.fotoDe(a.id) : null, likes: dd(a.id).likes, rep: dd(a.id).rep, n: dd(a.id).n, pro: !!dd(a.id).pro })) : [],
  };
}

function jsonSeguro(x) {
  return JSON.stringify(x).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function htmlApp(inicial) {
  return PAGINA.replace("__ESTADOS__", () => jsonSeguro(ESTADOS)).replace("__PERFUME__", () => jsonSeguro(DESCARTAR_PERFUME.join(", "))).replace("__INICIAL__", () => jsonSeguro(inicial));
}

const PAGINA = String.raw`<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>
:root{--fondo:#F4F5F4;--hoja:#fff;--tinta:#161A18;--tenue:#68726D;--linea:#DEE3E0;--acento:#09B1BA;--ganga:#1A9C4A;--caro:#B5341F;--chip:#E6EBE8;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--fondo:#0E1110;--hoja:#191E1C;--tinta:#E6EAE8;--tenue:#99A39E;--linea:#2B3330;--chip:#252D2A}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--fondo);color:var(--tinta);font:15px/1.3 -apple-system,system-ui,sans-serif;padding-bottom:env(safe-area-inset-bottom)}
header{position:sticky;top:0;z-index:5;background:var(--fondo);padding:68px 12px 6px;border-bottom:1px solid var(--linea)}
.tabs{display:flex;gap:6px;margin-top:10px;background:var(--chip);border-radius:12px;padding:3px}
.tab{flex:1;padding:8px;border-radius:10px;font-weight:600;color:var(--tenue)}
.tab.on{background:var(--hoja);color:var(--tinta)}
.fila{display:flex;align-items:center;gap:8px}
h1{margin:0;font-size:22px;flex:1}
button{font:inherit;color:inherit;border:0;background:none;padding:0}
.icono{width:38px;height:38px;border-radius:19px;background:var(--chip);font-size:18px}
.chips{display:flex;gap:8px;overflow-x:auto;padding:10px 0 4px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{flex:none;padding:8px 14px;border-radius:18px;background:var(--chip);white-space:nowrap}
.chip.on{background:var(--acento);color:#fff;font-weight:600}
.chip.mas{background:none;border:1px dashed var(--tenue);color:var(--tenue)}
.estado{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px 4px;color:var(--tenue);font-size:13px}
.estado .txt{flex:1 1 100%}
.pildora{padding:6px 10px;border-radius:14px;background:var(--chip);color:var(--tinta);font-size:13px}
.pildora.elegida{background:var(--acento);color:#fff;font-weight:600}
.pildora.on{background:var(--ganga);color:#fff}
.aviso{margin:6px 12px;padding:10px 12px;border-radius:10px;background:rgba(208,138,30,.18);font-size:13px}
.nueva{display:block;width:calc(100% - 24px);margin:6px 12px;padding:10px 12px;border-radius:10px;background:var(--acento);color:#fff;font-weight:600;text-align:left}
.vacio{padding:40px 20px;text-align:center;color:var(--tenue)}
.rejilla{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:8px 12px 24px}
.carta{display:block;color:inherit;text-decoration:none;background:var(--hoja);border-radius:12px;overflow:hidden;border:1px solid var(--linea)}
.carta.ganga{border-color:var(--ganga);box-shadow:0 0 0 1px var(--ganga)}
.foto{position:relative;aspect-ratio:3/4;background:var(--chip)}
.foto img{width:100%;height:100%;object-fit:cover;display:block}
.chapa{position:absolute;left:8px;bottom:8px;padding:3px 8px;border-radius:10px;background:rgba(0,0,0,.6);color:#fff;font-size:12px;font-weight:600}
.chapa.ganga{background:var(--ganga)}
.chapa.caro{background:var(--caro)}
.nuevo{position:absolute;left:8px;top:8px;padding:3px 8px;border-radius:10px;background:var(--acento);color:#fff;font-size:12px;font-weight:600}
.sitio{position:absolute;right:8px;bottom:8px;padding:3px 7px;border-radius:10px;background:#007782;color:#fff;font-size:11px;font-weight:600}
.s-wallapop{background:#0F6B58}
.texto{padding:8px 10px 10px}
.precio{font-size:17px;font-weight:700}
.precio s{font-size:13px;font-weight:400;color:var(--tenue);margin-left:4px}
.gana{margin-top:2px;font-size:12px;font-weight:600;color:var(--ganga)}
.pagas{font-size:12px;color:var(--tenue)}
.titulo{margin-top:4px;font-size:13px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.meta{margin-top:2px;font-size:12px;color:var(--tenue);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fav{position:absolute;right:8px;top:48px;width:32px;height:32px;border-radius:16px;background:rgba(0,0,0,.6);color:#fff;font-size:18px;line-height:32px;text-align:center}.fav.on{color:#ff5a6e}
#fav-lista .fav{top:8px}#fav-lista .sitio{left:8px;right:auto;top:8px;bottom:auto}
#v-favoritos .barra{padding-top:10px}
.comprar{position:absolute;right:8px;top:8px;width:32px;height:32px;border-radius:16px;background:rgba(0,0,0,.6);color:#fff;font-size:20px;line-height:32px;text-align:center}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px}
.tile{background:var(--hoja);border:1px solid var(--linea);border-radius:12px;padding:10px 12px}
.tile small{display:block;color:var(--tenue);font-size:12px}
.tile b{font-size:18px}
.bien{color:var(--ganga)}.mal{color:var(--caro)}
.ventas{display:block;width:calc(100% - 24px);margin:6px 12px 2px;padding:10px 12px;border-radius:12px;background:var(--hoja);border:1px solid var(--linea);font-size:13px;text-align:left}.ventas:empty{display:none}
.recos{border-color:var(--ganga)}.ven .va{color:var(--ganga);font-weight:600;white-space:nowrap}
.ven{display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--linea);font-size:14px}.ven img{width:42px;height:56px;object-fit:cover;border-radius:8px;background:var(--chip);flex:none}.ven .cuerpo{flex:1;min-width:0}.ven small{display:block;color:var(--tenue);font-size:12px}
.nota{padding:4px 12px 0;font-size:12px;color:var(--tenue)}.nota:empty{display:none}
.sitios{padding:6px 12px 2px!important}.sitios:empty{display:none}
.barra{display:flex;gap:8px;padding:0 12px 8px;flex-wrap:wrap}
.art{display:flex;gap:10px;align-items:center;margin:0 12px 10px;padding:8px;background:var(--hoja);border:1px solid var(--linea);border-radius:12px}
.art .mini{flex:none;width:56px;height:74px;border-radius:8px;background:var(--chip);overflow:hidden}
.art .mini img{width:100%;height:100%;object-fit:cover;display:block}
.art .cuerpo{flex:1;min-width:0}
.art .nom{font-size:14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.art .sub{font-size:12px;color:var(--tenue);margin-top:2px}
.art .der{flex:none;text-align:right;font-weight:700;font-size:14px}
.art .der small{display:block;font-weight:400;color:var(--tenue);font-size:11px}
.det{font-size:14px;line-height:1.5}
.det .gran{width:100%;max-height:260px;object-fit:cover;border-radius:12px;margin-bottom:8px}
.dos{display:flex;gap:10px}.dos label{flex:1;min-width:0}
.opciones{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.ayuda{margin-top:6px;font-size:12px;color:var(--tenue)}
.vend{margin-top:3px;font-size:12px;color:var(--tenue)}
.vend:empty{display:none}
.previo{margin-top:12px;font-weight:700;min-height:1.3em}
.velo{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9;display:none}
.hoja{position:fixed;left:0;right:0;bottom:0;z-index:10;background:var(--hoja);border-radius:18px 18px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));display:none;max-height:92vh;overflow:auto}
.abierta{display:block}
.hoja h2{margin:0 0 10px;font-size:18px}
.hoja label{display:block;margin-top:10px;font-size:13px;color:var(--tenue)}
.hoja input[type=text],.hoja input[type=number],.hoja input:not([type]){width:100%;margin-top:4px;padding:11px 12px;border-radius:10px;border:1px solid var(--linea);background:var(--fondo);color:var(--tinta);font-size:16px}
.hoja .casilla{display:flex;align-items:center;gap:10px;margin-top:14px;font-size:15px;color:var(--tinta)}
.hoja .casilla input{width:22px;height:22px}
.error{margin-top:10px;color:var(--caro);font-size:13px;min-height:1em}
.botones{display:flex;gap:10px;margin-top:14px}
.botones button{flex:1;padding:13px;border-radius:12px;background:var(--chip);font-weight:600}
.botones .guardar{background:var(--acento);color:#fff}
.vinted{display:block;width:100%;margin-top:14px;padding:13px;border-radius:12px;border:1px solid var(--acento);color:var(--acento);font-weight:600}
.resumen{margin-top:6px;font-size:13px;font-weight:600}.resumen:empty{display:none}
.botones .borrar{background:none;color:var(--caro);flex:none;padding:13px 8px}
</style></head><body>
<header>
  <div class="fila"><h1 id="titulo">Gangas</h1><button class="pildora" id="b-ver" data-acc="actualizar-app" aria-label="Actualizar la app"></button><button class="icono" id="b-act" data-acc="actualizar" aria-label="Actualizar">↻</button></div>
  <nav class="tabs"><button class="tab" id="t-gangas" data-acc="ver" data-v="gangas">Gangas</button><button class="tab" id="t-favoritos" data-acc="ver" data-v="favoritos">Favoritos</button><button class="tab" id="t-inventario" data-acc="ver" data-v="inventario">Inventario</button></nav>
  <nav class="chips" id="chips"></nav>
</header>
<div class="aviso" id="aviso" style="display:none"></div>
<button class="nueva" id="nueva" data-acc="actualizar-app" style="display:none"></button>
<div id="v-gangas">
  <div class="estado" id="estado"></div>
  <div class="barra sitios" id="sitios"></div>
  <button class="ventas recos" id="recos" data-acc="recos"></button>
  <button class="ventas" id="ventas" data-acc="ventas"></button>
  <div class="nota" id="nota"></div>
  <main class="rejilla" id="rejilla"></main>
</div>
<div id="v-favoritos" style="display:none">
  <div class="barra"><button class="pildora" id="fav-pegar" data-acc="fav-pegar">＋ Pegar enlace copiado</button></div>
  <main class="rejilla" id="fav-lista"></main>
</div>
<div id="v-inventario" style="display:none">
  <div class="tiles" id="inv-res"></div>
  <div class="barra" id="inv-barra"></div>
  <div id="inv-lista"></div>
</div>
<div class="velo" id="velo" data-acc="cancelar"></div>
<section class="hoja" id="hoja">
  <h2 id="f-titulo">Nueva búsqueda</h2>
  <label>Qué buscar<input id="f-texto" placeholder="Por ejemplo: Sauvage Dior" autocapitalize="off" autocorrect="off"></label>
  <label>Nombre (como lo verás, si lo dejas vacío es lo mismo)<input id="f-nombre"></label>
  <div class="dos">
    <label>Precio mínimo €<input id="f-min" inputmode="decimal" placeholder="sin mínimo"></label>
    <label>Precio máximo €<input id="f-max" inputmode="decimal" placeholder="sin máximo"></label>
  </div>
  <label>Estado (toca los que valgan; ninguno = todos)</label>
  <div class="opciones" id="f-est"></div>
  <label>Marca (separadas por comas, vacío = todas)<input id="f-marcas" placeholder="Por ejemplo: Lacoste, Nike" autocapitalize="off" autocorrect="off"></label>
  <label>Talla (separadas por comas, vacío = todas)<input id="f-tallas" placeholder="Por ejemplo: M, L, 42" autocapitalize="off" autocorrect="off"></label>
  <label>Descartar si el título lleva (separado por comas)<input id="f-desc" placeholder="Por ejemplo: niño, roto" autocapitalize="off" autocorrect="off"></label>
  <button type="button" class="vinted" id="f-vinted" data-acc="elegir">Elegir filtros en Vinted</button>
  <div class="ayuda">Se abre Vinted: filtra como siempre (categoría, talla, color, material, orden…), espera a ver los resultados y ciérralo con la ✕. Aquí se quedan puestos.</div>
  <div class="resumen" id="f-resumen"></div>
  <label>Enlace de la búsqueda en Vinted<input id="f-enlace" placeholder="Pega aquí la dirección de una búsqueda de Vinted" autocapitalize="off" autocorrect="off"></label>
  <div class="ayuda">También puedes pegar aquí la dirección de una búsqueda. Lo que escribas en las casillas de esta hoja manda sobre el enlace.</div>
  <label class="casilla"><input type="checkbox" id="f-wal"> Buscar también en Wallapop</label>
  <div class="ayuda">Allí solo valen las palabras, la marca (si el anuncio la nombra) y el precio: sus anuncios no dicen estado ni talla.</div>
  <label class="casilla"><input type="checkbox" id="f-ml"> Es un perfume: comparar por mililitro</label>
  <div class="error" id="f-error"></div>
  <div class="botones"><button class="borrar" id="f-borrar" data-acc="borrar">Borrar</button><button data-acc="cancelar">Cancelar</button><button class="guardar" data-acc="guardar">Guardar</button></div>
</section>
<section class="hoja" id="hoja-art">
  <h2 id="a-titulo">Lo he comprado</h2>
  <label>Qué es<input id="a-nombre" autocapitalize="sentences"></label>
  <label>Precio que pagaste (€)<input id="a-precio" inputmode="decimal"></label>
  <label>Gastos de la compra: envío, protección… (€, vacío = ninguno)<input id="a-gastos" inputmode="decimal"></label>
  <label>Fecha de compra<input id="a-fecha" type="date"></label>
  <label>Notas (opcional)<input id="a-notas"></label>
  <div class="error" id="a-error"></div>
  <div class="botones"><button data-acc="cancelar">Cancelar</button><button class="guardar" data-acc="art-guardar">Guardar</button></div>
</section>
<section class="hoja" id="hoja-venta">
  <h2 id="v-titulo">Lo he vendido</h2>
  <div class="det" id="v-nombre"></div>
  <label>Precio de venta (€)<input id="v-precio" inputmode="decimal"></label>
  <label>Gastos de la venta: envío que pagas tú, etc. (€, vacío = ninguno)<input id="v-gastos" inputmode="decimal"></label>
  <label>Fecha de venta<input id="v-fecha" type="date"></label>
  <div class="previo" id="v-previo"></div>
  <div class="error" id="v-error"></div>
  <div class="botones"><button data-acc="cancelar">Cancelar</button><button class="guardar" data-acc="venta-guardar">Guardar</button></div>
</section>
<section class="hoja" id="hoja-ven">
  <h2 id="ven-titulo">Vendidos</h2>
  <div class="det" id="ven-cuerpo"></div>
  <div class="botones" id="ven-botones"></div>
</section>
<section class="hoja" id="hoja-det">
  <div class="det" id="det-cuerpo"></div>
  <div class="botones" id="det-botones"></div>
</section>
<script>
var PERFUME = __PERFUME__;
var S = __INICIAL__;
var cuenta = 0, editando = null, borrarListo = false;
// Lo que se toca se le pide a la app con un enlace que se «pulsa» y que solo ella entiende. Además se queda apuntado aquí hasta que
// dice que lo tiene: si en algún iPhone el enlace no llegara, la app pregunta cada segundo y lo recoge (la petición repetida, por su
// número, la hace una sola vez).
var puente = null, cola = {};
function ir(r) {
  cuenta++;
  cola[cuenta] = r;
  if (!puente) { puente = document.createElement("a"); puente.style.display = "none"; document.body.appendChild(puente); }
  puente.href = "vinted://" + r + "?n=" + cuenta;
  puente.click();
}
function ack(n) { delete cola[n]; }
function pendientes() { return JSON.stringify(cola); }
function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function euros(n) { return n == null ? "?" : n.toFixed(2).replace(".", ",") + " €"; }
// Solo se reescribe lo que cambia: si un botón se rehace justo al tocarlo, el toque se pierde.
function poner(el, h) { if (el.puesto === h) return false; el.puesto = h; el.innerHTML = h; return true; }
// Las fotos pesan y llegan una sola vez: aquí se quedan, y se ponen de nuevo cuando llega lo demás.
var FOTOS = {};
function conFotos(e) {
  e.favs.forEach(function (a) { a.img = FOTOS["f" + a.id] = a.img || FOTOS["f" + a.id] || null; });
  e.lista.forEach(function (a) { a.img = FOTOS["a" + a.id] = a.img || FOTOS["a" + a.id] || a.foto || null; });
  e.inv.articulos.forEach(function (a) { a.img = FOTOS["i" + a.id] = a.img || FOTOS["i" + a.id] || null; });
  return e;
}
// Un fallo se lee arriba, venga de la app o de esta página, y se queda: nunca callado.
var fallo = "";
function avisar(m) { fallo = m + " (versión " + S.version + ")"; var av = $("aviso"); av.textContent = fallo; av.style.display = "block"; }
window.onerror = function (m) { avisar("Algo ha fallado: " + m); };
function pintar(nuevo) {
  if (nuevo) S = conFotos(nuevo);
  var inv = S.vista === "inventario", fav = S.vista === "favoritos", gangas = !inv && !fav;
  $("v-gangas").style.display = gangas ? "block" : "none"; $("v-inventario").style.display = inv ? "block" : "none"; $("v-favoritos").style.display = fav ? "block" : "none";
  $("chips").style.display = gangas ? "flex" : "none"; $("b-act").style.display = gangas ? "block" : "none";
  $("t-gangas").className = "tab" + (gangas ? " on" : ""); $("t-favoritos").className = "tab" + (fav ? " on" : ""); $("t-inventario").className = "tab" + (inv ? " on" : "");
  $("titulo").textContent = inv ? "Inventario" : fav ? "Favoritos" : "Gangas";
  if (inv) { invVista(); estado(); } else if (fav) { favVista(); estado(); } else { chips(); estado(); sitios(); ventas(); rejilla(); }
}
function chips() {
  var h = S.busquedas.map(function (b) { return '<button class="chip' + (b.id === S.actual ? " on" : "") + '" data-acc="cambiar" data-id="' + esc(b.id) + '">' + esc(b.nombre) + "</button>"; }).join("");
  var c = $("chips");
  if (!poner(c, h + '<button class="chip mas" data-acc="nueva">＋ Nueva</button>')) return;
  var on = c.querySelector(".on"), x = on ? on.offsetLeft - c.offsetLeft : 0;
  if (on && (x < c.scrollLeft || x + on.offsetWidth > c.scrollLeft + c.clientWidth)) c.scrollLeft = x; // que se vea cuál es (una recién guardada va al final)
}
function estado() {
  var e = document.getElementById("estado"), av = document.getElementById("aviso");
  document.getElementById("b-act").textContent = S.ocupado ? "…" : "↻";
  if (!S.actual) { poner(e, ""); } else {
    var r = S.resumen, t;
    if (!r) t = S.ocupado ? "Leyendo…" : "Todavía sin leer";
    else t = r.total + " anuncios" + (r.nuevos ? " (" + r.nuevos + " nuevos)" : "") + (r.normal != null ? " · normal: " + euros(r.normal) + (r.porMl ? " / 100 ml" : "") : " · pocos para comparar") + " · " + r.hace + (S.ocupado ? " · actualizando…" : "");
    poner(e, '<span class="txt">' + esc(t) + '</span><button class="pildora' + (S.solo ? " on" : "") + '" data-acc="solo">★ Solo gangas</button>' + (S.conWallapop ? '<button class="pildora' + (S.soloEnvio ? " on" : "") + '" data-acc="envio">Solo con envío</button>' : "") + '<button class="pildora" data-acc="avisos" aria-label="Avisos de gangas nuevas">' + (S.avisos ? "🔔" : "🔕") + '</button><button class="pildora" data-acc="editar">⋯</button>');
  }
  av.style.display = S.mensaje || fallo ? "block" : "none";
  av.textContent = S.mensaje || fallo;
  var nv = $("nueva");
  $("b-ver").textContent = "v" + S.version + (S.nueva ? " ⬇︎" : ""); $("b-ver").className = "pildora" + (S.nueva ? " elegida" : "");
  nv.style.display = S.act || S.nueva ? "block" : "none";
  nv.textContent = S.act ? S.act.texto : S.nueva ? "Hay versión nueva (" + S.nueva.numero + ")" + (S.nueva.novedades.length ? ": " + S.nueva.novedades[0] : "") + " · Toca para actualizar" : "";
}
// De qué plataforma se ven los anuncios: "" son todas. Con cuántos hay de cada una, para que se note si una no trae nada.
var sitio = "";
function sitios() {
  var r = S.resumen, si = S.conWallapop && r && r.sitios.wallapop;
  if (!si) sitio = "";
  var orden = { ganga: "⇅ Ganga", precio: "⇅ Precio", nuevo: "⇅ Nuevos" }[S.orden];
  poner($("sitios"), !r ? "" : (!si ? [] : [["", "Todo", ""], ["vinted", "Vinted", r.sitios.vinted.total], ["wallapop", "Wallapop", r.sitios.wallapop.total]]).map(function (x) {
    return '<button class="pildora' + (sitio === x[0] ? " elegida" : "") + '" data-acc="sitio" data-v="' + x[0] + '">' + (x[1] + " " + x[2]).trim() + "</button>";
  }).join("") + '<button class="pildora" data-acc="orden">' + orden + "</button>");
  // de lo que ha dado esa plataforma, qué no se enseña y por qué
  var x = sitio && r.sitios[sitio];
  $("nota").textContent = x && x.total && x.descartes.length ? "De " + x.leidos + " leídos, quitados " + x.descartes.map(function (d) { return d[1] + " por " + d[0]; }).join(", ") + "." : "";
}
function ventas() {
  var v = S.ventas, h = "";
  if (v && S.resumen) h = v.lista.length ? "💰 <b>" + v.lista.length + (v.lista.length === 1 ? " vendido" : " vendidos") + "</b>" + (v.medio != null ? " · a " + euros(v.medio) + (S.resumen.porMl ? " / 100 ml" : "") : "") + " ›" : "💰 Vendidos: aún ninguno" + (v.vigilando ? " · vigilando " + v.vigilando : "") + " ›";
  poner($("ventas"), h);
  var l = S.recos || [];
  poner($("recos"), !l.length ? "" : "💡 <b>" + (l.length === 1 ? "1 recomendación" : l.length + " recomendaciones") + "</b> · hasta +" + euros(l[0].gana) + " ›");
}
function abrirRecos() {
  $("ven-titulo").textContent = "Recomendaciones";
  $("ven-cuerpo").innerHTML = '<div class="ayuda">Anuncios de todas tus búsquedas más baratos que otros iguales que ya se han vendido. Sin contar el envío.</div>' +
    S.recos.map(function (a) {
      return '<div class="ven" data-acc="abrir" data-id="' + esc(a.id) + '">' + (a.foto ? '<img alt="" src="' + esc(a.foto) + '">' : "") + '<div class="cuerpo">' + esc(a.titulo) +
        "<small>Se ha vendido a <b>" + euros(a.vendido) + "</b> (" + (a.n === 1 ? "solo 1 venta" : a.n + " ventas") + ")</small><small>Este lo pagas a <b>" + euros(a.pagas) + "</b> · " + (a.plataforma === "wallapop" ? "Wallapop" : "Vinted") + (a.envio === false ? " · solo en mano" : "") + "</small><small>" + esc(a.busqueda) + '</small></div><span class="va">+' + euros(a.gana) + "</span></div>";
    }).join("") + '<div class="ayuda">Antes de comprar, mira en el anuncio que sea el mismo y cuánto queda en el bote.</div>';
  $("ven-botones").innerHTML = '<button class="guardar" data-acc="cancelar">Cerrar</button>';
  abrirHoja("hoja-ven");
}
function abrirVentas() {
  var v = S.ventas;
  $("ven-titulo").textContent = "Vendidos";
  $("ven-cuerpo").innerHTML = '<div class="ayuda">Cuando un anuncio de esta búsqueda deja de salir, la app mira si se ha vendido (unos pocos cada vez que la abres). El precio es el que pedía: si hubo rebaja, no se sabe. Si hay algo igual más barato, sale en «Recomendaciones».</div>' +
    v.lista.map(function (a) { return '<div class="ven" data-acc="abrir" data-id="' + esc(a.id) + '">' + (a.foto ? '<img alt="" src="' + esc(a.foto) + '">' : "") + '<div class="cuerpo">' + esc(a.titulo) + "<small>" + (a.plataforma === "wallapop" ? "Wallapop" : "Vinted") + " · visto vendido " + esc(a.hace) + (a.dias != null ? " · tardó unos " + a.dias + (a.dias === 1 ? " día" : " días") : "") + "</small></div><b>" + euros(a.precio) + "</b></div>"; }).join("") +
    '<div class="ayuda">Vigilando ' + v.vigilando + " que han dejado de salir." + (v.dudas ? " Hay páginas que no entiendo: toca «Copiar pista» y pégalo en el chat." : "") + "</div>";
  $("ven-botones").innerHTML = (v.dudas ? '<button data-acc="ven-copiar">Copiar pista</button>' : "") + '<button class="guardar" data-acc="cancelar">Cerrar</button>';
  abrirHoja("hoja-ven");
}
function chapa(a) {
  if (a.descuento == null) return "";
  var p = Math.round(a.descuento * 100);
  if (p === 0) return "";
  return '<span class="chapa ' + (a.ganga ? "ganga" : p < 0 ? "caro" : "") + '">' + (a.ganga ? "★ " : "") + (p > 0 ? "−" + p : "+" + Math.abs(p)) + " %</span>";
}
function vendedor(a) {
  var t = [];
  if (a.likes != null) t.push("♥ " + a.likes);
  if (a.n != null) t.push(a.n > 0 && a.rep != null ? "Vendedor ★ " + String(a.rep).replace(".", ",") + " (" + a.n + ")" : "Vendedor sin valoraciones");
  if (a.pro) t.push("Pro");
  return t.join(" · ");
}
function esFav(id, url) { return S.favs.some(function (f) { return f.id === id || (!!url && f.url === url); }); }
function corazon(id, url) { var si = esFav(id, url); return '<button class="fav' + (si ? " on" : "") + '" data-acc="fav" data-id="' + esc(id) + '" aria-label="' + (si ? "Quitar de favoritos" : "Guardar en favoritos") + '">' + (si ? "♥" : "♡") + "</button>"; }
function favVista() {
  var h = S.favError ? '<div class="aviso" style="grid-column:1/-1">' + esc(S.favError) + "</div>" : "";
  if (!S.favs.length) h += '<div class="vacio" style="grid-column:1/-1">Todavía no hay favoritos.<br>Toca el ♡ de un anuncio, o en Vinted o Wallapop: Compartir → Copiar enlace, y aquí «Pegar enlace copiado».</div>';
  h += S.favs.map(function (a) {
    var cambio = a.fuera ? '<span class="chapa caro">Ya no está</span>' : a.cambio < 0 ? '<span class="chapa ganga">Ha bajado ' + euros(-a.cambio) + "</span>" : a.cambio > 0 ? '<span class="chapa caro">Ha subido ' + euros(a.cambio) + "</span>" : "";
    var meta = [a.marca, a.estado, a.talla ? "talla " + a.talla : ""].filter(Boolean).join(" · ");
    if (a.reservado) meta = "Reservado" + (meta ? " · " + meta : "");
    return '<a class="carta" data-acc="abrir" data-id="' + esc(a.id) + '"><div class="foto"><span class="sitio s-' + a.plataforma + '">' + (a.plataforma === "wallapop" ? "Wallapop" : "Vinted") + '</span>' + (a.img || a.foto ? '<img alt="" src="' + esc(a.img || a.foto) + '">' : "") + cambio + corazon(a.id) + '</div><div class="texto"><div class="precio">' + (a.precio == null ? "Precio sin leer" : euros(a.precio)) + '</div><div class="titulo">' + esc(a.titulo || "Anuncio " + a.id) + '</div><div class="meta">' + esc(meta) + "</div></div></a>";
  }).join("");
  poner($("fav-lista"), h);
}
function carta(a) {
  var pagas = [];
  if (a.total != null && a.total !== a.precio) pagas.push("pagas " + euros(a.total));
  if (a.ml) pagas.push(a.ml + " ml");
  else if (S.resumen && S.resumen.porMl) pagas.push("no dice los ml");
  if (a.reservado) pagas.unshift("Reservado");
  if (a.envio != null) pagas.push(a.envio ? "Envío" : "Solo en mano");
  var meta = [a.ciudad, a.publicado, a.marca, a.estado, a.talla ? "talla " + a.talla : ""].filter(Boolean).join(" · ");
  return '<a class="carta' + (a.ganga ? " ganga" : "") + '" data-acc="abrir" data-id="' + esc(a.id) + '"><div class="foto">' + (a.img ? '<img alt="" src="' + esc(a.img) + '">' : "") + (a.nuevo ? '<span class="nuevo">Nuevo</span>' : "") + chapa(a) + '<span class="sitio s-' + a.plataforma + '">' + (a.plataforma === "wallapop" ? "Wallapop" : "Vinted") + '</span><button class="comprar" data-acc="compre" data-id="' + esc(a.id) + '" aria-label="Lo he comprado">＋</button>' + corazon(a.id, a.url) + '</div><div class="texto"><div class="precio">' + euros(a.precio) + '' + (a.costaba ? "<s>" + euros(a.costaba) + "</s>" : "") + '</div><div class="pagas">' + esc(pagas.join(" · ")) + '</div>' + (a.gana > 0 ? '<div class="gana">' + (a.deVentas ? "A precio de lo vendido ganas " : "A precio normal ganas ") + euros(a.gana) + (a.plataforma === "wallapop" ? " (sin envío)" : "") + "</div>" : "") + '<div class="titulo">' + esc(a.titulo) + '</div><div class="meta">' + esc(meta) + '</div><div class="vend"></div></div></a>';
}
// Cada recuadro se hace una vez y se queda en su sitio: solo se rehace el que trae algo distinto, y los likes y el vendedor se
// escriben dentro. Si se rehicieran todos cada vez que llega un dato, las fotos parpadearían.
var CARTAS = {};
function porQueNada(r) {
  var dos = S.conWallapop && !sitio, quien = dos ? "Vinted y Wallapop" : sitio === "wallapop" ? "Wallapop" : "Vinted";
  if (sitio) r = Object.assign({}, r, r.sitios[sitio], { ejemplo: null });
  if (!r.leidos) return quien + (dos ? " no han" : " no ha") + " dado anuncios para esta búsqueda.";
  return quien + (dos ? " han" : " ha") + " dado " + r.leidos + " anuncios y ninguno pasa tus filtros: " + r.descartes.map(function (d) { return d[1] + " por " + d[0]; }).join(", ") + ".<br>Buscando «" + esc(r.buscado) + "»." +
    (r.ejemplo ? "<br>Uno quitado por la marca: «" + esc(r.ejemplo.titulo) + "», marca «" + esc(r.ejemplo.marca || "sin marca") + "»." : "") + "<br>Quita filtros en «⋯».";
}
function rejilla() {
  var r = $("rejilla"), antes = CARTAS, quedan = {}, l = S.actual ? S.lista.filter(function (a) { return (!S.solo || a.ganga) && (!S.soloEnvio || a.envio !== false) && (!sitio || a.plataforma === sitio); }) : [];
  CARTAS = {};
  if (!l.length) {
    var t = !S.actual ? "No hay búsquedas.<br>Toca «＋ Nueva» para añadir una." : !S.resumen ? (S.ocupado ? "Leyendo" + (S.conWallapop ? " en Vinted y Wallapop" : " en Vinted") + "…<br>Tarda unos segundos." : "") :
      S.soloEnvio && !S.solo && S.resumen.sinEnvio && sitio !== "vinted" ? "Ninguno se puede enviar.<br>Quita «Solo con envío» para ver todo." :
      S.solo && S.resumen.total ? "Ninguna ganga ahora mismo.<br>Quita «Solo gangas» para ver todo." : porQueNada(S.resumen);
    r.innerHTML = t ? '<div class="vacio" style="grid-column:1/-1">' + t + "</div>" : "";
    return;
  }
  l.forEach(function (a) {
    var h = carta(a), c = antes[a.id];
    if (!c || c.html !== h) { var caja = document.createElement("div"); caja.innerHTML = h; c = { html: h, nodo: caja.firstChild }; }
    CARTAS[a.id] = c; quedan[a.id] = c.nodo;
    var v = c.nodo.querySelector(".vend"), texto = vendedor(a);
    if (v.textContent !== texto) v.textContent = texto;
  });
  [].slice.call(r.children).forEach(function (n) { if (quedan[n.dataset.id] !== n) r.removeChild(n); });
  l.forEach(function (a, i) { var n = CARTAS[a.id].nodo; if (r.children[i] !== n) r.insertBefore(n, r.children[i] || null); });
}
function $(id) { return document.getElementById(id); }
var ESTADOS = __ESTADOS__, estSel = [];
function pintarEstados() {
  $("f-est").innerHTML = ESTADOS.map(function (x) { return '<button type="button" class="chip' + (estSel.indexOf(x) >= 0 ? " on" : "") + '" data-acc="estado" data-v="' + x + '">' + x + "</button>"; }).join("");
}
function abrirForm(b) {
  editando = b; borrarListo = false;
  $("f-titulo").textContent = b ? "Editar búsqueda" : "Nueva búsqueda";
  $("f-texto").value = b ? b.texto : ""; $("f-nombre").value = b ? b.nombre : ""; $("f-max").value = b ? b.maxPrecio : "";
  $("f-min").value = b ? b.minPrecio : ""; $("f-marcas").value = b ? b.marcas : ""; $("f-tallas").value = b ? b.tallas : ""; $("f-enlace").value = b ? b.enlace : ""; ponerResumen(b ? b.resumen : "");
  estSel = b ? b.estados.slice() : []; pintarEstados();
  $("f-wal").checked = b ? b.wallapop : true;
  $("f-ml").checked = b ? b.porMl : false; $("f-desc").value = b ? b.descartar : "";
  $("f-borrar").style.display = b ? "block" : "none"; $("f-borrar").textContent = "Borrar"; $("f-error").textContent = "";
  abrirHoja("hoja");
}
function abrirHoja(id) { var e = editando; cerrarForm(); editando = e; $("velo").style.display = "block"; $(id).className = "hoja abierta"; }
function cerrarForm() {
  recibido();
  $("velo").style.display = "none"; editando = null;
  ["hoja", "hoja-art", "hoja-venta", "hoja-det", "hoja-ven"].forEach(function (i) { $(i).className = "hoja"; });
}
function errorForm(m) { recibido(); $("f-error").textContent = m; }
function ponerResumen(r) { $("f-resumen").textContent = r ? "Filtros de Vinted puestos: " + r : ""; }
// Lo que vuelve de elegir en Vinted se pone en la hoja; no se guarda hasta tocar Guardar.
function ponerFiltros(c) {
  $("f-texto").value = c.texto; $("f-min").value = c.minPrecio; $("f-max").value = c.maxPrecio; $("f-marcas").value = c.marcas; $("f-tallas").value = c.tallas; $("f-enlace").value = c.enlace;
  estSel = c.estados.slice(); pintarEstados(); ponerResumen(c.resumen); $("f-error").textContent = "";
}
function campos() {
  return { id: editando ? editando.id : null, texto: $("f-texto").value, nombre: $("f-nombre").value, maxPrecio: $("f-max").value, minPrecio: $("f-min").value, estados: estSel, marcas: $("f-marcas").value, tallas: $("f-tallas").value, enlace: $("f-enlace").value, descartar: $("f-desc").value, porMl: $("f-ml").checked ? "sí" : "no", wallapop: $("f-wal").checked ? "sí" : "no" };
}
function enviarForm() {
  var c = campos();
  esperarRespuesta("f-error", "Guardando…");
  ir("guardar/" + encodeURIComponent(JSON.stringify(c)));
}
// Enseña «Guardando…» y, si la app no contesta en unos segundos, dice que no ha llegado (en vez de quedarse callada).
var relojRespuesta = null;
function esperarRespuesta(donde, texto) {
  clearTimeout(relojRespuesta);
  $(donde).textContent = texto;
  relojRespuesta = setTimeout(function () { $(donde).textContent = "La app no ha contestado (versión " + S.version + "). Cierra Vinted-Gangas del todo, ábrela otra vez e inténtalo de nuevo."; }, 4000);
}
function recibido() { clearTimeout(relojRespuesta); }

// ---- inventario ----
var filtroInv = "stock", artEd = null, artDesde = null, ventaDe = null, detId = null, borrarArt = false;
function num(t) { var x = String(t == null ? "" : t).trim().replace(",", "."); return x === "" ? NaN : parseFloat(x); }
function fmt(n) { return String(Math.round(n * 100) / 100).replace(".", ","); }
function signo(n) { return (n >= 0 ? "+" : "−") + euros(Math.abs(n)); }
function porc(x) { return x == null ? "–" : (x >= 0 ? "+" : "−") + Math.round(Math.abs(x) * 100) + " %"; }
function cuando(a) { return a.vendido ? "vendido en " + a.dias + (a.dias === 1 ? " día" : " días") : a.dias === 0 ? "comprado hoy" : "hace " + a.dias + (a.dias === 1 ? " día" : " días"); }
function tile(t, v, clase) { return '<div class="tile"><small>' + esc(t) + '</small><b class="' + (clase || "") + '">' + esc(v) + "</b></div>"; }
function invVista() {
  var I = S.inv, r = I.resumen;
  poner($("inv-res"), tile("En stock", r.stock + " · " + euros(r.invertido)) + tile("Vendido", r.vendidos + " · " + euros(r.ingresos)) +
    tile("Beneficio", signo(r.beneficio), r.beneficio > 0 ? "bien" : r.beneficio < 0 ? "mal" : "") + tile("Margen medio", porc(r.margen) + (r.diasMedios != null ? " · " + r.diasMedios + " d" : "")));
  poner($("inv-barra"), [["stock", "En stock"], ["vendido", "Vendidos"], ["todo", "Todo"]].map(function (f) { return '<button class="pildora' + (filtroInv === f[0] ? " on" : "") + '" data-acc="filtro" data-f="' + f[0] + '">' + f[1] + "</button>"; }).join("") +
    '<button class="pildora" data-acc="art-nuevo">＋ Añadir</button><button class="pildora" data-acc="art-copiar">Copiar tabla</button>');
  var l = I.articulos.filter(function (a) { return filtroInv === "todo" || (filtroInv === "stock" ? !a.vendido : a.vendido); });
  var h = I.error ? '<div class="aviso">' + esc(I.error) + "</div>" : "";
  if (!l.length) h += '<div class="vacio">' + (I.articulos.length ? "Nada en esta lista." : "Todavía no has guardado nada.<br>Toca el ＋ de un recuadro en Gangas, o «＋ Añadir».") + "</div>";
  else h += l.map(function (a) {
    var der = a.vendido ? '<span class="' + (a.beneficio >= 0 ? "bien" : "mal") + '">' + signo(a.beneficio) + "</span><small>" + porc(a.margen) + "</small>" : "En stock<small>" + euros(a.coste) + "</small>";
    return '<div class="art" data-acc="detalle" data-id="' + esc(a.id) + '"><div class="mini">' + (a.img ? '<img alt="" src="' + esc(a.img) + '">' : "") + '</div><div class="cuerpo"><div class="nom">' + esc(a.nombre) + '</div><div class="sub">Compra ' + euros(a.coste) + " · " + cuando(a) + '</div></div><div class="der">' + der + "</div></div>";
  }).join("");
  poner($("inv-lista"), h);
}
function buscarArt(id) { return S.inv.articulos.filter(function (a) { return a.id === id; })[0] || null; }
function abrirArt(a, desde) {
  artEd = a; artDesde = desde || null;
  $("a-titulo").textContent = a ? "Editar artículo" : "Lo he comprado";
  $("a-nombre").value = a ? a.nombre : desde ? desde.nombre : "";
  $("a-precio").value = a ? fmt(a.compra.precio) : desde ? fmt(desde.precio) : "";
  $("a-gastos").value = a ? (a.compra.gastos ? fmt(a.compra.gastos) : "") : desde && desde.gastos ? fmt(desde.gastos) : "";
  $("a-fecha").value = a ? a.compra.fecha : S.hoy; $("a-notas").value = a ? a.notas : ""; $("a-error").textContent = "";
  abrirHoja("hoja-art");
}
function errorArt(m) { recibido(); $("a-error").textContent = m; $("v-error").textContent = m; }
function enviarArt() {
  esperarRespuesta("a-error", "Guardando…");
  ir("art-guardar/" + encodeURIComponent(JSON.stringify({ id: artEd ? artEd.id : null, nombre: $("a-nombre").value, precio: $("a-precio").value, gastos: $("a-gastos").value, fecha: $("a-fecha").value, notas: $("a-notas").value, desde: artDesde ? artDesde.desde : null, foto: artDesde ? artDesde.foto : null, plataforma: artDesde ? artDesde.plataforma : null, url: artDesde ? artDesde.url : null })));
}
function abrirVenta(a) {
  ventaDe = a;
  $("v-titulo").textContent = a.vendido ? "Editar venta" : "Lo he vendido";
  $("v-nombre").textContent = a.nombre + " · te costó " + euros(a.coste);
  $("v-precio").value = a.venta ? fmt(a.venta.precio) : ""; $("v-gastos").value = a.venta && a.venta.gastos ? fmt(a.venta.gastos) : "";
  $("v-fecha").value = a.venta ? a.venta.fecha : S.hoy; $("v-error").textContent = ""; previoVenta();
  abrirHoja("hoja-venta");
}
function previoVenta() {
  var p = num($("v-precio").value), g = num($("v-gastos").value), el = $("v-previo");
  if (isNaN(p)) { el.textContent = ""; return; }
  var b = p - (isNaN(g) ? 0 : g) - ventaDe.coste;
  el.className = "previo " + (b >= 0 ? "bien" : "mal"); el.textContent = "Beneficio: " + signo(b) + " (" + porc(ventaDe.coste > 0 ? b / ventaDe.coste : null) + ")";
}
function enviarVenta() {
  esperarRespuesta("v-error", "Guardando…");
  ir("art-vender/" + encodeURIComponent(JSON.stringify({ id: ventaDe.id, precio: $("v-precio").value, gastos: $("v-gastos").value, fecha: $("v-fecha").value })));
}
function abrirDetalle(id) {
  var a = buscarArt(id); if (!a) return;
  detId = id; borrarArt = false;
  var h = (a.img ? '<img class="gran" alt="" src="' + esc(a.img) + '">' : "") + "<b>" + esc(a.nombre) + "</b><br>" +
    "Comprado " + (a.sitio ? "en " + a.sitio + " " : "") + "el " + esc(a.compra.fecha) + " por " + euros(a.compra.precio) + (a.compra.gastos ? " + " + euros(a.compra.gastos) + " de gastos" : "") + " (" + euros(a.coste) + " en total)";
  if (a.vendido) h += "<br>Vendido el " + esc(a.venta.fecha) + " por " + euros(a.venta.precio) + (a.venta.gastos ? " − " + euros(a.venta.gastos) + " de gastos" : "") + '<br><b class="' + (a.beneficio >= 0 ? "bien" : "mal") + '">Beneficio: ' + signo(a.beneficio) + " (" + porc(a.margen) + ") · " + cuando(a) + "</b>";
  else h += "<br>En stock " + cuando(a).replace("hace ", "desde hace ").replace("comprado hoy", "desde hoy");
  if (a.notas) h += "<br><i>" + esc(a.notas) + "</i>";
  $("det-cuerpo").innerHTML = h;
  $("det-botones").innerHTML = '<button class="borrar" id="d-borrar" data-acc="art-borrar">Borrar</button>' + (a.desde ? '<button data-acc="abrir" data-id="' + esc(a.desde) + '">Ver anuncio</button>' : "") +
    '<button data-acc="art-editar">Editar</button>' + (a.vendido ? '<button data-acc="venta-deshacer">Deshacer venta</button><button class="guardar" data-acc="venta-editar">Editar venta</button>' : '<button class="guardar" data-acc="vender">Lo vendí</button>');
  abrirHoja("hoja-det");
}
function acc(a, d) {
  if (a === "cambiar") ir("cambiar/" + encodeURIComponent(d.id));
  else if (a === "actualizar") { if (!S.ocupado) { S.ocupado = true; estado(); ir("actualizar/"); } }
  else if (a === "solo") { S.solo = !S.solo; pintar(); ir("solo/" + (S.solo ? 1 : 0)); }
  else if (a === "sitio") { sitio = d.v; pintar(); }
  else if (a === "ventas") abrirVentas();
  else if (a === "recos") abrirRecos();
  else if (a === "ven-copiar") { ir("ven-copiar/"); cerrarForm(); }
  else if (a === "orden") { S.orden = { ganga: "precio", precio: "nuevo", nuevo: "ganga" }[S.orden]; sitios(); ir("orden/" + S.orden); }
  else if (a === "avisos") { S.avisos = !S.avisos; pintar(); ir("avisos/" + (S.avisos ? 1 : 0)); }
  else if (a === "envio") { S.soloEnvio = !S.soloEnvio; pintar(); ir("envio/" + (S.soloEnvio ? 1 : 0)); }
  else if (a === "abrir") ir("abrir/" + encodeURIComponent(d.id));
  else if (a === "nueva") abrirForm(null);
  else if (a === "editar") abrirForm(S.busquedas.filter(function (b) { return b.id === S.actual; })[0] || null);
  else if (a === "cancelar") cerrarForm();
  else if (a === "guardar") enviarForm();
  else if (a === "elegir") { $("f-error").textContent = ""; ir("elegir/" + encodeURIComponent(JSON.stringify(campos()))); }
  else if (a === "estado") { var i = estSel.indexOf(d.v); if (i >= 0) estSel.splice(i, 1); else estSel.push(d.v); pintarEstados(); }
  else if (a === "actualizar-app") ir("actualizar-app/");
  else if (a === "ver") { S.vista = d.v; pintar(); ir("vista/" + d.v); }
  else if (a === "compre") { var x = S.lista.filter(function (y) { return y.id === d.id; })[0]; if (x) abrirArt(null, { desde: x.id, nombre: x.titulo, precio: x.precio, gastos: x.total != null && x.total > x.precio ? Math.round((x.total - x.precio) * 100) / 100 : 0, foto: x.foto, plataforma: x.plataforma, url: x.url }); }
  else if (a === "fav") ir("fav/" + encodeURIComponent(d.id));
  else if (a === "fav-pegar") ir("fav-pegar/");
  else if (a === "filtro") { filtroInv = d.f; invVista(); }
  else if (a === "art-nuevo") abrirArt(null, null);
  else if (a === "art-copiar") ir("art-copiar/");
  else if (a === "detalle") abrirDetalle(d.id);
  else if (a === "art-guardar") enviarArt();
  else if (a === "art-editar") abrirArt(buscarArt(detId), null);
  else if (a === "vender" || a === "venta-editar") abrirVenta(buscarArt(detId));
  else if (a === "venta-guardar") enviarVenta();
  else if (a === "venta-deshacer") { ir("art-deshacer/" + encodeURIComponent(detId)); cerrarForm(); }
  else if (a === "art-borrar") {
    if (!borrarArt) { borrarArt = true; $("d-borrar").textContent = "¿Seguro?"; return; }
    ir("art-borrar/" + encodeURIComponent(detId)); cerrarForm();
  }
  else if (a === "borrar") {
    if (!borrarListo) { borrarListo = true; $("f-borrar").textContent = "¿Seguro?"; return; }
    ir("borrar/" + encodeURIComponent(editando.id)); cerrarForm();
  }
}
document.addEventListener("click", function (ev) { var b = ev.target.closest("[data-acc]"); if (b) { ev.preventDefault(); acc(b.dataset.acc, b.dataset); } });
$("v-precio").addEventListener("input", previoVenta); $("v-gastos").addEventListener("input", previoVenta);
$("f-ml").addEventListener("change", function () { if (!editando) $("f-desc").value = this.checked ? PERFUME : ""; });
pintar(S);
</script></body></html>`;

if (typeof module !== "undefined") {
  module.exports = { versionDe, vendidoComo, recomendar, vigilar, comoEsta, resumenVentas, anuncioDeEnlace, idDeEnlace, leerFicha, leerPaginaWallapop, urlWallapop, plataformasDe, urlAnuncio, resumenFiltros, motivo, leerDetalle, leerEnlace, urlBusqueda, ESTADOS, leerAlt, leerPagina, mililitros, esLoBuscado, mediana, valorar, lineaDe, etiquetaDescuento, quitarEntidades, numero, haceTexto, esSi, idDe, crearBusqueda, sinRepetidas, estaViejo, hayVersionNueva, VERSION, fusionar, esNuevo, hoyISO, fechaValida, diasEntre, importe, idArticulo, crearArticulo, venderArticulo, costeTotal, beneficio, resumenInventario, articuloParaPagina, leerInventario, tablaInventario, paraPagina, jsonSeguro, htmlApp, vista, actual, DESCUENTO_GANGA, DESCARTAR_PERFUME };
}

// ---------- Lo que se ejecuta en el iPhone ----------

const fm = typeof FileManager !== "undefined" ? FileManager.local() : null; // en Node (pruebas) no existe
const CARPETA = fm ? fm.joinPath(fm.documentsDirectory(), "vinted-gangas") : "";
const ARCHIVO = fm ? fm.joinPath(CARPETA, "estado.json") : "";
const FOTOS = fm ? fm.joinPath(CARPETA, "fotos") : "";
const INV = fm ? fm.joinPath(CARPETA, "inventario.json") : "";
const INV_COPIA = fm ? fm.joinPath(CARPETA, "inventario-copia.json") : "";
const VENTAS = fm ? fm.joinPath(CARPETA, "ventas.json") : "";
const FAV = fm ? fm.joinPath(CARPETA, "favoritos.json") : "";
const FOTOS_FAV = fm ? fm.joinPath(CARPETA, "fotos-favoritos") : "";
const FOTOS_INV = fm ? fm.joinPath(CARPETA, "fotos-inventario") : "";

function cargar() {
  try {
    if (!fm.fileExists(CARPETA)) fm.createDirectory(CARPETA, true);
    if (!fm.fileExists(FOTOS)) fm.createDirectory(FOTOS, true);
    if (!fm.fileExists(FOTOS_INV)) fm.createDirectory(FOTOS_INV, true);
    const e = JSON.parse(fm.readString(ARCHIVO));
    if (Array.isArray(e.busquedas)) return { ...sinRepetidas(e), datos: e.datos || {}, solo: !!e.solo, soloEnvio: !!e.soloEnvio, orden: ORDENES.includes(e.orden) ? e.orden : "ganga", avisos: !!e.avisos, vista: ["inventario", "favoritos"].includes(e.vista) ? e.vista : "gangas", comprobada: Number(e.comprobada) || 0, nueva: e.nueva || null, detalles: e.detalles && typeof e.detalles === "object" ? e.detalles : {} };
  } catch (err) { /* primera vez o archivo roto: se empieza de cero */ }
  return { busquedas: BUSQUEDAS_INICIALES.map((b) => Object.assign({}, b)), actual: BUSQUEDAS_INICIALES[0].id, datos: {}, solo: false, soloEnvio: false, orden: "ganga", avisos: false, vista: "gangas", comprobada: 0, nueva: null, detalles: {} };
}

function guardar(e) {
  try {
    if (!fm.fileExists(CARPETA)) fm.createDirectory(CARPETA, true);
    fm.writeString(ARCHIVO, JSON.stringify(e));
    return true;
  } catch (err) { console.log("No se pudo guardar: " + err.message); return false; }
}

function actual(e) {
  return e.busquedas.find((b) => b.id === e.actual) || e.busquedas[0] || null;
}

// Scriptable no tiene setTimeout (es de los navegadores): sus esperas van con Timer. Con setTimeout la app se moría nada más abrirse.
const dormir = (ms) => new Promise((ok) => { Timer.schedule(ms, false, ok); });

async function bajarPagina(url, cab) {
  const req = new Request(url);
  req.timeoutInterval = 25; // sin esto espera un minuto
  req.headers = Object.assign({ "User-Agent": UA, "Accept-Language": "es-ES,es;q=0.9", Accept: "text/html,application/xhtml+xml" }, cab || {});
  const texto = await req.loadString();
  return { estado: req.response.statusCode, texto, cookies: req.response.cookies || [] };
}

// Devuelve { anuncios } o { error }. Si falla una página más allá de la primera, se queda con las que llegaron.
// «conLaPrimera» recibe los anuncios de la primera página en cuanto llegan, sin esperar a las demás.
async function leerVinted(cfg, conLaPrimera) {
  let galletas = "";
  try {
    const p = await bajarPagina("https://" + DOMINIO + "/");
    galletas = p.cookies.map((c) => c.name + "=" + c.value).join("; ");
  } catch (e) { /* se intenta igualmente */ }
  const todos = [];
  const vistos = new Set();
  for (let n = 1; n <= PAGINAS; n++) {
    if (n > 1) await dormir(1500); // sin prisas, para no parecer un robot
    const url = urlBusqueda(cfg, n);
    let r;
    try { r = await bajarPagina(url, { Cookie: galletas }); } catch (e) {
      if (n === 1) return { error: "Sin conexión con Vinted (" + e.message + ")" };
      break;
    }
    if (r.estado !== 200) { if (n === 1) return { error: "Vinted contestó " + r.estado }; break; }
    const nuevos = leerPagina(r.texto).filter((a) => !vistos.has(a.id));
    if (!nuevos.length) { if (n === 1) return { error: "No encuentro anuncios: puede que Vinted haya cambiado su página." }; break; }
    nuevos.forEach((a) => { vistos.add(a.id); todos.push(a); });
    if (n === 1 && conLaPrimera) await conLaPrimera(todos.slice());
  }
  return { anuncios: todos };
}

const CABECERAS_WALLAPOP = { Accept: "application/json, text/plain, */*", Origin: "https://es.wallapop.com", Referer: "https://es.wallapop.com/", "X-DeviceOS": "0" };
// Como leerVinted. Una primera página vacía no quiere decir que no haya más: puede traer «siguiente».
async function leerWallapop(cfg, conLaPrimera) {
  const todos = [];
  const vistos = new Set();
  let siguiente = null;
  for (let n = 1; n <= PAGINAS_WALLAPOP; n++) {
    if (n > 1) await dormir(1500);
    let r;
    try {
      r = await bajarPagina(urlWallapop(cfg, siguiente), CABECERAS_WALLAPOP);
    } catch (e) {
      if (n === 1) return { error: "Sin conexión con Wallapop (" + e.message + ")" };
      break;
    }
    if (r.estado !== 200) { if (n === 1) return { error: "Wallapop contestó " + r.estado }; break; }
    const p = leerPaginaWallapop(r.texto, cfg);
    if (!p) { if (n === 1) return { error: "No entiendo lo que contesta Wallapop: puede que haya cambiado." }; break; }
    p.anuncios.filter((a) => !vistos.has(a.id)).forEach((a) => { vistos.add(a.id); todos.push(a); });
    if (n === 1 && conLaPrimera && todos.length) await conLaPrimera(todos.slice());
    siguiente = p.siguiente;
    if (!siguiente) break;
  }
  return { anuncios: todos };
}

// Para añadir otra plataforma: su lector aquí, su nombre en PLATAFORMAS y cuándo se lee en plataformasDe.
const LECTORES = { vinted: leerVinted, wallapop: leerWallapop };

// Lee y guarda, una plataforma detrás de otra. Devuelve los fallos: [{ plataforma, error }] (lo guardado antes de esa se queda).
// Leer tarda, y mientras tanto pueden haber pasado cosas: que la búsqueda se haya borrado o ya busque otra cosa (entonces lo leído
// no es suyo), o que otra (la app abierta otra vez, el widget) haya guardado algo. Por eso se añade a lo que haya en el archivo
// AHORA, sin escribir encima todo lo que había al empezar: así se perdería una búsqueda recién guardada.
// Con «alLlegar», una búsqueda que aún no tenía nada se enseña ya con su primera página, y lo de cada plataforma según llega.
async function refrescar(e, cfg, alLlegar) {
  const suya = (x) => { const b = x.busquedas.find((y) => y.id === cfg.id); return !!b && urlBusqueda(b, 1) === urlBusqueda(cfg, 1); };
  const fallos = [];
  const sitios = plataformasDe(cfg);
  for (const p of sitios) {
    if (!suya(e)) break; // ya no es la misma búsqueda: no se pregunta más
    const r = await LECTORES[p](cfg, async (primeros) => {
      if (!alLlegar || e.datos[cfg.id] || !suya(e)) return;
      e.datos[cfg.id] = { hora: Date.now(), parcial: true, anuncios: fusionar(null, primeros, 0) };
      await alLlegar();
    });
    if (r.error) { fallos.push({ plataforma: p, error: r.error }); continue; }
    if (fallos.length && !r.anuncios.length) continue; // la otra ha fallado y esta no trae nada: no hay nada que apuntar
    const ahora = Date.now();
    const apuntar = (x) => {
      if (!suya(x)) return false;
      const antes = x.datos[cfg.id] && !x.datos[cfg.id].parcial ? x.datos[cfg.id] : null;
      const previos = antes ? antes.anuncios : [];
      // «al día» lo marca Vinted, que es de donde viene casi todo: si ha fallado, se vuelve a intentar pronto
      x.datos[cfg.id] = { hora: fallos.length && antes ? antes.hora : ahora, anuncios: previos.filter((a) => plataformaDe(a) !== p).concat(fusionar(previos.filter((a) => plataformaDe(a) === p), r.anuncios, ahora)) };
      return true;
    };
    apuntar(e);
    const archivo = cargar();
    const antes = archivo.datos[cfg.id];
    const previos = antes && !antes.parcial ? antes.anuncios.filter((a) => plataformaDe(a) === p) : [];
    if (apuntar(archivo)) {
      guardar(archivo);
      const x = cargarVentas();
      if (x && vigilar(x, cfg, previos, r.anuncios, ahora)) guardarVentas(x);
    }
    if (alLlegar && p !== sitios[sitios.length - 1]) await alLlegar();
  }
  return fallos;
}

// Lo que se dice arriba cuando algo no se ha podido leer.
function textoFallos(fallos, cfg, dato) {
  if (!fallos.length) return "";
  const que = fallos.map((f) => f.error).join(". ");
  if (fallos.length === plataformasDe(cfg).length) return "No se pudo actualizar: " + que + (dato ? " Se enseña lo último que se leyó." : "");
  const p = fallos[0].plataforma;
  const hay = dato && dato.anuncios.some((a) => plataformaDe(a) === p);
  return "No se pudo leer " + PLATAFORMAS[p] + ": " + que + (hay ? " De ahí se enseña lo último que se leyó." : " Se enseña lo demás.");
}

function vista(e, cfg) {
  const d = e.datos[cfg.id];
  if (!d) return null;
  const van = {};
  const v = valorar(d.anuncios.filter((a) => plataformaDe(a) !== "wallapop" || quiereWallapop(cfg)).map((a) => { const p = plataformaDe(a); van[p] = (van[p] || 0) + 1; return Object.assign({}, a, { puesto: van[p] }); }), cfg);
  const conEnvio = e.soloEnvio ? v.lista.filter((a) => a.envio !== false) : v.lista;
  const sitios = {};
  for (const p of plataformasDe(cfg)) {
    const suyos = d.anuncios.filter((a) => plataformaDe(a) === p);
    const cuenta = {};
    for (const a of suyos) { const m = motivo(a, cfg); if (m) cuenta[m] = (cuenta[m] || 0) + 1; }
    sitios[p] = { leidos: suyos.length, total: conEnvio.filter((a) => plataformaDe(a) === p).length, descartes: Object.entries(cuenta).sort((a, b) => b[1] - a[1]) };
  }
  return Object.assign({ hora: d.hora, sitios }, v, { lista: conEnvio, total: conEnvio.length, sinEnvio: v.lista.length - conEnvio.length });
}

// ---- fotos en el iPhone, para que salgan al instante ----
const rutaFoto = (id) => fm.joinPath(FOTOS, id + ".img");

// La foto guardada, lista para ponerla en la página (o null si aún no se ha bajado).
function fotoGuardada(id) {
  try {
    if (!fm.fileExists(rutaFoto(id))) return null;
    return "data:image/webp;base64," + fm.read(rutaFoto(id)).toBase64String();
  } catch (err) { return null; }
}

// Los anuncios que se enseñan en alguna de las búsquedas: de esos se guardan la foto y lo del vendedor.
const queSalen = (e) => e.busquedas.flatMap((b) => { const v = vista(e, b); return v ? seEnsenan(ordenar(v.lista, e.orden)) : []; });

async function bajarFoto(url, ruta) {
  try {
    const req = new Request(url);
    const foto = await req.load();
    if (req.response.statusCode === 200) fm.write(ruta, foto); // si no, sería un aviso de error guardado como foto
  } catch (err) { /* sin foto */ }
}

async function bajarFotos(e) {
  await Promise.all(queSalen(e).filter((a) => a.foto && !fm.fileExists(rutaFoto(a.id))).map((a) => bajarFoto(a.foto, rutaFoto(a.id))));
  const enUso = new Set(queSalen(e).map((a) => a.id)); // los de ahora: mientras bajaban puede haber entrado otra búsqueda
  try { // se borran las de anuncios que ya no salen
    for (const f of fm.listContents(FOTOS)) if (!enUso.has(f.replace(/\.img$/, ""))) fm.remove(fm.joinPath(FOTOS, f));
  } catch (err) { /* da igual */ }
}

// Likes y valoración del vendedor: hay que abrir la página de cada anuncio (pesa), así que se hace de uno en uno,
// con pausa, por los anuncios que se ven (primero los mejores) y se recuerda unas horas. «sigue» dice si aún hace falta:
// al cerrar la app o pasar a otra búsqueda, para (y ya no escribe nada).
async function bajarDetalles(e, alCambiar, sigue) {
  const cfg = actual(e);
  const v = cfg ? vista(e, cfg) : null;
  if (!v) return;
  const ahora = Date.now();
  const salen = new Set(queSalen(e).map((a) => a.id));
  for (const id of Object.keys(e.detalles)) if (!salen.has(id)) delete e.detalles[id]; // fuera los de anuncios que ya no salen
  const pendientes = seEnsenan(ordenar(v.lista, e.orden)).filter((a) => plataformaDe(a) === "vinted").map((a) => a.id).filter((id) => !e.detalles[id] || ahora - e.detalles[id].hora > HORAS_DETALLE * 3600000).slice(0, DETALLES_POR_VEZ);
  if (!pendientes.length) return;
  let galletas = "";
  try { galletas = (await bajarPagina("https://" + DOMINIO + "/")).cookies.map((c) => c.name + "=" + c.value).join("; "); } catch (err) { /* se intenta igualmente */ }
  let fallos = 0;
  for (let i = 0; i < pendientes.length && sigue(); i++) {
    if (i > 0) await dormir(1200);
    if (!sigue()) return;
    let r;
    try { r = await bajarPagina("https://" + DOMINIO + "/items/" + pendientes[i], { Cookie: galletas }); } catch (err) { return; }
    if (!sigue()) return;
    if (r.estado !== 200) { if (++fallos >= 2) return; continue; }
    e.detalles[pendientes[i]] = Object.assign({ hora: Date.now() }, leerDetalle(r.texto) || {}); // sin datos: se apunta igual para no insistir
    guardar(e);
    await alCambiar();
  }
}

// ---- lo vendido, en el iPhone ----
// null si el archivo está pero no se entiende: entonces no se toca.
function cargarVentas() {
  try {
    if (!fm.fileExists(VENTAS)) return { vigilados: [], ventas: [], pistas: {} };
    const x = JSON.parse(fm.readString(VENTAS));
    const bien = (v) => v && v.a && v.a.id && Number.isFinite(v.a.precio);
    if (Array.isArray(x.vigilados) && Array.isArray(x.ventas)) return { vigilados: x.vigilados.filter(bien), ventas: x.ventas.filter(bien), pistas: x.pistas || {} };
  } catch (err) { /* no se pisa */ }
  return null;
}
function guardarVentas(x) {
  try { fm.writeString(VENTAS, JSON.stringify({ version: 1, vigilados: x.vigilados, ventas: x.ventas.slice(-1000), pistas: x.pistas })); return true; } catch (err) { console.log("No se pudo guardar lo vendido: " + err.message); return false; }
}

// Mira de uno en uno, con pausa, unos pocos de los que han dejado de salir en la búsqueda que se ve.
async function mirarVendidos(e, alCambiar, sigue) {
  const cfg = actual(e);
  const hechos = new Set();
  const noQuieren = new Set(); // plataformas que no han contestado: hoy no se les pregunta más, pero a la otra sí
  let galletas = null;
  while (cfg && hechos.size < REVISIONES_POR_VEZ && sigue()) {
    const x = cargarVentas();
    if (!x) return;
    const ahora = Date.now();
    const v = x.vigilados.filter((y) => y.busqueda === cfg.id && y.proxima <= ahora && !hechos.has(y.a.id) && !noQuieren.has(plataformaDe(y.a))).sort((a, b) => b.seguro - a.seguro || a.veces - b.veces || b.hora - a.hora)[0];
    if (!v) return;
    await dormir(1500);
    if (!sigue()) return;
    hechos.add(v.a.id);
    const p = plataformaDe(v.a);
    let r = null;
    let esta = null;
    try {
      if (p === "wallapop") {
        r = await bajarPagina("https://api.wallapop.com/api/v3/items/" + v.a.id.slice(2), CABECERAS_WALLAPOP);
        esta = r.estado === 200 ? comoEsta(r.texto, p) : null;
        if (!esta) { // por si eso no lo dice (o no deja), su página
          await dormir(1500);
          r = await bajarPagina(v.a.url);
        }
      } else {
        if (galletas == null) galletas = (await bajarPagina("https://" + DOMINIO + "/")).cookies.map((c) => c.name + "=" + c.value).join("; ");
        r = await bajarPagina(urlAnuncio(v.a), { Cookie: galletas });
      }
    } catch (err) { return; } // sin conexión: otro día
    const noEsta = r.estado === 404 || r.estado === 410;
    const rechaza = r.estado !== 200 && !noEsta;
    if (!noEsta && !rechaza && !esta) esta = comoEsta(r.texto, p);
    const y = cargarVentas(); // mientras tanto puede haber escrito el widget
    if (!y) return;
    const i = y.vigilados.findIndex((z) => z.busqueda === cfg.id && z.a.id === v.a.id);
    if (i < 0) continue;
    const w = y.vigilados[i];
    if (rechaza) { noQuieren.add(p); w.proxima = Date.now() + 6 * 3600000; } // la próxima vez se empieza por otro
    else if (esta === "vendido") { y.vigilados.splice(i, 1); y.ventas.push({ busqueda: cfg.id, a: w.a, hora: Date.now() }); delete y.pistas[p]; }
    else if (noEsta) y.vigilados.splice(i, 1); // borrado: no se sabe si se vendió
    else {
      w.veces++;
      if (!esta) { w.dudas++; y.pistas[p] = pistaDe(r.texto); }
      w.proxima = Date.now() + Math.min(w.veces, 4) * 86400000; // sigue a la venta: cada vez se mira menos
      if (Date.now() - w.hora > DIAS_VIGILANDO * 86400000) y.vigilados.splice(i, 1);
    }
    guardarVentas(y);
    await alCambiar();
  }
}

// ---- inventario en el iPhone ----
// Si el archivo existe pero no se puede leer, se usa la copia de antes; si tampoco, no se toca nada y se avisa:
// guardar encima de algo que no se ha podido leer borraría lo que había.
function cargarInventario() {
  try {
    if (!fm.fileExists(INV)) return { ok: true, inv: { articulos: [] } };
    const r = leerInventario(fm.readString(INV));
    if (r) return { ok: true, inv: r };
  } catch (err) { /* se prueba con la copia */ }
  try {
    if (fm.fileExists(INV_COPIA)) {
      const r = leerInventario(fm.readString(INV_COPIA));
      if (r) return { ok: true, inv: r, aviso: "El inventario no se pudo leer y se ha recuperado la copia anterior." };
    }
  } catch (err) { /* nada */ }
  return { ok: false, inv: { articulos: [] }, aviso: "No se ha podido leer el inventario guardado. No se ha tocado nada: no se podrá guardar hasta que se arregle." };
}

function guardarInventario(inv) {
  try {
    if (fm.fileExists(INV)) fm.writeString(INV_COPIA, fm.readString(INV)); // la versión de antes, por si acaso
    fm.writeString(INV, JSON.stringify({ version: 1, articulos: inv.articulos }));
    return true;
  } catch (err) { console.log("No se pudo guardar el inventario: " + err.message); return false; }
}

const rutaFotoInv = (id) => fm.joinPath(FOTOS_INV, id + ".img");

function fotoInventario(id) {
  try {
    if (!fm.fileExists(rutaFotoInv(id))) return null;
    return "data:image/webp;base64," + fm.read(rutaFotoInv(id)).toBase64String();
  } catch (err) { return null; }
}

// La foto de lo comprado se guarda aparte: las de las búsquedas se borran cuando el anuncio ya no sale.
async function guardarFotoInv(id, desde, url) {
  try {
    if (desde && fm.fileExists(rutaFoto(desde))) fm.write(rutaFotoInv(id), fm.read(rutaFoto(desde)));
    else if (url) await bajarFoto(url, rutaFotoInv(id));
  } catch (err) { /* sin foto */ }
}

// ---- favoritos en el iPhone ----
function cargarFavoritos() {
  try {
    if (!fm.fileExists(FAV)) return { ok: true, lista: [] };
    const x = JSON.parse(fm.readString(FAV));
    if (Array.isArray(x.favoritos)) return { ok: true, lista: x.favoritos.filter((f) => f && /^(\d+|w-[\w-]+)$/.test(f.id)) };
  } catch (err) { /* no se pisa */ }
  return { ok: false, lista: [], aviso: "No se han podido leer tus favoritos. No se ha tocado el archivo." };
}
function guardarFavoritos(lista) {
  try {
    if (!fm.fileExists(CARPETA)) fm.createDirectory(CARPETA, true);
    fm.writeString(FAV, JSON.stringify({ version: 1, favoritos: lista }));
    return true;
  } catch (err) { console.log("No se pudieron guardar los favoritos: " + err.message); return false; }
}
const rutaFotoFav = (id) => fm.joinPath(FOTOS_FAV, id + ".img");
function fotoFavorito(id) {
  try { return fm.fileExists(rutaFotoFav(id)) ? "data:image/webp;base64," + fm.read(rutaFotoFav(id)).toBase64String() : null; } catch (err) { return null; }
}
async function guardarFotoFav(id, url) {
  try {
    if (!fm.fileExists(FOTOS_FAV)) fm.createDirectory(FOTOS_FAV, true);
    if (fm.fileExists(rutaFoto(id))) fm.write(rutaFotoFav(id), fm.read(rutaFoto(id)));
    else if (url) await bajarFoto(url, rutaFotoFav(id));
  } catch (err) { /* sin foto */ }
}
// Lo que dice ahora la página de un favorito. Con anuncio quitado, «fuera».
async function consultarAnuncio(f) {
  try {
    if (plataformaDe(f) === "wallapop") {
      const w = await bajarPagina(f.url);
      if (w.estado === 404 || w.estado === 410) return { fuera: true };
      return w.estado === 200 ? leerFicha(w.texto) : null;
    }
    const p = await bajarPagina("https://" + DOMINIO + "/");
    const r = await bajarPagina("https://" + DOMINIO + "/items/" + f.id, { Cookie: p.cookies.map((c) => c.name + "=" + c.value).join("; ") });
    if (r.estado === 404 || r.estado === 410) return { fuera: true };
    return r.estado === 200 ? leerFicha(r.texto) : null;
  } catch (err) { return null; }
}
// Junta lo leído con el favorito: no borra lo que ya se sabía y recuerda el precio que tenía al guardarlo.
function ponerAlDia(f, ficha) {
  const n = Object.assign({}, f, { visto: Date.now(), fuera: !!ficha.fuera });
  if (!n.titulo && ficha.titulo) n.titulo = ficha.titulo;
  if (!n.foto && ficha.foto) n.foto = ficha.foto;
  if (ficha.reservado != null) n.reservado = ficha.reservado;
  if (ficha.precio != null) { n.precio = ficha.precio; if (n.guardado == null) n.guardado = ficha.precio; }
  return n;
}
function nuevoFavorito(id, datos, enlace) {
  const d = datos || {};
  const sitio = datos || enlace || {};
  return { id, plataforma: plataformaDe(sitio), url: sitio.url || null, reservado: !!d.reservado, titulo: d.titulo || "", marca: d.marca || "", estado: d.estado || "", talla: d.talla || "", foto: d.foto || null, precio: d.precio == null ? null : d.precio, guardado: d.precio == null ? null : d.precio, visto: datos ? Date.now() : 0 };
}

// Compartido desde la app de Vinted o de Wallapop (o desde un Atajo): se guarda sin abrir nada más.
async function compartido(texto) {
  const avisar = async (titulo, mensaje) => { const a = new Alert(); a.title = titulo; a.message = mensaje; a.addAction("Vale"); await a.present(); };
  const enlace = anuncioDeEnlace(texto);
  if (!enlace) return avisar("No es un anuncio de Vinted ni de Wallapop", "He recibido: " + String(texto).slice(0, 200));
  const carga = cargarFavoritos();
  if (!carga.ok) return avisar("No se ha podido guardar", carga.aviso);
  const id = enlace.id;
  if (carga.lista.some((f) => mismoAnuncio(f, enlace))) return avisar("Ya estaba en Favoritos", "Ábrelo en Vinted-Gangas, pestaña Favoritos.");
  const ficha = await consultarAnuncio(enlace);
  const f = ponerAlDia(nuevoFavorito(id, null, enlace), ficha || {});
  if (!ficha) f.visto = 0;
  await guardarFotoFav(id, f.foto);
  if (!guardarFavoritos([...carga.lista, f])) return avisar("No se ha podido guardar", "Vuelve a intentarlo.");
  return avisar("Guardado en Favoritos", (f.titulo || "Anuncio " + id) + (f.precio == null ? "" : "\n" + dinero(f.precio)));
}

// Mira (como mucho cada cuarto de hora) si hay versión nueva; true si hay algo que enseñar o quitar.
async function comprobarVersion(e, sigue) {
  const ahora = Date.now();
  if (ahora - (e.comprobada || 0) < MINUTOS_ENTRE_COMPROBACIONES * 60000) return false;
  let texto;
  try { texto = await new Request(PUBLICADO + "manifiesto.json?t=" + ahora).loadString(); } catch (err) { return false; }
  if (!sigue()) return false;
  e.comprobada = ahora;
  const v = hayVersionNueva(texto, VERSION);
  const cambio = JSON.stringify(v) !== JSON.stringify(e.nueva || null);
  e.nueva = v;
  guardar(e);
  return cambio;
}

// Baja la versión nueva y la pone en su sitio, sin salir de la app. Hace lo mismo que Vinted-Actualizar, que se queda como está
// para cuando la app no se abra. Primero lo baja y comprueba todo; solo entonces escribe. Devuelve { que: "hecha" | "igual" | "mal", texto }.
async function instalarVersion() {
  const mal = (texto) => ({ que: "mal", texto: "No se ha podido actualizar: " + texto });
  const bajar = async (nombre) => {
    const req = new Request(PUBLICADO + nombre + "?t=" + Date.now());
    req.headers = { "Cache-Control": "no-cache" };
    req.timeoutInterval = 25;
    const t = await req.loadString();
    if (req.response.statusCode !== 200) throw new Error("GitHub contestó " + req.response.statusCode);
    return t;
  };
  let man;
  const nuevos = [];
  try {
    const texto = await bajar("manifiesto.json");
    try { man = JSON.parse(texto); } catch (err) { man = null; }
    if (!man || !Number.isInteger(man.numero) || !Array.isArray(man.scripts) || !man.scripts.some((s) => s && s.archivo === "Vinted-Gangas.js") || !man.scripts.every((s) => s && /^[A-Za-z0-9-]+\.js$/.test(s.archivo) && s.longitud > 1000)) return mal("la lista de versiones no es válida.");
    if (man.numero <= VERSION) return { que: "igual", texto: "Ya tienes la última versión (la " + VERSION + ")." };
    for (const s of man.scripts) {
      const t = await bajar(s.archivo);
      if (t.length !== s.longitud || !t.startsWith("// Vinted Finder")) return mal("ha llegado incompleta. Prueba otra vez en unos minutos; no se ha cambiado nada.");
      nuevos.push({ archivo: s.archivo, texto: t });
    }
  } catch (err) { return mal("sin conexión o GitHub no contesta (" + err.message + "). No se ha cambiado nada."); }
  try {
    const nube = FileManager.iCloud();
    for (const n of nuevos.sort((a, b) => (a.archivo === "Vinted-Gangas.js") - (b.archivo === "Vinted-Gangas.js"))) { // la app, la última
      const f = nube.fileExists(nube.joinPath(nube.documentsDirectory(), n.archivo)) ? nube : fm;
      const ruta = f.joinPath(f.documentsDirectory(), n.archivo);
      const viejo = f.fileExists(ruta) ? f.readString(ruta) : "";
      // los ajustes que Scriptable apunta arriba del archivo (icono, «Compartir») se conservan
      const ajustes = (viejo.match(/^\/\/ Variables used by Scriptable\.\n(?:\/\/ (?:These|icon-color|share-sheet|always-run)[^\n]*\n)*/) || [""])[0];
      if (viejo && n.archivo === "Vinted-Gangas.js") f.writeString(f.joinPath(f.documentsDirectory(), "Vinted-Gangas-anterior.js"), viejo);
      f.writeString(ruta, ajustes + n.texto);
    }
  } catch (err) { return mal("no se ha podido guardar (" + err.message + "). Ejecuta Vinted-Actualizar."); }
  return { que: "hecha", texto: "Versión " + man.numero + " instalada. Cierra con la ✕ y vuelve a abrir la app." };
}

// ---- la app ----
const MS_ABRIR = 700; // lo que tarda en salir la página: mandarle algo antes la deja en negro
const MS_RECOGER = 1000; // cada cuánto se le pregunta a la página si se ha tocado algo que no haya llegado

async function abrirApp(e) {
  const w = new WebView();
  let ocupado = false;
  let mensaje = "";
  const carga = cargarInventario();
  const inv = carga.inv;
  let invAviso = carga.aviso || "";
  const cargaFav = cargarFavoritos();
  let favs = cargaFav.lista;

  // Las fotos pesan: la de cada anuncio (y la de cada artículo) se manda una vez y la página la recuerda.
  const mandadas = new Set();
  const unaVez = (leer, clave) => (id) => { if (mandadas.has(clave + id)) return null; mandadas.add(clave + id); return leer(id); };
  let act = null; // cómo va la actualización de la app
  const estadoPagina = () => paraPagina(e, { act, ventas: cargarVentas(), ocupado, mensaje, nueva: e.nueva && e.nueva.numero > VERSION ? e.nueva : null, solo: e.solo, vista: e.vista, ahora: Date.now(), hoy: hoyISO(new Date()), fotoDe: unaVez(fotoGuardada, "a"), detalleDe: (id) => e.detalles[id], inv: inv.articulos, invError: invAviso, fotoInv: unaVez(fotoInventario, "i"), favs, fotoFav: unaVez(fotoFavorito, "f"), favError: cargaFav.aviso });

  // A la página se le habla desde que está a la vista (antes se queda en negro) hasta que se cierra.
  let yaSeVe, alCerrar;
  const seVe = new Promise((ok) => { yaSeVe = ok; });
  const cierre = new Promise((ok) => { alCerrar = ok; });
  let cerrada = false;
  async function mandar(js) {
    await Promise.race([seVe, cierre]);
    if (cerrada) return;
    const orden = typeof js === "function" ? js() : js; // lo de ahora, no lo de cuando se pidió
    try { await Promise.race([w.evaluateJavaScript(orden + "; 0"), cierre]); } catch (err) {
      if (cerrada) return;
      console.log("Vinted-Gangas, la página: " + err.message);
      w.evaluateJavaScript("avisar(" + jsonSeguro("Algo ha fallado: " + err.message) + "); 0").catch(() => {});
    }
  }
  const empujar = () => mandar(() => "pintar(" + jsonSeguro(estadoPagina()) + ")");

  // Un fallo nunca se queda callado: sale arriba y en el formulario que esté abierto.
  async function decirFallo(err) {
    console.log("Vinted-Gangas: " + err.message + "\n" + err.stack);
    yaSeVe(); // por si lo que ha fallado es esperar a que se vea
    const que = jsonSeguro("Algo ha fallado: " + err.message);
    await mandar("errorForm(" + que + "); errorArt(" + que + "); avisar(" + que + ")");
  }

  // Lo que va por detrás, sin que nadie lo espere. Al cerrar, el script no acaba hasta que esto acaba.
  const tareas = new Set();
  function aparte(p) {
    const t = p.catch(decirFallo).then(() => { tareas.delete(t); });
    tareas.add(t);
  }

  // Los números de likes y vendedores van apareciendo en los recuadros. Si mientras tanto se vuelve a pedir (se ha pasado a otra
  // búsqueda o ha cambiado la lista), al acabar o dejar la de antes se empieza con la que se ve.
  let conDetalles = false;
  let masDetalles = false;
  async function detalles() {
    masDetalles = true;
    if (conDetalles) return;
    conDetalles = true;
    try {
      while (masDetalles && !cerrada) {
        masDetalles = false;
        const cfg = actual(e);
        await bajarDetalles(e, empujar, () => !cerrada && actual(e) === cfg);
        if (!masDetalles) await mirarVendidos(e, empujar, () => !cerrada && !masDetalles && actual(e) === cfg); // después, para no preguntar dos cosas a la vez
      }
    } finally { conDetalles = false; }
  }
  const completar = () => { aparte(detalles()); aparte(bajarFotos(e)); }; // las fotos, para que la próxima vez salgan al instante

  // Lee la búsqueda que se ve. Se lee de una en una: si al acabar se está viendo otra (se ha guardado o se ha tocado
  // mientras tanto) y aún no se ha leído, se sigue con ella.
  async function refrescarAhora() {
    if (ocupado) return;
    ocupado = true;
    let fallos = [];
    try {
      let cfg = actual(e);
      while (cfg) {
        mensaje = ""; await empujar();
        fallos = await refrescar(e, cfg, empujar);
        favoritosLeidos(cfg, fallos);
        const ahora = actual(e);
        if (ahora === cfg) {
          mensaje = textoFallos(fallos, cfg, e.datos[cfg.id]);
          break;
        }
        cfg = ahora && !cerrada && estaViejo(e.datos[ahora.id], Date.now(), MINUTOS_VIEJO) ? ahora : null;
      }
    } finally { ocupado = false; }
    await empujar();
    if (!fallos.some((f) => f.plataforma === "vinted")) completar(); // si Vinted no contesta bien, no se le insiste
    else aparte(bajarFotos(e));
  }

  // Lo que se ve, al día: se lee si no se ha leído o hace rato; si no, se completa lo que falte.
  async function alDia() {
    const cfg = actual(e);
    if (cfg && estaViejo(e.datos[cfg.id], Date.now(), MINUTOS_VIEJO)) await refrescarAhora();
    else if (cfg) completar();
  }

  // Abre Vinted encima para filtrar con sus propios filtros, y se queda con la dirección de la última búsqueda que se vio.
  let eligiendo = false;
  async function elegir(c) {
    if (eligiendo) return;
    eligiendo = true;
    try {
      const escrito = String(c.enlace || "").trim();
      const inicio = escrito && leerEnlace(escrito).ok ? escrito : "https://" + DOMINIO + "/catalog?search_text=" + encodeURIComponent(String(c.texto || "").trim());
      const v = new WebView();
      try { await v.loadURL(inicio); } catch (err) { return mandar("errorForm(" + jsonSeguro("No se ha podido abrir Vinted: " + err.message) + ")"); }
      let abierta = true;
      let ultima = null;
      const fin = v.present(true).then(() => { abierta = false; });
      while (abierta) {
        await Promise.race([dormir(800), fin]);
        if (!abierta) break;
        try {
          const aqui = await Promise.race([v.evaluateJavaScript("location.href"), fin]);
          if (aqui && /\/(catalog|brand)/.test(aqui)) ultima = String(aqui);
        } catch (err) { /* cargando: a la siguiente */ }
      }
      const enl = ultima && ultima !== inicio ? leerEnlace(ultima) : { ok: false };
      if (!enl.ok) return mandar("errorForm(" + jsonSeguro("No he visto filtros nuevos en Vinted. La hoja sigue como estaba.") + ")");
      const tiene = (k) => enl.extra.includes(k);
      const texto = (x) => (x == null ? "" : String(x));
      await mandar("ponerFiltros(" + jsonSeguro({ texto: enl.texto, minPrecio: texto(enl.precioMin), maxPrecio: texto(enl.precioMax), estados: tiene("status_ids") ? [] : c.estados || [], marcas: tiene("brand_ids") ? "" : c.marcas || "", tallas: tiene("size_ids") ? "" : c.tallas || "", enlace: ultima, resumen: resumenFiltros(enl.extra) }) + ")");
    } finally { eligiendo = false; }
  }

  // Se vuelve a leer el archivo antes de escribir: mientras tanto se puede haber compartido algo desde Vinted.
  function cambiarFavoritos(como) {
    const c = cargarFavoritos();
    if (!c.ok) return false;
    const lista = como(c.lista);
    if (!guardarFavoritos(lista)) return false;
    favs = lista;
    return true;
  }
  // Los favoritos que salen en lo que se acaba de leer se ponen al día sin abrir su página.
  function favoritosLeidos(cfg, fallos) {
    const d = e.datos[cfg.id];
    if (!d || cerrada) return; // cerrada: puede haber otra abierta que ya sepa algo más nuevo
    const leidos = d.anuncios.filter((a) => !fallos.some((f) => f.plataforma === plataformaDe(a)));
    const suyo = (f) => leidos.find((a) => mismoAnuncio(a, f));
    if (favs.some(suyo)) cambiarFavoritos((l) => l.map((f) => { const a = suyo(f); return a ? ponerAlDia(f, a) : f; }));
  }
  const noGuarda = async () => { mensaje = "No se ha podido guardar el favorito."; await empujar(); mensaje = ""; };
  async function alternarFavorito(id, enlace) {
    let datos = null;
    for (const d of Object.values(e.datos)) datos = datos || d.anuncios.find((a) => mismoAnuncio(a, enlace || { id }));
    if (datos) id = datos.id;
    const ya = favs.find((f) => mismoAnuncio(f, datos || { id }));
    if (ya) {
      if (!cambiarFavoritos((l) => l.filter((f) => f.id !== ya.id))) return noGuarda();
      try { fm.remove(rutaFotoFav(ya.id)); } catch (err) { /* no había */ }
      return empujar();
    }
    if (!cambiarFavoritos((l) => [...l.filter((f) => f.id !== id), nuevoFavorito(id, datos, enlace)])) return noGuarda();
    await empujar();
    await guardarFotoFav(id, datos && datos.foto);
    mandadas.delete("f" + id);
    await empujar();
  }
  // En la pestaña Favoritos: se mira de uno en uno si han cambiado de precio o ya no están.
  let mirando = false;
  async function mirarFavoritos() {
    if (mirando) return;
    mirando = true;
    try {
      const hechos = new Set();
      while (!cerrada && e.vista === "favoritos") {
        const f = favs.find((x) => !hechos.has(x.id) && Date.now() - (x.visto || 0) > HORAS_DETALLE * 3600000);
        if (!f || hechos.size >= DETALLES_POR_VEZ) return;
        if (hechos.size) await dormir(1200);
        hechos.add(f.id);
        const ficha = await consultarAnuncio(f);
        if (!ficha) return;
        cambiarFavoritos((l) => l.map((x) => (x.id === f.id ? ponerAlDia(x, ficha) : x)));
        const n = favs.find((x) => x.id === f.id);
        if (n && n.foto && !fm.fileExists(rutaFotoFav(n.id))) { await guardarFotoFav(n.id, n.foto); mandadas.delete("f" + n.id); }
        await empujar();
      }
    } finally { mirando = false; }
  }

  async function atender(que, resto) {
    if (que === "abrir") {
      const leido = Object.values(e.datos).flatMap((d) => d.anuncios).find((a) => a.id === resto);
      const comprado = inv.articulos.find((a) => a.desde === resto && a.url) || favs.find((f) => f.id === resto) || ((cargarVentas() || { ventas: [] }).ventas.find((v) => v.a.id === resto) || {}).a; // ya no sale, pero se apuntó la dirección
      Safari.open(urlAnuncio(leido || { id: resto, url: comprado && comprado.url }));
    }
    else if (que === "actualizar") await refrescarAhora();
    else if (que === "elegir") await elegir(JSON.parse(resto));
    else if (que === "fav") await alternarFavorito(resto);
    else if (que === "fav-pegar") {
      const enlace = anuncioDeEnlace(Pasteboard.pasteString());
      if (!enlace) { mensaje = "En lo copiado no hay un enlace de un anuncio de Vinted o de Wallapop."; await empujar(); mensaje = ""; return; }
      if (!favs.some((f) => mismoAnuncio(f, enlace))) { await alternarFavorito(enlace.id, enlace); await mirarFavoritos(); }
    }
    else if (que === "solo") { e.solo = resto === "1"; guardar(e); }
    else if (que === "avisos") {
      e.avisos = resto === "1"; guardar(e);
      if (e.avisos) await notificar("Avisos encendidos", "Así te llegarán las gangas nuevas.", "scriptable:///run/Vinted-Gangas"); // la primera vez, el iPhone pide permiso
      mensaje = e.avisos ? "Avisos encendidos: cuando el widget encuentre una ganga nueva en la búsqueda que tengas abierta, te llega un aviso. Hace falta tener puesto el widget de Vinted-Gangas." : "Avisos apagados.";
      const dicho = mensaje;
      await empujar();
      await Promise.race([dormir(8000), cierre]); // que dé tiempo a leerlo aunque mientras lleguen likes o fotos
      if (mensaje === dicho) { mensaje = ""; await empujar(); }
    }
    else if (que === "orden") { e.orden = ORDENES.includes(resto) ? resto : "ganga"; guardar(e); await empujar(); await bajarFotos(e); }
    else if (que === "envio") { e.soloEnvio = resto === "1"; guardar(e); await empujar(); } // con otra lista: entran los que no cabían
    else if (que === "cambiar") {
      if (!e.busquedas.some((b) => b.id === resto)) return;
      e.actual = resto; guardar(e); mensaje = ""; await empujar();
      await alDia();
    } else if (que === "guardar") { // primero se guarda, y luego se le dice a la página
      let c;
      try { c = JSON.parse(resto); } catch (err) { return; }
      const anterior = c.id ? e.busquedas.find((b) => b.id === c.id) : null;
      const r = crearBusqueda(c, e.busquedas, anterior);
      if (!r.ok) return mandar("errorForm(" + jsonSeguro(r.error) + ")");
      const b = r.busqueda;
      const antes = { busquedas: e.busquedas, actual: e.actual, datos: e.datos };
      e.busquedas = anterior ? e.busquedas.map((x) => (x === anterior ? b : x)) : [...e.busquedas, b];
      e.actual = b.id;
      if (anterior && urlBusqueda(b, 1) !== urlBusqueda(anterior, 1)) { e.datos = Object.assign({}, e.datos); delete e.datos[b.id]; } // otra cosa que buscar: lo leído ya no vale
      else if (anterior && e.datos[b.id] && quiereWallapop(b) && !quiereWallapop(anterior)) e.datos = Object.assign({}, e.datos, { [b.id]: Object.assign({}, e.datos[b.id], { hora: Math.min(e.datos[b.id].hora, Date.now() - MINUTOS_VIEJO * 60000 - 1000) }) }); // falta leer Wallapop
      Object.assign(e, sinRepetidas(e)); // si ya había una igual, se va a esa
      if (!guardar(e)) { Object.assign(e, antes); return mandar("errorForm(" + jsonSeguro("No se ha podido guardar en el iPhone. Vuelve a intentarlo.") + ")"); }
      mensaje = "";
      await mandar("cerrarForm()");
      await empujar();
      await alDia();
    } else if (que === "actualizar-app") {
      if (act && act.que !== "igual" && act.que !== "mal") return; // bajándose, o ya puesta
      act = { que: "bajando", texto: "Buscando la última versión…" };
      await empujar();
      const r = act = await instalarVersion();
      if (r.que === "hecha" || r.que === "igual") { e.nueva = null; guardar(e); }
      await empujar();
      if (r.que === "hecha") return; // se queda puesto hasta que se cierre
      await Promise.race([dormir(8000), cierre]);
      if (act === r) { act = null; await empujar(); }
    } else if (que === "vista") {
      e.vista = resto === "inventario" || resto === "favoritos" ? resto : "gangas"; guardar(e);
      if (e.vista === "favoritos") aparte(mirarFavoritos());
    } else if (que === "art-guardar" || que === "art-vender") {
      let c;
      try { c = JSON.parse(resto); } catch (err) { return; }
      if (!carga.ok) return mandar("errorArt(" + jsonSeguro(invAviso) + ")");
      const hoy = hoyISO(new Date());
      const anterior = c.id ? inv.articulos.find((a) => a.id === c.id) : null;
      if (que === "art-vender" && !anterior) return;
      const r = que === "art-guardar" ? crearArticulo(c, inv.articulos, anterior, hoy, Date.now()) : venderArticulo(anterior, c, hoy);
      if (!r.ok) return mandar("errorArt(" + jsonSeguro(r.error) + ")");
      const previo = inv.articulos.slice();
      if (anterior) inv.articulos[inv.articulos.indexOf(anterior)] = r.articulo; else inv.articulos.push(r.articulo);
      if (!guardarInventario(inv)) { inv.articulos = previo; return mandar("errorArt(" + jsonSeguro("No se ha podido guardar. Vuelve a intentarlo.") + ")"); }
      invAviso = "";
      await mandar("cerrarForm()");
      if (que === "art-guardar" && !anterior && (c.desde || c.foto)) { // con la foto si ya está en el iPhone; si hay que bajarla, llega luego
        const hayFoto = guardarFotoInv(r.articulo.id, c.desde, c.foto);
        await empujar();
        await hayFoto;
        mandadas.delete("i" + r.articulo.id);
      }
      await empujar();
    } else if (que === "art-deshacer" || que === "art-borrar") {
      const a = inv.articulos.find((x) => x.id === resto);
      if (!a || !carga.ok) return;
      const previo = inv.articulos.slice();
      if (que === "art-borrar") inv.articulos.splice(inv.articulos.indexOf(a), 1);
      else inv.articulos[inv.articulos.indexOf(a)] = Object.assign({}, a, { venta: undefined });
      inv.articulos = inv.articulos.map((x) => { if (x.venta === undefined) delete x.venta; return x; });
      if (!guardarInventario(inv)) { inv.articulos = previo; mensaje = "No se ha podido guardar. Vuelve a intentarlo."; return empujar(); }
      if (que === "art-borrar") { try { fm.remove(rutaFotoInv(a.id)); } catch (err) { /* no había */ } }
      await empujar();
    } else if (que === "ven-copiar") {
      const x = cargarVentas();
      Pasteboard.copyString("Vendidos, versión " + VERSION + "\n" + Object.entries((x && x.pistas) || {}).map(([p, t]) => "── " + p + "\n" + t).join("\n"));
      mensaje = "Copiado: pégalo en el chat."; await empujar(); mensaje = "";
    } else if (que === "art-copiar") {
      Pasteboard.copyString(tablaInventario(inv.articulos));
      mensaje = "Copiado: pégalo en Excel (una fila por artículo)."; await empujar(); mensaje = "";
    } else if (que === "borrar") {
      const i = e.busquedas.findIndex((b) => b.id === resto);
      if (i < 0) return;
      e.busquedas.splice(i, 1);
      delete e.datos[resto];
      if (e.actual === resto) e.actual = e.busquedas[0] ? e.busquedas[0].id : null;
      guardar(e); mensaje = ""; await empujar();
      await alDia(); // queda otra a la vista
    }
  }

  await w.loadHTML(htmlApp(estadoPagina())); // sale al momento con lo último guardado
  // Lo que se toca en la página llega por un enlace y, por si en algún iPhone no llegara, preguntando cada segundo qué queda por hacer.
  // Cada petición lleva su número: aunque llegue por los dos sitios, se hace una vez, y a la página se le dice que ya está recogida.
  const recibidas = new Set();
  function recibir(n, peticion) {
    if (n) aparte(mandar("ack(" + n + ")"));
    if (n && recibidas.has(n)) return;
    recibidas.add(n);
    const [, que, resto] = peticion.match(/^([\w-]+)\/?(.*)$/) || [];
    if (que) aparte((async () => atender(que, decodeURIComponent(resto)))());
  }
  w.shouldAllowRequest = ({ url }) => { // después de cargar: antes cortaba la carga
    const m = String(url).match(/^vinted:\/\/([^?]*)(?:\?n=(\d+))?/);
    if (m) recibir(m[2], m[1]);
    return false; // ninguna web se abre desde aquí
  };
  async function recoger() {
    while (!cerrada) {
      await dormir(MS_RECOGER);
      if (cerrada) return;
      let quedan = null;
      try { quedan = JSON.parse(await Promise.race([w.evaluateJavaScript("pendientes()"), cierre])); } catch (err) { /* la próxima vez */ }
      for (const n of Object.keys(quedan || {})) recibir(n, quedan[n]);
    }
  }
  const presentada = w.present().then(() => { cerrada = true; alCerrar(); });
  try {
    await dormir(MS_ABRIR);
    yaSeVe();
    recoger().catch(decirFallo);
    aparte(comprobarVersion(e, () => !cerrada).then((cambio) => (cambio ? empujar() : null))); // sin esperar: no retrasa nada
    if (e.vista === "favoritos") aparte(mirarFavoritos());
    await alDia();
  } catch (err) { await decirFallo(err); }
  await presentada;
  while (tareas.size) await Promise.all([...tareas]); // lo que estuviera a medias
}

async function notificar(titulo, cuerpo, url) {
  const n = new Notification();
  n.title = titulo; n.body = cuerpo; n.openURL = url; n.sound = "default"; n.threadIdentifier = "vinted-gangas";
  await n.schedule();
}

// Un solo aviso con la mejor de las gangas que no estaban antes de «desde», o que han bajado desde entonces. Si no se puede avisar, el widget sigue.
async function avisarGangas(e, cfg, desde) {
  const v = vista(e, cfg);
  const nuevas = e.avisos && v ? v.lista.filter((a) => a.ganga && (a.visto >= desde || a.bajo >= desde)) : [];
  if (!nuevas.length) return;
  const a = nuevas[0];
  const mas = nuevas.length - 1;
  try {
    await notificar("Ganga en " + PLATAFORMAS[plataformaDe(a)] + ": " + dinero(a.precio) + " (" + etiquetaDescuento(a) + ")", a.titulo + (mas ? "\nY " + mas + " más" + " en «" + cfg.nombre + "»" : ""), mas ? "scriptable:///run/Vinted-Gangas" : urlAnuncio(a));
  } catch (err) { console.log("No se pudo avisar: " + err.message); }
}

function widget(e) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#1c1c1e");
  const cfg = actual(e);
  const v = cfg ? vista(e, cfg) : null;
  const tit = w.addText("Gangas · " + (cfg ? cfg.nombre : "sin búsquedas"));
  tit.font = Font.boldSystemFont(13); tit.textColor = Color.white();
  if (!v) {
    const x = w.addText("Todavía no se ha leído nada"); x.font = Font.systemFont(11); x.textColor = Color.gray();
    return w;
  }
  const tops = v.lista.filter((a) => a.ganga).slice(0, 3);
  if (!tops.length) {
    const x = w.addText("Ninguna ganga ahora mismo"); x.font = Font.systemFont(12); x.textColor = Color.gray();
  }
  for (const a of tops) {
    w.addSpacer(4);
    const l = w.addText(etiquetaDescuento(a) + "  " + dinero(a.precio) + " · " + a.titulo);
    l.font = Font.systemFont(11); l.textColor = Color.white(); l.lineLimit = 2;
    l.url = urlAnuncio(a);
  }
  w.addSpacer(4);
  const h = w.addText(haceTexto(Date.now() - v.hora)); h.font = Font.systemFont(9); h.textColor = Color.gray();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  return w;
}

if (typeof Script !== "undefined") (async () => {
  const e = cargar();
  const recibido = [...((args && args.urls) || []), ...((args && args.plainTexts) || [])].join(" ").trim();
  if (recibido) await compartido(recibido);
  else if (config.runsInWidget) {
    const cfg = actual(e);
    if (cfg && estaViejo(e.datos[cfg.id], Date.now(), 20)) { const desde = Date.now(); await refrescar(e, cfg); await avisarGangas(e, cfg, desde); await bajarFotos(e); }
    Script.setWidget(widget(e));
  } else {
    await abrirApp(e);
  }
  Script.complete();
})().catch(async (err) => { // si falla antes de que haya página donde decirlo, tampoco se calla
  console.log("Vinted-Gangas: " + err.message + "\n" + err.stack);
  if (config.runsInWidget) {
    const w = new ListWidget();
    w.addText("Vinted-Gangas ha fallado: " + err.message);
    Script.setWidget(w);
  } else {
    const a = new Alert();
    a.title = "Vinted-Gangas ha fallado";
    a.message = err.message;
    a.addAction("Vale");
    await a.present();
  }
  Script.complete();
});

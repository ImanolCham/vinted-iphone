// Vinted Finder · gangas.
// App para el iPhone: recuadros con foto como en Vinted, abre al instante con lo último que se leyó y se pone al día sola.
// Lee la página de búsqueda de vinted.es y la búsqueda de Wallapop, las mezcla, se queda con lo que de verdad es lo buscado
// y marca como ganga lo que está bastante por debajo del precio normal (la mediana).
// Toca un recuadro para abrir el anuncio en su sitio. Las búsquedas se añaden y se quitan desde la propia app (＋ Nueva y Editar).
// Pestaña «Inventario»: lo que compras (desde el ⋯ de un recuadro o a mano) y lo que vendes, con el beneficio de cada cosa.
// Sirve también como widget: las mejores gangas con su foto. Cada media hora lee una búsqueda (por turnos) y, si se quiere, avisa.

// ===== LO QUE SE PUEDE CAMBIAR A MANO =====
const DESCARTAR_PERFUME = ["inspire", "inspirado", "inspired", "inspiration", "dupe", "replica", "imitacion", "huile", "aceite", "muestra", "echantillon", "decant", "vacio", "vide", "empty", "caja", "box only"];
// La primera vez que se abre solo hay esta búsqueda; después se cambian desde la app.
const BUSQUEDAS_INICIALES = [
  { id: "stronger-with-you", nombre: "Stronger with You", texto: "Stronger with You", descartar: DESCARTAR_PERFUME, porMl: true, maxPrecio: null },
];
const DESCUENTO_GANGA = 0.3; // ganga = al menos un 30 % más barato que lo normal
const MINIMO_PARA_COMPARAR = 4; // con menos anuncios no se calcula lo «normal»
const MINUTOS_GALLETAS = 30;
const MINUTOS_VIEJO = 2; // al abrir, si lo guardado es más viejo, se vuelve a leer
const MOSTRAR = 40; // anuncios que se enseñan de cada plataforma por búsqueda (y otros tantos cada vez que se toca «Ver más»)
const MINUTOS_WIDGET = 20; // el widget no vuelve a leer una búsqueda antes de esto
const EN_EL_WIDGET = 6; // los anuncios que salen en el más grande
const WIDGET_A_MEDIAS = 3 * 60000; // pasado esto sin acabar, es que el iPhone lo ha cortado
const HORAS_ENTRE_COPIAS = 20;
const DIAS_QUITADO = 60; // lo que se marca como «No me interesa» no vuelve a salir en este tiempo
const PAGINAS = 2; // páginas de resultados que se leen (cada una trae unos 48 anuncios): más datos, mejor precio «normal»
const PAGINAS_WALLAPOP = 4; // las suyas son pequeñas: unos 10 anuncios y 100 veces menos peso que una de Vinted
const MINUTOS_NUEVO = 60; // un anuncio es «Nuevo» si se vio por primera vez hace menos de esto
const DOMINIO = "www.vinted.es";
const VERSION = 20; // la misma que scriptable/version.json: si hay una más nueva publicada, la app avisa
const WALLAPOP = "https://api.wallapop.com/api/v3/search?"; // contesta sin galletas ni sesión
const REVISIONES_POR_VEZ = 6; // anuncios que han dejado de salir y se miran cada vez, por si se han vendido
const DIAS_VIGILANDO = 30;
const PUBLICADO = "https://raw.githubusercontent.com/ImanolCham/vinted-iphone/main/";
const OJO = { version: 1, archivo: "ojo-1.js", largo: 4334557 }; // el que mira las fotos (carpeta ojo/): se baja una vez, si hay favoritos
const SE_PARECE = 0.5; // desde aquí se dice que se parece: en ropa, 7 de cada 10 son la misma prenda
const SE_PARECE_ALGO = 0.4; // desde aquí sale en «Parecidos», que va de más a menos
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
// La descripción no se guarda: de ella se saca la marca buscada y lo que diga del bote, de si es el original… (`senales`).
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
    anuncios.push({
      id: "w-" + it.id, plataforma: "wallapop", titulo: String(it.title).trim(), precio, total: null, marca: ((cfg && cfg.marcas) || []).find((m) => entero.includes(sinAcentos(m))) || "", estado: "", talla: "",
      foto: foto ? foto.medium || foto.small || foto.big || null : null,
      url: "https://es.wallapop.com/item/" + encodeURIComponent(it.web_slug),
      envio: env ? !!(env.item_is_shippable && env.user_allows_shipping) : null, // null = no lo dice
      ciudad: (it.location && it.location.city) || "",
      reservado: !!(it.reserved && it.reserved.flag),
      publicado: Number.isFinite(it.created_at) ? it.created_at : null,
      ...(it.description ? { leida: true } : {}), ...senales(it.title, it.description, cfg),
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
function seEnsenan(l, tope = MOSTRAR) {
  const van = {};
  return l.filter((a) => { const p = plataformaDe(a); van[p] = (van[p] || 0) + 1; return van[p] <= tope; });
}
// En qué orden se ven. «nuevo»: el orden en que los da cada plataforma (lo último primero), intercalando las dos.
// «parecido»: lo que más se parece por la foto a los favoritos; lo que aún no se ha mirado, detrás.
const ORDENES = ["ganga", "precio", "nuevo", "parecido"];
function ordenar(l, orden, cfg) {
  if (orden === "parecido") { const c = new Map(l.map((a) => { const x = seParece(a, cfg); return [a, x ? x.cuanto : -2]; })); return l.slice().sort((a, b) => apartado(a) - apartado(b) || c.get(b) - c.get(a)); }
  if (orden !== "precio" && orden !== "nuevo") return l; // ya vienen por descuento
  const cuanto = (a) => (orden === "nuevo" ? a.puesto : a.total != null ? a.total : a.precio);
  return l.slice().sort((a, b) => apartado(a) - apartado(b) || cuanto(a) - cuanto(b));
}

// ---- parecidos por la foto ----
// El ojo convierte cada foto en 160 números (en letras, para guardarlos); cuanto más iguales, más se parece lo que hay en la foto: 1 es lo mismo.
// Aquí se hacen las cuentas, que son pocas; mirar las fotos lo hace la página.
const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const ojos = { v: {}, favs: [], leidos: new Map(), ya: new Map() };
function ponerOjos(v, favs) { ojos.v = v; ojos.favs = favs; ojos.ya.clear(); }
function numerosDe(id) {
  const t = ojos.v[id];
  if (!t) return null;
  if (ojos.leidos.has(t)) return ojos.leidos.get(t);
  const n = [];
  for (let i = 0, junto = 0, bits = 0; i < t.length && t[i] !== "="; i++) {
    junto = ((junto << 6) | LETRAS.indexOf(t[i])) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; n.push((((junto >> bits) & 255) << 24) >> 24); }
  }
  const largo = Math.sqrt(n.reduce((s, x) => s + x * x, 0)) || 1;
  const r = n.map((x) => x / largo);
  ojos.leidos.set(t, r);
  return r;
}
// A qué favorito se parece más: { cuanto, id, titulo }, o null si no se ha mirado. Una búsqueda hecha desde un favorito solo mira ese.
function seParece(a, cfg) {
  const de = cfg && cfg.parecidoA;
  const clave = (de || "") + "|" + a.id;
  if (ojos.ya.has(clave)) return ojos.ya.get(clave);
  const x = numerosDe(a.id);
  let r = null;
  for (const f of x ? (de ? [ojos.favs.find((y) => y.id === de) || { id: de }] : ojos.favs) : []) {
    const y = mismoAnuncio(f, a) ? null : numerosDe(f.id);
    if (!y) continue;
    let s = 0;
    for (let i = 0; i < x.length; i++) s += x[i] * y[i];
    if (!r || s > r.cuanto) r = { cuanto: s, id: f.id, titulo: f.titulo || "" };
  }
  ojos.ya.set(clave, r);
  return r;
}
const pareceColonia = (f) => /\b(?:perfume|parfum|colonia|eau|ed[pt]|\d+\s*ml)\b|\d\s*ml\b/.test(sinAcentos(f.titulo));
// Las palabras para buscar cosas como un favorito: qué es y de qué marca. Pocas, para que salga mucho: del resto se encarga la foto.
const NO_BUSCAR = new Set(("de del la el los las un una y o a en con sin por para muy como mas su talla t size nuevo nueva nuevos nuevas new usado usada etiqueta etiquetas estado buen bueno perfecto impecable original autentico autentica precioso preciosa bonito bonita vendo ideal " +
  "perfume parfum colonia eau edp edt toilette ml caja hombre mujer unisex nino nina xs s m l xl xxl xxxl " +
  "negro negra blanco blanca gris azul marino rojo roja verde amarillo amarilla rosa marron beige crema naranja morado morada lila burdeos granate celeste claro oscuro negros negras blancos blancas grises azules rojos rojas verdes").split(" "));
function palabrasDe(f) {
  const t = String(f.titulo || "").split(/[^\p{L}\p{N}'’&-]+/u).filter(Boolean), marca = String(f.marca || "").split(/\s+/).filter(Boolean);
  const esMarca = (x) => marca.some((m) => sinAcentos(m) === sinAcentos(x));
  const nombre = pareceColonia(f) ? 4 : 1; // un perfume es su nombre entero; una prenda, con la marca basta
  let van = 0;
  const l = t.filter((x) => esMarca(x) || (!NO_BUSCAR.has(sinAcentos(x)) && !/\d/.test(x) && van < (marca.length ? nombre : Math.max(2, nombre)) && ++van));
  if (!l.some(esMarca) && !pareceColonia(f)) l.push(...marca);
  return [...new Set(l)].join(" ");
}

const apartado = (a) => !!(a.reservado || a.ojo); // lo reservado, las imitaciones y los botes vacíos van al final y no son gangas
const urlAnuncio = (a) => a.url || "https://" + DOMINIO + "/items/" + a.id;

// ---- cuánto perfume hay ----
// Lo que cabe y lo que queda se dice de mil maneras y en varios idiomas. Sin mirarlo, un bote a medias parece una ganga enorme.
const N = "(\\d+(?:\\.\\d+)?)";
const MAS_O_MENOS = "(?:\\s*(?:unos|unas|una|un|el|la|los|las|aproximadamente|aprox|mas de|casi|sobre|alrededor de|cerca de|al menos|minimo|todavia|aun|solo|de|environ|encore|plus de|circa|about|around|approx|ancora|piu di|quase|ca|~|≈|:)\\.?\\s*){0,4}\\s*";
const QUEDA = "\\b(?:quedan?|restan?|restano|restam|restent?|reste|rimane|rimangono|rimast[oi]|sobran?|conserva|contiene|tiene|remaining|noch|nog|rest)\\b" + MAS_O_MENOS;
const QUE_QUEDAN = "\\s*(?:left|remaining|restantes?|restants?|rimanenti|rimasti|que quedan?)\\b";
const USADO = "\\b(?:usad[oa]s?|gastad[oa]s?|consumid[oa]s?|faltan?|utilisee?s?|manquent?|manque|usat[oaie]|mancano?|manca|used|missing|verbraucht|gebruikt)\\b";
const LLENO = "\\b(?:llen[oa]|full|pleine?|remplie?|pien[oa]|chei[oa]|voll|gefullt|fullstand|nivel|niveau|livello|level)\\b";
// Lo que habla del precio y no del bote: «al 50 % de descuento», «a mitad de precio».
const ES_PRECIO = new RegExp(["(?:\\b(?:al|a|un)\\s+|-)?" + N + "\\s*%\\s*(?:de\\s+)?(?:descuento|dto|dcto|off|menos|rebaja\\w*|sconto|remise|desconto|discount|reduction|rabatt)\\b",
  N + "\\s*%\\s*(?:del?|du|of)?\\s*(?:su\\s+|lo\\s+)?(?:que\\b|precio|pvp|valor|coste|prix|prezzo|preco|price)", "\\b(?:descuento|dto|rebaja\\w*|oferta|sconto|remise|desconto|discount|promo\\w*)\\s*(?:del?|al|a|di|of|du)?\\s*" + N + "\\s*%",
  "\\b(?:vend\\w*|dejo|sale|compr\\w*|cuesta|vale|pag\\w*)\\b[^.,;\\n]{0,20}\\bla\\s+mitad", "\\b(?:mitad|moitie|meta|metade|half|halb\\w*)\\s+(?:de\\s+|del\\s+|du\\s+|do\\s+|the\\s+)?(?:su\\s+|lo\\s+)?(?:que|precio|valor|coste|pvp|prix|prezzo|preco|price|preis|off)\\b", "-" + N + "\\s*%"].join("|"), "g");
// Cada forma de decirlo y qué quiere decir: { queda } o { gastado } en ml, o la { parte } que queda. «de(n)»: los otros tamaños de los que se habla,
// mayores que n (en «Perfume usado 50 ml», 50 es el tamaño). Van en orden: manda la primera que vale. Las marcadas con «b» son ambiguas: en una
// descripción solo cuentan si la frase habla del bote («pago la mitad»); las marcadas con «i» se dan la vuelta detrás de «usado» («gastado un cuarto»).
const FORMAS = [
  [N + "\\s*(ml)?\\s*(?:/|\\b(?:de los|de|sobre|sur|von|out of|of|su|di|van)\\b)\\s*" + N + "\\s*ml\\b", ([n, ml, de]) => +n <= +de && (ml || n >= 10) && { queda: +n, ml: +de }], // 80/100 ml, 80 ml de 100 ml
  [N + "\\s*/\\s*" + N + "(?![\\d/%]|\\s*ml\\b)", ([n, de], mayores) => +n < +de && n >= 10 && (mayores(n).includes(+de) ? { queda: +n } : +de === 100 && { parte: n / 100 }), "b"], // «200 ml, 180/200»
  [N + "\\s*ml" + QUE_QUEDAN + "(?!\\s*\\d)", ([n]) => ({ queda: +n })],
  [QUEDA + N + "\\s*ml\\b", ([n]) => ({ queda: +n })],
  [USADO + MAS_O_MENOS + "(all'|al?)?\\s*" + N + "\\s*%", ([al, n]) => ({ parte: al && n >= 50 ? n / 100 : 1 - n / 100 })], // «usado al 80 %»: le queda el 80
  [N + "\\s*%\\s*(?:" + USADO + "|(?:vaci[oa]|vide|vuot[oa]|empty|leer|vazi[oa])\\b)", ([n]) => ({ parte: 1 - n / 100 })],
  [QUEDA + N + "\\s*%", ([n]) => ({ parte: n / 100 })],
  [N + "\\s*%(?:\\s*" + LLENO + "|" + QUE_QUEDAN + "|\\s*del? (?:producto|contenido|bote|frasco|perfume)\\b)", ([n]) => ({ parte: n / 100 })],
  [LLENO + MAS_O_MENOS + "(?:all'|al|a|au|at|zu)?\\s*" + N + "\\s*%", ([n]) => ({ parte: n / 100 })],
  ["(?:^|[^a-z])(?:all'|al|a|au|con|con el|con un)\\s*" + N + "\\s*%", ([n]) => ({ parte: n / 100 }), "b"],
  [USADO + MAS_O_MENOS + N + "\\s*ml\\b", ([n], mayores) => mayores(n).length && { gastado: +n }],
  [N + "\\s*ml\\s*" + USADO, ([n], mayores) => mayores(n).length && { gastado: +n }],
  ["(?:" + QUEDA + "|~|≈|\\baprox\\b\\.?)\\s*" + N + "(?=\\s*(?:$|[).,;!/+-]))", ([n], mayores) => n >= 10 && mayores(n).length && { queda: +n }], // «125 ml, quedan 100»
  ["\\(\\s*" + N + "\\s*ml\\b", ([n], mayores) => mayores(n).length && { queda: +n }], // «100 ml (80 ml)»
  ["(?:~|≈|\\bunos\\b|\\baprox\\b\\.?|\\benviron\\b|\\bcirca\\b)\\s*" + N + "\\s*ml\\b", ([n], mayores, esTitulo) => (!esTitulo || mayores(n).length) && { queda: +n }], // de uno entero nadie dice «unos 100 ml»
  ["\\b(?:casi|practicamente|presque|quasi|almost|nearly|fast|quase|bijna)\\s+(?:vaci[oa]|acabad[oa]|terminad[oa]|gastad[oa]|vide|vuot[oa]|empty|leer|leeg|vazi[oa])\\b|\\bquedan?\\s+(?:muy\\s+)?poc[oa]s?\\b(?!\\s+(?:stock|tiempo|unidades|espacio))|\\bultimas gotas\\b|\\breste\\s+(?:tres\\s+)?peu\\b", () => ({ parte: 0.15 })],
  ["\\b(?:mas|plus|piu|more|over|mais|(menos|moins|meno|less|under))\\b(?:\\s+(?:de|di|della|da|que|than|la)){0,2}\\s+(?:mitad|moitie|metade|meta|half)\\b", ([menos]) => ({ parte: menos ? 0.4 : 0.6 }), "bi"],
  ["\\b(?:mitad|moitie|metade|meta|halbvoll|halbleer|halfvol|a medias)\\b|\\b(?:medi[oa]|mezz[oa]|meio|meia|half|halb)\\s+(?:bote|frasco|botella|envase|tarro|perfume|llen[oa]|vaci[oa]|gastad[oa]|usad[oa]|pien[oa]|vuot[oa]|flacone|boccetta|chei[oa]|vazi[oa]|full|empty|left|bottle|used|voll|leer|flasche)\\b", () => ({ parte: 0.5 }), "bi"],
  ["(?:^|[^\\d/.])([1-9])/([2-9]|10)(?![\\d/%]|\\s*(?:ml|unidades|uds?|h|horas|dias|anos|ans|meses|veces|usos|sprays?|pulveriza\\w*|toques)\\b)", ([n, de]) => +n < +de && { parte: n / de }, "bi"],
  ["\\b(?:tres|trois|tre|three|3)\\s+(?:cuartos|cuartas partes|quarts|quarti|quarters)\\b", () => ({ parte: 0.75 }), "bi"],
  ["\\b(?:dos|deux|due|two|2)\\s+(?:tercios|terceras partes|tiers|terzi|thirds)\\b", () => ({ parte: 0.67 }), "bi"],
  ["\\b(?:un|una|one|1)\\s+(?:tercio|tercera parte|tiers|terzo|third)\\b", () => ({ parte: 0.33 }), "bi"],
  ["\\b(?:un|una|one|1)\\s+(?:cuarto|cuarta parte|quart|quarto|quarter)\\b", () => ({ parte: 0.25 }), "bi"],
  [N + "\\s*%(?=\\s*(?:$|[).,;!/+-]))", ([n], mayores, esTitulo) => esTitulo && n >= 50 && { parte: n / 100 }], // «100 ml 90 %»
].map(([re, es, dudas]) => [new RegExp(re, "g"), es, dudas || ""]);
const DEL_BOTE = new RegExp(LLENO + "|" + USADO + "|\\b(?:queda|quedan|resta|reste|restano|rimane|restam|left|bote|frasco|botella|envase|flacon|flacone|bottle|contenido|nivel|esta|tiene)\\b");
const TAMANOS = [5, 7.5, 10, 15, 20, 30, 40, 50, 60, 75, 80, 90, 100, 125, 150, 200];
const deOnzas = (n) => TAMANOS.find((x) => Math.abs(x - n * 29.57) / x < 0.06) || Math.round(n * 29.57);

// Lo que dice un texto: { ml: lo que cabe, queda, gastado, parte }, y null lo que no dice. En un título el tamaño es el primero que sale, aunque
// falte «ml»; en una descripción, si habla de varios, no se sabe cuál es. «otro»: el tamaño que ya se sabe (por el título).
function leerBote(texto, esTitulo, otro) {
  const b = { ml: null, queda: null, gastado: null, parte: null };
  let t = sinAcentos(texto).replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)\s*(?:mililitros?|millilitres?|millilitri|milliliters?|mls)\b/g, "$1 ml").replace(/(\d+(?:\.\d+)?)\s*cl\b/g, (_, n) => n * 10 + " ml")
    .replace(/\s*(?:por ciento|per cento|por cento|pour cent|percent|prozent)\b/g, "%").replace(/\b(?:mas o menos|plus ou moins|piu o meno|mais ou menos|more or less)\b/g, "aprox").replace(/(\d)\s*\+\s*(\d+\s*ml\b)/g, "$1 ml + $2"); // «100 + 15 ml»
  const conMl = /\d\s*ml\b/.test(t);
  t = t.replace(/(\d+(?:\.\d+)?)\s*(?:fl\.?\s*)?(?:oz|onzas?)\b/g, (_, n) => (conMl ? " " : deOnzas(n) + " ml")).replace(ES_PRECIO, " ");
  const tamanos = (x) => (x.match(/\d+(?:\.\d+)?\s*ml\b/g) || []).map(parseFloat).filter((n) => n >= 2 && n <= 1000);
  for (const [re, es, dudas] of FORMAS) {
    for (const m of [...t.matchAll(re)]) {
      const resto = t.slice(0, m.index) + " " + t.slice(m.index + m[0].length);
      const r = es(m.slice(1), (n) => tamanos(resto).concat(otro || []).filter((x) => x > n), esTitulo);
      if (!r || r.parte <= 0 || r.parte > 1) continue;
      if (dudas) {
        const antes = t.slice(0, m.index).split(/[.,;!?()\n]/).pop();
        if (/\b(?:estado|condicion|etat|condition|stato|nota)\s*:?\s*$/.test(antes)) continue; // «estado 8/10»
        if (!esTitulo && !DEL_BOTE.test(antes + m[0] + t.slice(m.index + m[0].length).split(/[.,;!?()\n]/)[0])) continue; // «pago la mitad»
        if (new RegExp(USADO + "[^%\\d]{0,15}$").test(antes) && dudas.includes("i")) r.parte = 1 - r.parte; // «gastado un cuarto»
      }
      if (b.queda == null && b.gastado == null && b.parte == null) Object.assign(b, r);
      t = resto;
      break;
    }
  }
  const quedan = tamanos(t);
  if (!b.ml) b.ml = esTitulo ? quedan[0] || sinUnidad(t) : new Set(quedan).size === 1 ? quedan[0] : null;
  // «200 ml 180 ml»: el otro, si es menor y no es un tamaño de los que se venden, es lo que queda
  if (esTitulo && b.queda == null && b.gastado == null && b.parte == null) b.queda = quedan.slice(1).find((n) => n < b.ml && n > 20 && !TAMANOS.includes(n)) || null;
  return b;
}
// «Stronger With You Intensely 100»: un tamaño de los de siempre, si no parece un precio, una talla o parte del nombre.
function sinUnidad(t) {
  for (const m of t.matchAll(/(^|[\s(,;:·-])(30|50|75|100|125|150|200)(?=$|[\s),.;:!·-])/g)) {
    const antes = t.slice(0, m.index + m[1].length), luego = t.slice(m.index + m[0].length);
    if (!/(?:\bn[oº°]?|\bnum|\bnumero|\btalla|\bx)\.?\s*$/.test(antes) && !/^[\s),.;:!·-]*(?:€|%|\d|(?:euros?|eur|e|ans?|anos?|unidades?|uds?|muestras?|cm|mm|gr?|x|h|horas?|puntos?)\b)/.test(luego)) return +m[2];
  }
  return null;
}

// La misma prenda se anuncia con varios nombres (y en varios idiomas).
const SINONIMOS = [["jersey", "jersei", "sueter", "pullover", "pull", "sweater", "jumper"], ["sudadera", "sweatshirt", "hoodie", "sweat"], ["zapatillas", "deportivas", "sneakers", "bambas"], ["chaqueta", "cazadora", "jacket"], ["pantalon", "pantalones", "trousers"], ["camiseta", "t-shirt", "tshirt"]];
const variantes = (p) => SINONIMOS.find((g) => g.includes(p) || g.includes(p.replace(/s$/, ""))) || [p];

// Si una palabra a descartar cuenta en este título. No cuenta si va negada («sin caja», «no es imitación»), ni si es algo que viene con el perfume
// («con su caja», «+ 2 muestras»): «caja» a secas es que se vende solo la caja.
const NEGADO = /\b(?:no|ni|sin|nada|nunca|jamas|ningun[oa]?|not|non|pas|sans|senza|ohne|kein\w*|aucune?|sem|nao|without)\b['\s]*(?:(?:es|son|esta|se|trata|vendo|tiene|tengo|lleva|incluye|trae|viene|hay|conservo|con|la|las|el|los|su|sus|de|d|del|una?|unas|unos|ninguna?|ningun|ha|est|une|des|it|is|an?|the|di)\b['\s]*){0,4}$/;
const VIENE_CON = /(?:[+&]|\b(?:con|y|e|mas|incluye|tiene|lleva|trae|conserva|with|and|avec|et|mit|und|com)\b)\s*(?:\d+\s*)?(?:(?:su|sus|la|el|una|un|unas|the|its|sa|son|mini)\s+)*$/;
const CAJA_DEL_BOTE = /^\s+(?:(?:original|blanca|nueva|abierta)\s+)?(?:original|blanca|precintada|sellada|cerrada|incluida|(?:y|\+|con)\s+(?:el\s+|su\s+)?(?:bote|frasco|botella|perfume|colonia))\b(?!\s+vaci)/; // «100 ml, caja precintada», «caja y bote»
const SOLO = /\b(?:solo|solamente|unicamente|only|just|seulement|nur)\s+(?:la\s+)?$/;
const DENTRO_DE = /\b(?:en|dans|in|nella)\s+(?:(?:su|la|una|sa|its|the|sua)\s+)*$/;
function sobra(t, palabra) {
  const d = sinAcentos(palabra);
  for (let i = d ? t.indexOf(d) : -1; i >= 0; i = t.indexOf(d, i + 1)) {
    const antes = t.slice(0, i), luego = t.slice(i + d.length);
    if (/^[a-z0-9]/.test(d) && /[a-z0-9]$/.test(antes)) continue; // «encaja» no es «caja»
    if (/[a-z0-9]$/.test(d) && /^(?!e?s\b)[a-z0-9]/.test(luego)) continue; // ni «vídeo» es «vide»
    if (NEGADO.test(antes)) continue;
    if (/^(?:caja|box|muestra|echantillon|decant)$/.test(d) && VIENE_CON.test(antes)) continue;
    if (/^(?:caja|box)$/.test(d) && (DENTRO_DE.test(antes) || (CAJA_DEL_BOTE.test(luego) && !SOLO.test(antes) && (antes.trim() || !/^\s+(?:original|blanca)/.test(luego))))) continue;
    return true;
  }
  return false;
}

// Por qué se descarta un anuncio (o null si vale). La marca va aparte del título, así que las palabras buscadas se miran en los dos.
// Lo que el anuncio no dice (la talla; en Wallapop, tampoco el estado) no sirve para descartarlo.
function motivo(a, cfg) {
  const t = sinAcentos(a.titulo);
  const marca = sinAcentos(a.marca);
  const todo = t + " " + marca;
  const palabras = (cfg.palabras || cfg.texto.split(/\s+/)).map(sinAcentos).filter(Boolean);
  if (!palabras.every((p) => variantes(p).some((x) => todo.includes(x)))) return "el título";
  if ((cfg.descartar || []).some((d) => sobra(t.replace(VIDE_DRESSING, " "), d))) return "las palabras a descartar";
  if ((cfg.maxPrecio != null && a.precio > cfg.maxPrecio) || (cfg.minPrecio != null && a.precio < cfg.minPrecio)) return "el precio";
  if ((cfg.estados || []).length && plataformaDe(a) !== "wallapop" && !cfg.estados.some((x) => sinAcentos(x) === sinAcentos(a.estado))) return "el estado";
  if ((cfg.marcas || []).length && !cfg.marcas.some((x) => todo.includes(sinAcentos(x)))) return "la marca";
  const trozos = sinAcentos(a.talla).split(/[\s/,]+/).filter(Boolean);
  if ((cfg.tallas || []).length && trozos.length && !cfg.tallas.some((x) => trozos.includes(sinAcentos(x).trim()))) return "la talla";
  return null;
}

const esLoBuscado = (a, cfg) => !motivo(a, cfg);

const redondear = (n) => Math.round(n * 100) / 100;

function mediana(valores) {
  const v = valores.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// ---- lo mismo con lo mismo ----
// Palabras que hacen que sea otro producto aunque salga en la misma búsqueda: un Intensely no vale lo que un Absolutely.
// Si falta alguna, se añade aquí. Las de cada grupo son la misma.
const VERSIONES = [["intensely", "intense"], ["absolutely", "absolu"], ["elixir"], ["parfum"], ["toilette"], ["leather"], ["oud"], ["sandalwood"], ["freeze"], ["amber"], ["tobacco"], ["only"], ["sport"], ["extreme"],
  ["royal"], ["prive"], ["lucky"], ["victory"], ["legend"], ["legion"], ["aqua"], ["platinum", "platine"], ["flame"], ["najim"], ["energy"], ["infinite"], ["night"], ["profondo"], ["profumo"], ["blush"], ["supreme"], ["neon"], ["illicit"], ["dream"], ["fantasy"], ["paradise"], ["pacific"],
  ["mujer", "woman", "women", "femme", "donna", "her", "she"], ["nino", "nina", "ninos", "ninas", "kids", "junior", "infantil", "bebe", "enfant", "bambino"], ["lote", "pack", "set", "estuche"], ["tester", "probador"], ["vacio", "vacia"], ["cosmetica"], ["recarga"]];
// En un perfume, lo que se llama igual y no lo es, dicho de otras maneras. En la ropa no se mira: «crema» es un color. Lo que viene de regalo
// («100 ml + desodorante», «en su estuche») no cambia lo que se vende.
const DE_PERFUME = [
  ["vacio", "vaci[oa]s?|vides?|empty|vuot[oa]|vazi[oa]|leeg|(?:flakon|flasche)\\s+leer|leere[rs]?\\s+\\w*(?:flakon|flasche)"], // «leer» a secas es «leer descripción»
  ["lote", "cofres?|coffrets?|kit|cofanetto|bundle"],
  ["cosmetica", "gel|espuma|afeitar|desodorantes?|deodorante?s?|deo|stick|shave|aftershave|balsamo|balm|baume|crema|cream|creme|lotion|champu|shampoo|shampooing|jabon|soap|savon|sapone|ducha|shower|douche|doccia|barba|afeitado|corporal|body|hidratante|hair|cabello|bruma|mist|brume|vela|candle|bougie|candela|ambientador"],
  ["recarga", "recargas?|refills?|recharges?|ricarica|nachfull\\w*"],
].map(([que, dicho]) => [que, new RegExp("(?:[+&]|\\b(?:con|y|e|mas|with|and|avec|et|mit|und|com|no|no esta)\\b)\\s*(?:\\d+\\s*(?:ml\\s*)?)?(?:(?:de|su|el|la|un|una|mini)\\s+)*\\b(?:" + dicho + ")\\b", "g"), new RegExp("\\b(?:" + dicho + ")\\b", "g")]);
const VARIOS = /\b(?:[2-9]|dos|tres|cuatro|cinco|seis)\s*(?:x\s*\d+(?:[.,]\d+)?\s*ml|botes|frascos|perfumes|colonias|botellas|unidades|uds|parfums|flacons|profumi|bottles)\b|(?:^|[^\d\s])\s*\bx\s*[2-9]\b(?!\s*(?:€|euro|cm|mm))/g; // «x2», «2 x 100 ml»
const VIDE_DRESSING = /\bvide[\s-]+(?:dressing|grenier|placard|armoire|maison)\b/g; // «vaciar el armario», en francés: no es que esté vacío
const OTRA_COSA = ["nino", "lote", "vacio", "cosmetica", "recarga"]; // estas, si hay pocas, no se comparan con las demás: parecerían gangas sin serlo
// Cuáles lleva un título. «Eau de parfum» y «eau de toilette» son la concentración, que muchos no ponen: no cuentan. Y «parfum» a secas
// solo es una versión detrás del nombre («Sauvage Parfum»): delante es «perfume» en francés («Parfum Sauvage»). La marca no es el nombre:
// unos la ponen delante y otros detrás («Dior Sauvage Parfum», «Sauvage Parfum Dior»).
function versionDe(titulo, cfg, marca) {
  let u = sinAcentos(titulo).replace(/eau de (parfum|toilette)|\bed[pt]\b/g, " ").replace(/\b\d{1,2}\s*(anos|ans)\b/g, " nino ").replace(VIDE_DRESSING, " ").replace(/\b(?:con|en|sin|y)\s+(?:(?:su|el|un)\s+)?estuche\b/g, " ").replace(VARIOS, " lote ");
  if (cfg.porMl) for (const [que, deRegalo, esEso] of DE_PERFUME) u = u.replace(deRegalo, " ").replace(esEso, " " + que + " ");
  const t = u.split(/[^a-z0-9]+/).filter(Boolean); // «8 años» es de niño; «años 90», no
  const buscadas = (cfg.palabras || String(cfg.texto || "").split(/\s+/)).map(sinAcentos);
  const sinMarca = buscadas.filter((x) => !sinAcentos(marca).split(/[^a-z0-9]+/).includes(x));
  const sitios = (sinMarca.length ? sinMarca : buscadas).map((x) => t.indexOf(x)).filter((i) => i >= 0);
  const nombre = sitios.length ? Math.min(...sitios) : -1;
  const son = VERSIONES.filter((g) => g.some((x) => t.includes(x)) && (g[0] !== "parfum" || t.indexOf("parfum") > nombre)).map((g) => g[0]);
  return (son.length > 1 ? son.filter((x) => x !== "parfum") : son).join("+");
}
// El bote de un anuncio: { ml: lo que cabe, queda: los ml que tiene }. Si no dice cuánto queda, se cuenta como lleno. Manda el título; lo que falte,
// lo de la descripción («mlDicho», «quedaDicho»).
function boteDe(a) {
  const t = leerBote(a.titulo, true);
  let ml = t.ml || a.mlDicho || null;
  const queda = t.queda || (ml && t.gastado < ml && t.gastado ? ml - t.gastado : null) || (ml && t.parte ? ml * t.parte : null) || a.quedaDicho || ml;
  if (queda > ml) ml = queda; // «quedan 40 ml», sin decir de cuánto
  return { ml, queda: queda === ml ? ml : Math.max(1, Math.round(queda)) };
}

// ---- lo que dice la descripción ----
// De la descripción de un anuncio solo se guardan estas señales, nunca el texto: «mlDicho» y «quedaDicho» (lo que no diga el título), «sinCaja» y
// «ojo»: "imitacion", "vacio" (se vende el bote sin perfume) o "caja" (solo la caja). Un aviso de más («ojo con las imitaciones») haría perder un
// buen anuncio: lo negado no cuenta, y «inspirado en» o «tipo» solo si detrás va el nombre de lo que se busca.
const BOTE = "(?:botes?|frascos?|botellas?|envases?|tarros?|flacons?|flacone|flaconi|boccetta|bottles?|flakon)";
const IMITACION = /\b(?:imitacion|imitation|imitazione|imitacao|replica|replique|falsificacion|falsificado|falsificada|contrefacon|contratipo|equivalencia|marca\s+blanca|fake|(dupe|clone?)|son\s+(?:unas?\s+)?(?:imitaciones|replicas|copias|dupes|falsificaciones)|(?:es|son)\s+(?:un[oa]?s?\s+)?fals[oa]s?|es\s+(?:una\s+)?(?:\w+\s+)?copia(?!\s+de\s+seguridad)|copia\s+(?:\w+\s+){0,2}?(?:del\s+original|exacta|barata|buena|identica|perfecta|china|1:1))\b([^.,;!?()\n]{0,45})/g;
const COMO_EL = /\b(?:inspirad[oa]s?|inspiracion|inspired|inspiration|inspire|ispirat[oa]|basad[oa]|tipo(?!:)|estilo|alternativa|alternative|equivalente?|similar|parecid[oa]|identic[oa]|generic[oa]|recuerda|mism[oa]\s+(?:olor|aroma|fragancia)|huele\s+(?:\w+\s+){0,2}?(?:igual|como|a)|smells?\s+like|sent\s+comme|copia\s+de)\b([^.,;!?()\n]{0,45})/g;
const NO_ORIGINAL = /\b(?:no|not|non|pas|nao)\s+(?:(?:es|son|est|is|e|sono|the|el|la|lo|un|una|an|a|totalmente)\s+|l')*original(?:e|es|s|i)?\b(?!\s+(?:la\s+|el\s+|the\s+)?(?:caja|box|packaging|bolsa|tapon|estuche))|\b(?:no\s+se|desconozco|no\s+(?:puedo\s+)?(?:garantizo|garantizar|asegurar|confirmar))\s+(?:si|que)\s+(?:es|sea)\s+(?:un\s+|el\s+|la\s+)?(?:original|autentic[oa])\b/g;
const DE_TELA = /\b(?:piel|cuero|ante|pelo|borrego|borreguito|napa|lana|seda|marmol|madera|vison|zorro|plumas|cuello|bolsillo|fur|leather|suede)\b/; // «cuello de pelo de imitación» no es una imitación
const VACIO = new RegExp("\\b" + BOTE + "\\s+((?:[a-z]+\\s+){0,3}?)(?:vaci[oa]s?|vides?|vuot[oa]|vazi[oa]|leer)\\b|\\bempty\\s+(?:[a-z]+\\s+){0,2}?bottles?\\b|\\b(?:esta|es|viene|va)\\s+(?:(?:completamente|totalmente|ya)\\s+)?vaci[oa]\\b|\\bfacti(?:ce|cio)\\b|\\b" + BOTE + "\\s+(?:[a-z]+\\s+){0,2}?(?:para\\s+rellenar|sin\\s+(?:perfume|contenido|liquido|colonia))\\b", "g");
const SOLO_CAJA = /\b(?:solo|solamente|unicamente|only|nur|seulement)\s+(?:(?:se\s+vende|vendo|es|esta|hay|the|la)\s+)*(?:caja|box|boite|scatola)\b(?!\s+(?:esta|tiene|ha|se|un|presenta|algo|abierta|rota|danada|con))|\bcajas?\s+(?:original\s+)?vacias?\b|\bcaja\s+sin\s+(?:el\s+)?(?:perfume|bote|frasco|contenido)\b|\bno\s+(?:incluye|lleva|va|viene|trae|hay)\s+(?:con\s+)?(?:el\s+)?(?:perfume|bote|frasco|colonia)\b/;
const SIN_CAJA = /\b(?:sin|without|sans|senza|sem|ohne)\s+(?:(?:la|su|the|sa|ni|tapon|bolsa|y)\s+)*(?:caja|box|boite|scatola|caixa|ovp)\b|\bno\s+(?:(?:tengo|tiene|incluye|conservo|lleva|hay|viene|con|dispongo|de|guardo|guarde|trae|la|su)\s+)+caja\b|\bcaja\s+no\s+inclu/;
const DEFECTO = /\b(?:manch(?:as?|it[ao]s?|ad[oa]s?)|agujer(?:os?|itos?)|rot[oa]s?|roturas?|desgarr\w*|rasgad\w*|descosid\w*|taras?|defect\w*|desperfectos?|bolitas|pelotillas|decolorad\w*|destenid\w*|no\s+(?:funciona|pulveriza)|le\s+falta\s+(?:un|una|el|la|algun)\s+(?:boton|tapon|tapa|etiqueta|cremallera|cordon)|stains?|holes?|taches?|trous?|macchi[ae]|buc[oh]i?)\b/g;
function ojoDe(texto, cfg) {
  const t = sinAcentos(texto);
  const busca = sinAcentos(cfg.texto); // quien busca botes vacíos o «dupe» ya sabe lo que hay
  const palabras = (cfg.palabras || busca.split(/\s+/)).concat(cfg.marcas || []).map(sinAcentos).filter((p) => p && variantes(p).length < 2);
  const nombre = palabras.some((p) => p.length > 3) ? palabras.filter((p) => p.length > 3) : palabras;
  const dice = (x) => nombre.some((p) => x.includes(p));
  // Si lo dice alguna vez sin negarlo. A «vale» le llega también lo que va antes en la frase.
  const sale = (re, vale) => { for (const m of t.matchAll(re)) { const antes = t.slice(Math.max(0, m.index - 60), m.index); if (!NEGADO.test(antes) && vale(m, antes.split(/[.,;!?()\n]/).pop())) return true; } return false; };
  if (!/imitacion|replica|dupe|clon|equivalen|inspira|tipo/.test(busca)) {
    if (sale(IMITACION, (m, antes) => !(m[1] && /^\s+(?:de|du|del|of|di|da|a|al|von)\b/.test(m[2]) && !dice(m[2]) && !/calidad|qualit/.test(m[2])) && (cfg.porMl || !DE_TELA.test(antes.slice(-25) + m[2].slice(0, 20))))) return "imitacion"; // «dupe de Baccarat», en otro perfume, no
    if (sale(COMO_EL, (m) => dice(m[1]))) return "imitacion";
    for (const m of t.matchAll(NO_ORIGINAL)) if (!/\bsi\s*$|\b(?:caja|tapon|tapa|bolsa|estuche|envoltorio|precinto|percha|embalaje|boite|box|scatola|funda|etiqueta|cordones|botones)\b[^.,;!?()\n]{0,25}$/.test(t.slice(0, m.index))) return "imitacion";
  }
  if (!/vaci|vide|empty|caja|box/.test(busca)) {
    if (cfg.porMl && sale(VACIO, (m, antes) => !/\b(?:casi|medio|no|nunca|sin)\b/.test(m[1] || "") && (m[1] != null || !/\bcaja\b/.test(antes.slice(-20))))) return "vacio";
    if (SOLO_CAJA.test(t) || /\bcaja\s+(?:esta|viene|va)\s+vacia\b/.test(t)) return "caja";
  }
  return null;
}
const ojoEn = (a, cfg) => a.ojo || (a.leida ? null : ojoDe(a.titulo, cfg)); // si aún no se ha leído la descripción, lo que diga el título
// La descripción, en la página de un anuncio de Vinted. null si no se encuentra.
function descripcionDe(html) {
  const h = String(html || "");
  const limpio = (t) => quitarEntidades(String(t || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[ \t]+/g, " ").trim() || null;
  for (const m of h.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const p = [].concat(JSON.parse(m[1])).flatMap((x) => (x && x["@graph"]) || x).find((x) => x && x["@type"] === "Product" && x.description);
      if (p) return limpio(p.description);
    } catch (err) { /* otro trozo */ }
  }
  const m = h.match(/itemprop="description"[^>]*>([\s\S]{1,6000}?)<\/(?:div|p|section)>/) || h.match(/<meta[^>]*(?:name|property)="(?:og:)?description"[^>]*content="([^"]*)"/) || h.match(/<meta[^>]*content="([^"]*)"[^>]*(?:name|property)="(?:og:)?description"/);
  return m ? limpio(m[1]) : null;
}
function senales(titulo, descripcion, cfg) {
  const s = {};
  const texto = titulo + "\n" + (descripcion || "");
  if (cfg.porMl) {
    const t = leerBote(titulo, true), d = leerBote(descripcion, false, t.ml);
    const ml = t.ml || d.ml || d.queda; // «contiene 30 ml», sin decir de cuánto
    const queda = d.queda || (ml && d.gastado && d.gastado < ml ? ml - d.gastado : null) || (ml && d.parte ? ml * d.parte : null);
    if (!t.ml && ml) s.mlDicho = ml;
    if (queda < ml && queda && !t.queda && !t.gastado && !t.parte) s.quedaDicho = Math.max(1, Math.round(queda));
  }
  const ojo = ojoDe(texto, cfg);
  if (ojo) s.ojo = ojo;
  const llano = sinAcentos(texto);
  if (SIN_CAJA.test(llano)) s.sinCaja = true;
  for (const m of llano.matchAll(DEFECTO)) {
    const antes = llano.slice(Math.max(0, m.index - 60), m.index);
    if (!NEGADO.test(antes) && !/\b(?:caja|vaqueros?|pantalon(?:es)?|jeans?)\b[^.,;!?()\n]{0,20}$/.test(antes)) { s.defecto = true; break; } // «caja rota», «vaqueros rotos»
  }
  return s;
}

const entero = (b) => !b.ml || b.queda >= b.ml * 0.9; // uno empezado no dice a cuánto se vende uno entero
// Los botes pequeños salen más caros por mililitro: 50 y 75 ml se comparan; 30 y 100, no. En lo que no va por mililitros no hay tamaño.
const parecido = (a, b) => a === b || (!!a && !!b && Math.max(a, b) / Math.min(a, b) <= 1.6);

// Devuelve los anuncios buenos con «valor» (lo que se compara), «descuento» y «ganga». Cada uno se compara con los suyos: los de su
// versión y tamaño («iguales»); si son pocos, los de su «version»; y si no, «todos». «piden» es lo que piden los otros por uno así. En un
// perfume cuenta lo que queda en el bote, no lo que cabe.
function valorar(anuncios, cfg) {
  const buenos = anuncios.filter((a) => esLoBuscado(a, cfg)).map((a) => {
    const { ml, queda } = cfg.porMl ? boteDe(a) : { ml: null, queda: null };
    const valor = cfg.porMl ? (queda ? a.precio / queda : null) : a.precio;
    const ojo = ojoEn(a, cfg);
    return Object.assign({}, a, { ml, queda, valor, version: versionDe(a.titulo, cfg, a.marca) }, ojo ? { ojo } : {});
  });
  const comparables = buenos.filter((a) => a.valor != null && entero(a) && !a.ojo);
  const normal = comparables.length >= MINIMO_PARA_COMPARAR ? mediana(comparables.map((a) => a.valor)) : null;
  const sabidos = new Map();
  const normalDe = (version, ml) => {
    const clave = version + "|" + ml;
    if (!sabidos.has(clave)) {
      const suya = comparables.filter((b) => b.version === version);
      const todos = OTRA_COSA.some((x) => version.split("+").includes(x)) ? [] : comparables;
      const [con, l] = [["iguales", suya.filter((b) => parecido(ml, b.ml))], ["version", suya], ["todos", todos]].find((g) => g[1].length >= MINIMO_PARA_COMPARAR) || ["", []];
      sabidos.set(clave, { normal: mediana(l.map((b) => b.valor)), entre: l.length, con });
    }
    return sabidos.get(clave);
  };
  const lista = buenos.map((a) => {
    const suyo = a.valor != null ? normalDe(a.version, a.ml) : { normal: null, entre: 0, con: "" };
    const descuento = suyo.normal ? 1 - a.valor / suyo.normal : null;
    const piden = suyo.normal ? redondear(suyo.normal * (a.queda || 1)) : null;
    // lo que quedaría vendiéndolo a lo normal, descontando lo que se paga (en Wallapop no se sabe el envío)
    const gana = piden != null && !a.ojo ? redondear(piden - (a.total != null ? a.total : a.precio)) : null;
    return Object.assign(a, { descuento, piden, entre: suyo.entre, con: suyo.con, gana, ganga: !apartado(a) && descuento != null && descuento >= DESCUENTO_GANGA });
  });
  lista.sort((a, b) => apartado(a) - apartado(b) || (b.descuento == null ? -9 : b.descuento) - (a.descuento == null ? -9 : a.descuento) || (a.descuento == null ? a.precio - b.precio : 0)); // los que no se pueden comparar, por precio
  const cuenta = {};
  let ejemplo = null; // un anuncio quitado por la marca, para ver qué dice Vinted de él
  for (const a of anuncios) {
    const m = motivo(a, cfg);
    if (m) cuenta[m] = (cuenta[m] || 0) + 1;
    if (m === "la marca" && !ejemplo) ejemplo = { titulo: a.titulo, marca: a.marca };
  }
  return { normal, normalDe, comparables: comparables.length, total: buenos.length, leidos: anuncios.length, ejemplo, descartes: Object.entries(cuenta).sort((a, b) => b[1] - a[1]), lista };
}

function dinero(n) {
  return n == null ? "?" : n.toFixed(2).replace(".", ",") + " €";
}

const textoBote = (a) => (!a.ml ? "" : a.queda < a.ml ? "quedan " + a.queda + " de " + a.ml + " ml" : a.ml + " ml");
function lineaDe(a, cfg) {
  const partes = [dinero(a.precio)];
  if (a.total != null && a.total !== a.precio) partes.push("pagas " + dinero(a.total));
  if (a.ml) partes.push(textoBote(a));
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
  const parecidoA = anterior ? anterior.parecidoA : /^(\d+|w-[\w-]+)$/.test(campos.parecidoA || "") ? campos.parecidoA : null;
  return { ok: true, busqueda: { id, nombre, texto, descartar: lista(campos.descartar), porMl: esSi(campos.porMl), maxPrecio: mx.v, minPrecio: mn.v, estados, marcas: lista(campos.marcas), tallas: lista(campos.tallas), extra: enl.extra, plataformas: campos.wallapop === "no" ? ["vinted"] : ["vinted", "wallapop"], ...(parecidoA ? { parecidoA } : {}) } };
}

// Dos búsquedas iguales en todo son la misma: se queda la primera, y si se estaba viendo la otra, se pasa a ella.
// (Hasta la versión 6 «Guardar» la apuntaba pero no lo decía, y cada intento dejaba otra igual.)
function sinRepetidas(e) {
  const clave = (b) => sinAcentos(JSON.stringify([b.nombre, b.texto, b.descartar || [], !!b.porMl, b.maxPrecio || 0, b.minPrecio || 0, (b.estados || []).slice().sort(), b.marcas || [], b.tallas || [], b.extra || "", quiereWallapop(b), b.parecidoA || ""]));
  const primera = new Map();
  for (const b of e.busquedas) if (!primera.has(clave(b))) primera.set(clave(b), b);
  const viendo = e.busquedas.find((b) => b.id === e.actual);
  return { busquedas: [...primera.values()], actual: viendo ? primera.get(clave(viendo)).id : e.actual };
}

const DICHO = ["leida", "sinTexto", "mlDicho", "quedaDicho", "ojo", "sinCaja", "defecto"];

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
    if (b && b.leida && plataformaDe(a) === "vinted") for (const k of DICHO) if (b[k] != null) n[k] = b[k]; // en la lista de Vinted no viene la descripción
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
  // de dónde salió, con su dirección, su marca, sus ml y los que quedaban (para saber a cuánto se vende): el anuncio dejará de estar entre los leídos
  const origen = !anterior && desde && PLATAFORMAS[c.plataforma] ? { plataforma: c.plataforma, url: /^https:\/\/es\.wallapop\.com\/item\//.test(c.url) ? c.url : null, ...(c.marca ? { marca: String(c.marca).slice(0, 60) } : {}), ...(c.ml > 0 ? { ml: +c.ml } : {}), ...(c.queda > 0 && c.queda < c.ml ? { queda: +c.queda } : {}) } : {};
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

// «hoy» (AAAA-MM-DD) es para lo ganado este mes.
function resumenInventario(arts, hoy) {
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
    esteMes: redondear(vendidos.filter((a) => hoy && a.venta.fecha.slice(0, 7) === hoy.slice(0, 7)).reduce((t, a) => t + beneficio(a), 0)),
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

// ---------- Lo que se vende ----------
// Un anuncio que deja de salir puede haberse vendido, haberse borrado o estar más atrás en la lista: hay que mirar su página.

// Junta a los vigilados los que han dejado de salir (de lo buscado) y suelta los que han vuelto. «seguro»: desaparece de en medio,
// con otros más antiguos aún en la lista; esos se miran primero. Cambia x = { vigilados, ventas } y devuelve si ha cambiado.
function vigilar(x, cfg, previos, leidos, ahora) {
  const salen = new Set(leidos.map((a) => a.id));
  const antes = x.vigilados.length;
  x.vigilados = x.vigilados.filter((v) => !(v.busqueda === cfg.id && salen.has(v.a.id)));
  const vendidos = x.ventas.length;
  x.ventas = x.ventas.filter((v) => !(v.busqueda === cfg.id && salen.has(v.a.id))); // se dio por vendido, pero sigue a la venta
  let cambia = x.vigilados.length !== antes || x.ventas.length !== vendidos;
  const ya = new Set(x.vigilados.concat(x.ventas).filter((v) => v.busqueda === cfg.id).map((v) => v.a.id));
  let ultimo = -1;
  previos.forEach((a, i) => { if (salen.has(a.id)) ultimo = i; });
  previos.forEach((a, i) => {
    if (salen.has(a.id) || ya.has(a.id) || !esLoBuscado(a, cfg) || ojoEn(a, cfg)) return;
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
  const suyas = x.ventas.filter((v) => v.busqueda === cfg.id && esLoBuscado(v.a, cfg) && !ojoEn(v.a, cfg)).sort((a, b) => b.hora - a.hora);
  const valores = ventasDe(cfg, x.ventas).map((v) => v.valor);
  const desde = (v) => v.a.publicado || v.a.visto || null; // en Vinted, cuándo se vio por primera vez
  return {
    medio: mediana(valores), cuantos: valores.length, vigilando: x.vigilados.filter((v) => v.busqueda === cfg.id).length, dudas: Object.keys(x.pistas || {}).length,
    lista: suyas.slice(0, 60).map((v) => ({ id: v.a.id, titulo: v.a.titulo, precio: v.a.precio, plataforma: plataformaDe(v.a), foto: v.a.foto, hace: haceTexto(Math.max(0, ahora - v.hora)), dias: desde(v) ? Math.max(0, Math.round((v.hora - desde(v)) / 86400000)) : null })),
  };
}

// ---------- Recomendaciones: lo que hay ahora, por menos de lo que se ha vendido ----------
const DIAS_DE_VENTAS = 90; // lo vendido hace más ya no dice a cuánto se vende
const GANANCIA_MINIMA = 5;
const esNuevoDeTienda = (a) => /^nuevo/.test(sinAcentos(a.estado)) || /precintad|sin abrir|sin estrenar/.test(sinAcentos(a.titulo));

// Las ventas que sirven para comparar en una búsqueda, con todo ya mirado: se pregunta por ellas con cada anuncio y cada vez que
// cambia algo en la pantalla, y mirar los títulos de cientos de ventas cada vez haría la app lenta.
const VENTAS_DE = new WeakMap();
function ventasDe(cfg, ventas) {
  if (!VENTAS_DE.has(ventas)) VENTAS_DE.set(ventas, new Map());
  const por = VENTAS_DE.get(ventas);
  if (!por.has(cfg)) {
    por.set(cfg, ventas.filter((v) => v.busqueda === cfg.id && esLoBuscado(v.a, cfg) && !ojoEn(v.a, cfg)).map(({ a, hora }) => {
      const { ml, queda } = cfg.porMl ? boteDe(a) : { ml: null, queda: null };
      return { id: a.id, hora, ml, valor: !cfg.porMl ? a.precio : queda && entero({ ml, queda }) ? a.precio / queda : null, version: versionDe(a.titulo, cfg, a.marca), nuevo: esNuevoDeTienda(a) };
    }).filter((v) => v.valor != null));
  }
  return por.get(cfg);
}

// A cuánto se ha vendido lo mismo que «a» (misma versión, tamaño parecido, y por lo que le queda): { precio, n } o null.
function vendidoComo(a, cfg, ventas, ahora) {
  const { ml, queda } = !cfg.porMl ? { ml: null, queda: null } : a.queda !== undefined ? a : boteDe(a);
  if (cfg.porMl && !ml) return null;
  const version = a.version != null ? a.version : versionDe(a.titulo, cfg, a.marca);
  const nuevo = esNuevoDeTienda(a);
  const valores = ventasDe(cfg, ventas).filter((v) => v.version === version && v.id !== a.id && parecido(ml, v.ml) &&
    (!v.nuevo || nuevo) && // uno sin estrenar se vende más caro
    ahora - v.hora <= DIAS_DE_VENTAS * 86400000).map((v) => v.valor * (queda || 1));
  return valores.length ? { precio: redondear(mediana(valores)), n: valores.length } : null;
}

// A cuánto se vendería algo: con bastantes ventas, lo que dicen ellas; si no, lo que piden otros (o las pocas ventas que haya).
const seVendeA = (piden, vendido) => (vendido && vendido.n >= MINIMO_PARA_COMPARAR ? { precio: vendido.precio, deVentas: true } : piden != null ? { precio: piden, deVentas: false } : vendido ? { precio: vendido.precio, deVentas: true } : null);

// A cuánto se vendería ahora algo del inventario, por las búsquedas que hablan de ello: { precio, deVentas, piden, entre, vendido, n }.
// Con { faltanMl: true } es un perfume y su nombre no dice el tamaño; con { conTope: nombre }, la única búsqueda de eso tiene precio
// máximo, y solo sabe lo que cuestan los baratos. null: no hay con qué comparar.
function valorDeArticulo(art, e, ventas, ahora) {
  const a = { id: art.desde || "", titulo: art.nombre, marca: art.marca || "", mlDicho: art.ml || null, quedaDicho: art.queda || null, estado: "", talla: "" };
  let mejor = null;
  let faltanMl = false;
  let conTope = "";
  for (const b of e.busquedas) {
    // por lo que es, no por lo que se busca para comprar (precio, estado y talla)
    if (!textoBuscado(b) || !esLoBuscado(a, { texto: b.texto, palabras: b.palabras, marcas: b.marcas, descartar: b.descartar })) continue;
    if (b.maxPrecio != null) { conTope = b.nombre; continue; }
    const { ml, queda } = b.porMl ? boteDe(a) : { ml: null, queda: null };
    if (b.porMl && !ml) { faltanMl = true; continue; }
    const v = vista(e, b);
    const otros = v ? v.normalDe(versionDe(a.titulo, b, a.marca), ml) : null;
    const hay = otros && otros.normal && otros.con !== "todos"; // con «todos» se mezclan cosas distintas: mejor no decir nada
    const piden = hay ? redondear(otros.normal * (queda || 1)) : null;
    const vendido = ventas ? vendidoComo(a, b, ventas, ahora) : null;
    const vale = seVendeA(piden, vendido);
    const fiable = (hay ? otros.entre : 0) + (vendido ? vendido.n * 10 : 0);
    if (vale && (!mejor || fiable > mejor.fiable)) mejor = { fiable, ...vale, piden, entre: hay ? otros.entre : 0, vendido: vendido ? vendido.precio : null, n: vendido ? vendido.n : 0 };
  }
  return mejor || (faltanMl ? { faltanMl: true } : conTope ? { conTope } : null);
}

// Lo que dicen de un anuncio los otros y las ventas, y lo que dejaría.
function cuentasDe(a, cfg, ventas, ahora) {
  const vendido = ventas ? vendidoComo(a, cfg, ventas, ahora) : null;
  const vale = seVendeA(a.piden, vendido);
  return { piden: a.piden, entre: a.entre, con: a.con, vendido: vendido ? vendido.precio : null, nVendidos: vendido ? vendido.n : 0, gana: vale && !a.ojo ? redondear(vale.precio - (a.total != null ? a.total : a.precio)) : null, deVentas: !!vale && vale.deVentas };
}

// De todas las búsquedas, lo que deja más dinero primero. «comprados»: ids de lo que ya está en el inventario.
function recomendar(e, ventas, ahora, comprados) {
  const van = new Map();
  for (const cfg of e.busquedas) {
    if (!ventas.some((v) => v.busqueda === cfg.id)) continue;
    const v = vista(e, cfg);
    for (const a of v ? v.lista : []) {
      if (apartado(a) || comprados.has(a.id)) continue;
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

// Las gangas y las recomendaciones de esas búsquedas juntas, sin lo ya comprado, lo que deja más dinero primero: lo del widget y los avisos.
function oportunidades(e, busquedas, ventas, ahora, comprados) {
  const recos = new Map(recomendar(Object.assign({}, e, { busquedas }), ventas, ahora, comprados).map((x) => [x.id, x.gana]));
  const van = new Map();
  for (const b of busquedas) {
    const v = vista(e, b);
    for (const a of v ? v.lista : []) {
      if (comprados.has(a.id) || van.has(a.id) || !(a.ganga || recos.has(a.id))) continue;
      const gana = cuentasDe(a, b, ventas, ahora).gana;
      van.set(a.id, Object.assign({}, a, { gana: recos.has(a.id) ? Math.max(recos.get(a.id), gana || 0) : gana }));
    }
  }
  return [...van.values()].sort((a, b) => (b.gana || 0) - (a.gana || 0));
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

// Pone al día los favoritos que están entre esos anuncios, sin abrir su página. Devuelve { lista, bajan } o null si no hay ninguno.
function favoritosEntre(favoritos, anuncios) {
  const bajan = [];
  let alguno = false;
  const nueva = favoritos.map((f) => {
    const a = anuncios.find((x) => mismoAnuncio(x, f));
    if (!a) return f;
    alguno = true;
    const n = ponerAlDia(f, a);
    if (f.precio != null && n.precio < f.precio) bajan.push({ favorito: n, antes: f.precio });
    return n;
  });
  return alguno ? { lista: nueva, bajan } : null;
}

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

// ¿Hay una versión más nueva publicada? Devuelve { numero, novedades } o null.
function hayVersionNueva(texto, actual) {
  let m;
  try { m = JSON.parse(texto); } catch (e) { return null; }
  if (!m || !Number.isInteger(m.numero) || m.numero <= actual) return null;
  return { numero: m.numero, novedades: Array.isArray(m.novedades) ? m.novedades.filter((x) => typeof x === "string").slice(0, 6) : [] };
}

// El iPhone corta un widget que gasta mucha memoria (una página de Vinted son casi 4 MB). Si la última vez no llegó a acabar, durante un
// día solo lee Wallapop, que pesa poco, y luego lo vuelve a intentar.
const esLigero = (x, ahora) => ahora - (x.ligero || 0) < 86400000 || (x.empieza > 0 && !x.acaba && ahora - x.empieza > WIDGET_A_MEDIAS);

// Lo que se le da a la página: todo ya calculado, sin nada que decidir allí.
function paraPagina(e, o) {
  const cfg = actual(e);
  const v = cfg ? vista(e, cfg) : null;
  const ventas = cfg && o.ventas ? resumenVentas(o.ventas, cfg, o.ahora) : null;
  const vendidas = o.ventas ? o.ventas.ventas : null;
  const elegidos = v ? ordenar(o.solo ? v.lista.filter((a) => a.ganga) : v.lista, e.orden, cfg) : [];
  const salen = seEnsenan(elegidos, o.mostrar);
  const faltan = {};
  for (const p of Object.keys(PLATAFORMAS)) faltan[p] = elegidos.filter((a) => plataformaDe(a) === p).length - salen.filter((a) => plataformaDe(a) === p).length;
  const gangasDe = (b) => { const x = vista(e, b); return x ? x.lista.filter((a) => a.ganga).length : 0; };
  // Los favoritos: primero los que han bajado, y al final los que ya no están.
  const cambio = (f) => (f.precio != null && f.guardado != null ? redondear(f.precio - f.guardado) : 0);
  const puesto = (f) => (f.fuera ? 2 : cambio(f) < 0 ? 0 : 1);
  const bajada = (f) => !f.fuera && f.precio != null && f.precio < (f.sabido != null ? f.sabido : f.guardado); // desde la última vez que se miró
  const favs = (o.favs || []).slice().reverse().sort((a, b) => puesto(a) - puesto(b));
  const articulos = (o.inv || []).map((a) => Object.assign(articuloParaPagina(a, o.hoy, o.fotoInv ? o.fotoInv(a.id) : null), { valor: a.venta ? null : valorDeArticulo(a, e, vendidas, o.ahora) }));
  const conValor = articulos.filter((a) => a.valor && a.valor.precio != null);
  const comoCual = (a, c) => { const x = seParece(a, c); return x && x.cuanto >= SE_PARECE ? (x.titulo ? "tu favorito «" + x.titulo + "»" : "uno de tus favoritos") : null; };
  const deLista = (a, c) => ({ id: a.id, plataforma: plataformaDe(a), url: a.url || null, envio: a.envio == null ? null : a.envio, ciudad: a.ciudad || "", reservado: !!a.reservado, abierto: !!(e.abiertos && e.abiertos[a.id]), porMl: !!c.porMl, tope: c.maxPrecio == null ? null : c.maxPrecio, como: comoCual(a, c), ...cuentasDe(a, c, vendidas, o.ahora), costaba: a.costaba || null, publicado: a.publicado ? haceTexto(Math.max(0, o.ahora - a.publicado)) : "", titulo: a.titulo, precio: a.precio, total: a.total, marca: a.marca, estado: a.estado, talla: a.talla, ml: a.ml, queda: a.queda, bote: textoBote(a), ojo: a.ojo || null, sinCaja: !!a.sinCaja, defecto: !!a.defecto, leida: a.leida ? !a.sinTexto : null, descuento: a.descuento, ganga: a.ganga, nuevo: esNuevo(a, o.ahora), foto: a.foto, img: o.fotoDe ? o.fotoDe(a.id) : null, likes: dd(a.id).likes, rep: dd(a.id).rep, n: dd(a.id).n, pro: !!dd(a.id).pro });
  // De todas las búsquedas, lo que más se parece a los favoritos, sin lo que ya se tiene.
  const losParecidos = () => {
    const van = new Map(), tengo = new Set((o.inv || []).map((a) => a.desde)), todos = o.favs || [];
    for (const b of e.busquedas) for (const a of (vista(e, b) || { lista: [] }).lista) {
      const x = van.has(a.id) || apartado(a) || tengo.has(a.id) || todos.some((f) => mismoAnuncio(f, a)) ? null : seParece(a, null);
      if (x && x.cuanto >= SE_PARECE_ALGO) van.set(a.id, { a, b, x });
    }
    return [...van.values()].sort((p, q) => q.x.cuanto - p.x.cuanto).slice(0, MOSTRAR).map(({ a, b }) => Object.assign(deLista(a, b), { como: comoCual(a, null) }));
  };
  const dd = (id) => Object.assign({ likes: null, rep: null, n: null }, (o.detalleDe && o.detalleDe(id)) || {});
  return {
    busquedas: e.busquedas.map((b) => ({ id: b.id, nombre: b.nombre, texto: b.texto, maxPrecio: b.maxPrecio == null ? "" : String(b.maxPrecio), minPrecio: b.minPrecio == null ? "" : String(b.minPrecio), estados: b.estados || [], marcas: (b.marcas || []).join(", "), tallas: (b.tallas || []).join(", "), enlace: b.extra ? "https://" + DOMINIO + "/catalog?" + b.extra : "", descartar: (b.descartar || []).join(", "), porMl: !!b.porMl, wallapop: quiereWallapop(b), parecidoA: b.parecidoA || null, resumen: resumenFiltros(b.extra), gangas: gangasDe(b) })),
    actual: cfg ? cfg.id : null,
    version: VERSION,
    solo: !!o.solo,
    soloEnvio: !!e.soloEnvio,
    avisos: !!e.avisos,
    widget: o.widget && o.widget.empieza ? { hace: haceTexto(Math.max(0, o.ahora - o.widget.empieza)), ligero: esLigero(o.widget, o.ahora) } : null,
    copia: e.copia && (e.copia.hora || e.copia.error) ? { hace: haceTexto(Math.max(0, o.ahora - e.copia.hora)), hay: !!e.copia.hora, error: e.copia.error || "" } : null,
    orden: e.orden || "ganga",
    conWallapop: !!cfg && plataformasDe(cfg).includes("wallapop"),
    ocupado: !!o.ocupado,
    mensaje: o.mensaje || "",
    vista: ["inventario", "favoritos"].includes(o.vista) ? o.vista : "gangas",
    favs: favs.map((f) => ({ id: f.id, plataforma: plataformaDe(f), url: f.url || null, reservado: !!f.reservado, titulo: f.titulo, precio: f.precio, marca: f.marca || "", estado: f.estado || "", talla: f.talla || "", foto: f.foto || null, img: o.fotoFav ? o.fotoFav(f.id) : null, fuera: !!f.fuera, cambio: cambio(f), bajada: bajada(f), buscar: palabrasDe(f), colonia: pareceColonia(f) })),
    favError: o.favError || "",
    hoy: o.hoy,
    nueva: o.nueva || null,
    act: o.act || null,
    ventas: ventas && Object.assign({}, ventas, { medio: ventas.medio == null ? null : ventas.medio * (cfg.porMl ? 100 : 1) }),
    recos: vendidas ? recomendar(e, vendidas, o.ahora, new Set((o.inv || []).map((a) => a.desde).filter(Boolean))) : [],
    inv: { error: o.invError || "", resumen: Object.assign(resumenInventario(o.inv || [], o.hoy), { vale: redondear(conValor.reduce((t, a) => t + a.valor.precio, 0)), conValor: conValor.length }), articulos: articulos.sort((a, b) => (b.venta ? b.venta.fecha : b.compra.fecha).localeCompare(a.venta ? a.venta.fecha : a.compra.fecha)) },
    resumen: v ? { nuevos: v.lista.filter((a) => esNuevo(a, o.ahora)).length, total: v.total, leidos: v.leidos, tope: cfg.maxPrecio == null ? null : cfg.maxPrecio, sinEnvio: v.sinEnvio, quitados: v.quitados, sitios: v.sitios, descartes: v.descartes, ejemplo: v.ejemplo, buscado: cfg.texto, normal: v.normal == null ? null : (cfg.porMl ? v.normal * 100 : v.normal), porMl: !!cfg.porMl, hace: haceTexto(o.ahora - v.hora), gangas: v.lista.filter((a) => a.ganga).length } : null,
    faltan,
    lista: salen.map((a) => deLista(a, cfg)),
    parecidos: o.vista === "favoritos" ? losParecidos() : [],
    ojo: o.ojo || null,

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
:root{--fondo:#F4F5F4;--hoja:#fff;--tinta:#161A18;--tenue:#68726D;--linea:#DEE3E0;--acento:#007782;--ganga:#15803D;--caro:#B5341F;--chip:#E6EBE8;--t-acento:#007782;--t-bien:#15803D;--t-mal:#B5341F;--t-amor:#C2264A;--abajo:max(16px,env(safe-area-inset-bottom));color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--fondo:#0E1110;--hoja:#191E1C;--tinta:#E6EAE8;--tenue:#99A39E;--linea:#2B3330;--chip:#252D2A;--t-acento:#4CC9D2;--t-bien:#4ADE80;--t-mal:#FF8F7A;--t-amor:#FF7D92}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
body{margin:0;background:var(--fondo);color:var(--tinta);font:15px/1.3 -apple-system,system-ui,sans-serif;padding-bottom:calc(66px + var(--abajo))}
body.quieto{overflow:hidden}
header{position:sticky;top:-50px;z-index:5;background:var(--fondo);padding:66px 12px 6px;border-bottom:1px solid var(--linea)}
header .fila{height:42px;transition:opacity .15s}header.bajado .fila{opacity:0;pointer-events:none}
.tabs{position:fixed;left:0;right:0;bottom:0;z-index:8;display:flex;background:var(--hoja);border-top:1px solid var(--linea);padding:6px 8px var(--abajo)}
.tab{position:relative;flex:1;min-height:48px;font-size:11px;font-weight:600;color:var(--tenue)}
.tab svg{display:block;width:24px;height:24px;margin:0 auto 2px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
.tab.on{color:var(--t-acento)}
.tab.avisa::after{content:"";position:absolute;left:calc(50% + 9px);top:2px;width:10px;height:10px;border-radius:5px;background:var(--t-bien)}
.fila{display:flex;align-items:center;gap:8px}
h1{margin:0;font-size:26px;letter-spacing:-.3px;flex:1}
button{font:inherit;color:inherit;border:0;background:none;padding:0}
button:active,.carta:active,.art:active,.ven:active{opacity:.65}
#b-ver:not(.elegida){background:none;color:var(--tenue)}
.icono{width:38px;height:38px;border-radius:19px;background:var(--chip);font-size:18px}
.icono.gira{animation:gira 1s linear infinite}
@keyframes gira{to{transform:rotate(360deg)}}
@keyframes sube{from{transform:translateY(40px);opacity:0}}
@keyframes late{50%{opacity:.45}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
.chips{display:flex;gap:8px;overflow-x:auto;padding:10px 0 4px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{flex:none;padding:9px 15px;border-radius:18px;background:var(--chip);white-space:nowrap}
.chip.on{background:var(--acento);color:#fff;font-weight:600}
.chip small{margin-left:2px;font-size:12px;opacity:.8}
.chip.mas{background:none;box-shadow:inset 0 0 0 1px var(--linea);color:var(--t-acento);font-weight:600}
.estado{padding:12px 12px 0}.estado:empty{display:none}
.cabeza{display:flex;align-items:center;gap:10px}
.cabeza .txt{flex:1;min-width:0;font-size:13px;color:var(--tenue)}.cabeza .txt b{display:block;font-size:16px;color:var(--tinta)}
.tira{display:flex;gap:8px;margin:0 -12px;padding:10px 12px 2px;overflow-x:auto;scrollbar-width:none}.tira::-webkit-scrollbar{display:none}
.tira .pildora{flex:none}
.pildora{padding:8px 11px;border-radius:17px;white-space:nowrap;background:var(--chip);color:var(--tinta);font-size:13px}
.pildora.elegida{background:var(--acento);color:#fff;font-weight:600}
.pildora.on{background:var(--ganga);color:#fff}
#aviso{position:fixed;left:0;right:0;bottom:calc(60px + var(--abajo));z-index:8;background:var(--tinta);color:var(--fondo);box-shadow:0 4px 18px rgba(0,0,0,.35);animation:sube .2s ease-out}
#aviso b{margin-left:8px;text-decoration:underline}
.aviso{margin:6px 12px;padding:10px 12px;border-radius:10px;background:rgba(208,138,30,.18);font-size:13px}
.hoja .aviso{margin:8px 0}.aviso.mal{background:rgba(181,52,31,.14);color:var(--t-mal);font-weight:600}
.nueva{display:block;width:calc(100% - 24px);margin:6px 12px;padding:10px 12px;border-radius:10px;background:var(--acento);color:#fff;font-weight:600;text-align:left}
.vacio{padding:40px 20px;text-align:center;color:var(--tenue)}.vacio button{margin-top:16px;padding:11px 18px;border-radius:12px;background:var(--acento);color:#fff;font-weight:600}
.hueco{border-radius:14px;background:var(--chip);aspect-ratio:3/5;animation:late 1.4s ease-in-out infinite}
.rejilla{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:8px 12px 24px}
.carta{display:block;color:inherit;text-decoration:none;background:var(--hoja);border-radius:14px;overflow:hidden;border:1px solid var(--linea)}
.carta.abierta-ya .titulo{color:var(--tenue)}
.carta.ganga{border-color:var(--ganga);box-shadow:0 0 0 1px var(--ganga)}
.foto{position:relative;aspect-ratio:4/5;background:var(--chip)}
.foto img{width:100%;height:100%;object-fit:cover;display:block}
.chapa{position:absolute;left:8px;bottom:8px;padding:3px 8px;border-radius:10px;background:rgba(0,0,0,.6);color:#fff;font-size:12px;font-weight:600}
.chapa.ganga{background:var(--ganga)}
.chapa.caro,.chapa.ojo{background:var(--caro)}
.nuevo{position:absolute;left:8px;top:8px;padding:3px 8px;border-radius:10px;background:var(--acento);color:#fff;font-size:12px;font-weight:600}.nuevo.mio{background:#161A18}
.sitio{position:absolute;right:8px;bottom:8px;padding:3px 7px;border-radius:10px;background:#007782;color:#fff;font-size:11px;font-weight:600}
.s-wallapop{background:#0F6B58}
.texto{position:relative;padding:8px 10px 10px}
.precio{font-size:18px;font-weight:700}
.puntos{position:absolute;right:0;top:0;width:44px;height:38px;font-size:20px;color:var(--tenue)}.puntos+.precio{padding-right:30px}
.precio s{font-size:13px;font-weight:400;color:var(--tenue);margin-left:4px}
.como{margin-top:3px;font-size:12px;font-weight:600;color:var(--t-amor)}.nota.como{font-size:13px}.carta .buscar{display:block;width:100%;margin-top:8px;padding:9px 6px;border-radius:10px;background:var(--chip);font-size:13px;font-weight:600}
.comocual{display:flex;gap:10px;align-items:center;margin:4px 0;font-size:13px;color:var(--tenue)}.comocual img{width:42px;height:56px;object-fit:cover;border-radius:8px}
.gana{margin-top:3px;font-size:13px;font-weight:700;color:var(--t-bien)}.gana small{font-size:12px;font-weight:400}
.pagas{font-size:12px;color:var(--tenue)}
.titulo{margin-top:4px;font-size:13px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.meta{margin-top:2px;font-size:12px;color:var(--tenue);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fav{position:absolute;right:6px;top:6px;min-width:38px;height:38px;padding:0 9px;border-radius:19px;background:rgba(0,0,0,.55);color:#fff;font-size:20px;line-height:38px;text-align:center}.fav.on{color:#ff5a6e}.fav .lk{font-size:13px;color:#fff;vertical-align:2px}.fav .lk:empty{display:none}.fav .lk:not(:empty){margin-left:4px}
#fav-lista .sitio{left:8px;right:auto;top:8px;bottom:auto}
#v-favoritos .barra{padding-top:10px}
.pie{padding:0 12px 24px;text-align:center}.pie:empty{display:none}
.pie .vinted{margin-top:0}.pie .otra{display:inline-block;margin-top:14px;padding:8px;font-size:13px;color:var(--tenue);text-decoration:underline}
.cab{display:flex;gap:12px;align-items:center}.cab img{flex:none;width:84px;height:112px;object-fit:cover;border-radius:10px;background:var(--chip)}.cab b{display:block;font-size:16px}.cab small{display:block;margin-top:4px;color:var(--tenue);font-size:13px}
.linea{display:flex;gap:12px;align-items:center;padding:11px 0;border-bottom:1px solid var(--linea)}.linea:first-of-type{margin-top:6px}.linea span{flex:1;min-width:0}.linea small{display:block;color:var(--tenue);font-size:12px}.linea b{white-space:nowrap;font-size:16px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px}
.tile{background:var(--hoja);border:1px solid var(--linea);border-radius:12px;padding:10px 12px}
.tile small{display:block;color:var(--tenue);font-size:12px}
.tile b{font-size:18px}.tile.gordo{grid-column:1/-1}.tile.gordo b{font-size:30px;letter-spacing:-.5px}.tile i{display:block;font-style:normal;font-size:13px;color:var(--tenue)}
.bien{color:var(--t-bien)}.mal{color:var(--t-mal)}
.datos{display:flex;gap:8px;padding:10px 12px 0}
.ventas{flex:1;min-width:0;padding:9px 12px;border-radius:12px;background:var(--hoja);border:1px solid var(--linea);font-size:12px;color:var(--tenue);text-align:left}.ventas:empty{display:none}
.ventas b{display:block;font-size:15px;color:var(--tinta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.recos{border-color:var(--t-bien)}.recos b,.ven .va{color:var(--t-bien)}.ven .va{font-weight:700;white-space:nowrap}
.ven{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--linea);font-size:14px}.ven img{width:42px;height:56px;object-fit:cover;border-radius:8px;background:var(--chip);flex:none}.ven .cuerpo{flex:1;min-width:0}.ven small{display:block;color:var(--tenue);font-size:12px}
.nota{padding:8px 12px 0;font-size:12px;color:var(--tenue)}.nota:empty{display:none}
.sitios{display:flex;margin:12px 12px 0;padding:3px;border-radius:12px;background:var(--chip)}.sitios:empty{display:none}
.sitios button{flex:1;padding:8px 4px;border-radius:9px;font-size:13px;color:var(--tenue);white-space:nowrap}.sitios .elegida{background:var(--hoja);color:var(--tinta);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.barra{display:flex;gap:8px;padding:0 12px 8px}
.acciones{display:flex;gap:10px;padding:12px}.acciones button{flex:1;padding:11px;border-radius:12px;background:var(--chip);font-weight:600}.acciones .guardar{background:var(--acento);color:#fff}
.art{display:flex;gap:10px;align-items:center;margin:0 12px 10px;padding:8px;background:var(--hoja);border:1px solid var(--linea);border-radius:12px}
.art .mini{flex:none;width:56px;height:74px;border-radius:8px;background:var(--chip);overflow:hidden}
.art .mini img{width:100%;height:100%;object-fit:cover;display:block}
.art .cuerpo{flex:1;min-width:0}
.art .nom{font-size:14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.art .sub{font-size:12px;color:var(--tenue);margin-top:2px}
.art .der{flex:none;text-align:right;font-weight:700;font-size:14px}
.art .der .bien,.art .der .mal{white-space:nowrap}.art .der small{display:block;font-weight:400;color:var(--tenue);font-size:11px}
.det{font-size:14px;line-height:1.5}
.det .gran{width:100%;max-height:260px;object-fit:cover;border-radius:12px;margin-bottom:8px}
.dos{display:flex;gap:10px}.dos label{flex:1;min-width:0}
.opciones{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.ayuda{margin-top:6px;font-size:12px;color:var(--tenue)}
.vend{margin-top:3px;font-size:12px;color:var(--tenue)}
.vend:empty{display:none}
.previo{margin-top:12px;font-weight:700;min-height:1.3em}
.velo{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9;display:none}
.hoja{animation:sube .2s ease-out;overscroll-behavior:contain;position:fixed;left:0;right:0;bottom:0;z-index:10;background:var(--hoja);border-radius:18px 18px 0 0;padding:8px 16px 0;display:none;max-height:92vh;overflow:auto}
.abierta{display:block}
.hoja::before{content:"";display:block;width:36px;height:5px;margin:0 auto 12px;border-radius:3px;background:var(--linea)}
.hoja h2{margin:0 0 10px;font-size:20px}
.hoja label{display:block;margin-top:10px;font-size:13px;color:var(--tenue)}
.hoja input[type=text],.hoja input[type=number],.hoja input:not([type]){width:100%;margin-top:4px;padding:11px 12px;border-radius:10px;border:1px solid var(--linea);background:var(--fondo);color:var(--tinta);font-size:16px}
.hoja .casilla{display:flex;align-items:center;gap:10px;margin-top:14px;font-size:15px;color:var(--tinta)}
.hoja .casilla{justify-content:space-between}
.hoja .casilla input{appearance:none;-webkit-appearance:none;flex:none;position:relative;width:50px;height:30px;margin:0;border-radius:15px;background:var(--chip);transition:background .15s}
.hoja .casilla input::after{content:"";position:absolute;left:2px;top:2px;width:26px;height:26px;border-radius:13px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .15s}
.hoja .casilla input:checked{background:var(--ganga)}.hoja .casilla input:checked::after{transform:translateX(20px)}
ol{margin:10px 0 0;padding-left:20px;font-size:14px;line-height:1.45}li{margin-bottom:8px}
details{margin-top:16px;border-top:1px solid var(--linea)}
summary{padding:14px 0 4px;font-weight:600;color:var(--t-acento);list-style:none}summary::-webkit-details-marker{display:none}summary::after{content:" ▾"}details[open] summary::after{content:" ▴"}
.error{margin-top:10px;color:var(--t-mal);font-size:13px;min-height:1em}
.botones{position:sticky;bottom:0;display:flex;gap:10px;margin-top:6px;padding:10px 0 var(--abajo);background:var(--hoja)}
.botones button{flex:1;padding:13px;border-radius:12px;background:var(--chip);font-weight:600}
.botones .guardar{background:var(--acento);color:#fff}
.vinted{display:block;width:100%;margin-top:14px;padding:13px;border-radius:12px;border:1px solid var(--t-acento);color:var(--t-acento);font-weight:600}
.resumen{margin-top:6px;font-size:13px;font-weight:600}.resumen:empty{display:none}
.botones.varios{flex-wrap:wrap}.botones.varios button{flex:1 1 40%}.botones.varios .guardar{flex-basis:100%}
.botones .borrar{background:none;color:var(--t-mal);flex:none;padding:13px 8px}
</style></head><body>
<header>
  <div class="fila"><h1 id="titulo">Gangas</h1><button class="pildora" id="b-ver" data-acc="actualizar-app" aria-label="Actualizar la app"></button><button class="icono" id="b-act" data-acc="actualizar" aria-label="Actualizar">↻</button></div>
  <nav class="chips" id="chips"></nav>
</header>
<nav class="tabs"><button class="tab" id="t-gangas" data-acc="ver" data-v="gangas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12V4h8l10 10-8 7z"/><path d="M7.5 8.5h.01"/></svg>Gangas</button><button class="tab" id="t-favoritos" data-acc="ver" data-v="favoritos"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/></svg>Favoritos</button><button class="tab" id="t-inventario" data-acc="ver" data-v="inventario"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/></svg>Inventario</button></nav>
<div class="aviso" id="aviso" data-acc="quitar-aviso" role="status" style="display:none"></div>
<button class="nueva" id="nueva" data-acc="actualizar-app" style="display:none"></button>
<div id="v-gangas">
  <div class="estado" id="estado"></div>
  <div class="sitios" id="sitios"></div>
  <div class="datos"><button class="ventas recos" id="recos" data-acc="recos"></button><button class="ventas" id="ventas" data-acc="ventas"></button></div>
  <div class="nota" id="nota"></div>
  <main class="rejilla" id="rejilla"></main>
  <div class="pie" id="pie"></div>
</div>
<div id="v-favoritos" style="display:none">
  <div class="barra"><button class="pildora" id="fav-pegar" data-acc="fav-pegar">＋ Pegar enlace copiado</button></div>
  <div class="sitios" id="fav-sitios" style="margin-top:0"></div>
  <div class="nota" id="fav-nota"></div>
  <main class="rejilla" id="fav-lista"></main>
</div>
<div id="v-inventario" style="display:none">
  <div class="tiles" id="inv-res"></div>
  <div class="sitios" id="inv-barra" style="margin-top:0"></div>
  <div class="acciones"><button class="guardar" data-acc="art-nuevo">＋ Añadir</button><button data-acc="art-copiar">Copiar tabla</button></div>
  <div id="inv-lista"></div>
</div>
<div class="velo" id="velo" data-acc="cancelar"></div>
<section class="hoja" id="hoja">
  <h2 id="f-titulo">Nueva búsqueda</h2>
  <div class="comocual" id="f-como" style="display:none"></div>
  <label>Qué buscar<input id="f-texto" placeholder="Por ejemplo: Sauvage Dior" autocapitalize="off" autocorrect="off"></label>
  <div class="dos">
    <label>Precio mínimo €<input id="f-min" inputmode="decimal" placeholder="sin mínimo"></label>
    <label>Precio máximo €<input id="f-max" inputmode="decimal" placeholder="sin máximo"></label>
  </div>
  <label class="casilla">Buscar también en Wallapop<input type="checkbox" id="f-wal"></label>
  <label class="casilla">Es un perfume: comparar por mililitro<input type="checkbox" id="f-ml"></label>
  <details id="f-mas"><summary>Más filtros</summary>
  <div class="ayuda">En Wallapop solo valen las palabras, la marca (si el anuncio la nombra) y el precio: sus anuncios no dicen estado ni talla.</div>
  <label>Nombre de la búsqueda<input id="f-nombre" placeholder="Si lo dejas vacío, lo que buscas"></label>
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
  </details>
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
  <div class="botones varios" id="det-botones"></div>
</section>
<section class="hoja" id="hoja-fic">
  <div class="det" id="fic-cuerpo"></div>
  <div class="botones varios" id="fic-botones"></div>
</section>
<section class="hoja" id="hoja-avi">
  <h2>Avisos</h2>
  <label class="casilla">Avisarme<input type="checkbox" id="av-si"></label>
  <div class="ayuda">Cuando sale una ganga nueva en cualquiera de tus búsquedas, o cuando baja un favorito. Al encenderlos te llega uno de prueba; si no llega, mira en Ajustes → Notificaciones → Scriptable.</div>
  <div class="error" id="av-error"></div>
  <div class="resumen" id="av-widget"></div>
  <details id="av-pasos"><summary>Cómo se pone el widget</summary>
  <div class="ayuda">Es quien mira aunque no abras la app: cada media hora, más o menos, una de tus búsquedas.</div>
  <ol><li>En la pantalla de inicio, mantén pulsado un hueco vacío y toca «Editar» → «Añadir widget» (o el ＋).</li><li>Busca «Scriptable», elige el mediano y tócalo para añadirlo.</li><li>Mantén pulsado el widget → «Editar widget», y en «Script» elige «Vinted-Gangas».</li></ol>
  </details>
  <div class="botones"><button class="guardar" data-acc="cancelar">Listo</button></div>
</section>
<script>
var PERFUME = __PERFUME__;
var S = __INICIAL__;
var cuenta = 0, editando = null, borrarListo = false;
// Lo que se toca se le pide a la app con un enlace que se «pulsa» y que solo ella entiende. Además se queda apuntado aquí hasta que
// dice que lo tiene: si en algún iPhone el enlace no llegara, la app pregunta cada segundo y lo recoge (la petición repetida, por su
// número, la hace una sola vez).
var puente = null, cola = {};
// «clave»: lo de la pantalla que se acaba de cambiar con eso. Hasta que el script lo recoge, manda lo de aquí: lo que ya venía de camino no lo sabe.
var mios = {};
function ir(r, clave) {
  cuenta++;
  cola[cuenta] = r;
  if (clave) mios[clave] = cuenta;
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
  e.lista.concat(e.parecidos).forEach(function (a) { a.img = FOTOS["a" + a.id] = a.img || FOTOS["a" + a.id] || a.foto || null; });
  e.inv.articulos.forEach(function (a) { a.img = FOTOS["i" + a.id] = a.img || FOTOS["i" + a.id] || null; });
  return e;
}
// Un fallo se lee arriba, venga de la app o de esta página, y se queda: nunca callado.
var fallo = "";
function avisar(m) { fallo = m + " (versión " + S.version + ")"; quitado = ""; mensajes(); }
var quitado = "", dicho = "", recien = null, relojRecien = null; // recien: el anuncio que se acaba de quitar de la lista
window.onerror = function (m) { avisar("Algo ha fallado: " + m); };
function pintar(nuevo) {
  if (nuevo) {
    for (var k in mios) { if (cola[mios[k]]) nuevo[k] = S[k]; else delete mios[k]; }
    S = conFotos(nuevo);
  }
  var inv = S.vista === "inventario", fav = S.vista === "favoritos", gangas = !inv && !fav;
  $("v-gangas").style.display = gangas ? "block" : "none"; $("v-inventario").style.display = inv ? "block" : "none"; $("v-favoritos").style.display = fav ? "block" : "none";
  $("chips").style.display = gangas ? "flex" : "none"; $("b-act").style.display = gangas ? "block" : "none";
  $("t-gangas").className = "tab" + (gangas ? " on" : ""); $("t-favoritos").className = "tab" + (fav ? " on" : S.favs.some(function (f) { return f.bajada; }) ? " avisa" : ""); $("t-inventario").className = "tab" + (inv ? " on" : "");
  $("titulo").textContent = inv ? "Inventario" : fav ? "Favoritos" : "Gangas";
  if (inv) { invVista(); estado(); } else if (fav) { favVista(); estado(); } else { chips(); estado(); sitios(); ventas(); rejilla(); pie(); }
}
function chips() {
  var h = S.busquedas.map(function (b) { return '<button class="chip' + (b.id === S.actual ? " on" : "") + '" data-acc="cambiar" data-id="' + esc(b.id) + '">' + esc(b.nombre) + (b.gangas ? " <small>★ " + b.gangas + "</small>" : "") + "</button>"; }).join("");
  var c = $("chips");
  if (!poner(c, h + '<button class="chip mas" data-acc="nueva">＋ Nueva</button>')) return;
  var on = c.querySelector(".on"), x = on ? on.offsetLeft - c.offsetLeft : 0;
  if (on && (x < c.scrollLeft || x + on.offsetWidth > c.scrollLeft + c.clientWidth)) c.scrollLeft = x; // que se vea cuál es (una recién guardada va al final)
}
function estado() {
  var e = $("estado");
  $("b-act").className = "icono" + (S.ocupado ? " gira" : "");
  if (!S.actual) { poner(e, ""); } else {
    var r = S.resumen, t;
    if (!r) t = "<b>" + (S.ocupado ? "Leyendo…" : "Todavía sin leer") + "</b>";
    else t = "<b>" + r.total + (r.total === 1 ? " anuncio" : " anuncios") + (r.nuevos ? " · " + r.nuevos + (r.nuevos === 1 ? " nuevo" : " nuevos") : "") + "</b>" + (r.normal != null ? "Normal: " + euros(r.normal) + (r.porMl ? " / 100 ml" : "") : "Pocos para comparar") + " · " + (S.ocupado ? "actualizando…" : esc(r.hace)) + (S.orden === "parecido" ? "<br>" + (ojoDice() || (S.favs.length || actualDe().parecidoA ? "Primero, lo que más se parece por la foto" : "Da ♡ a algo y saldrá primero lo que se le parezca")) : "");
    poner(e, '<div class="cabeza"><div class="txt">' + t + '</div><button class="pildora" data-acc="editar">Editar</button></div>' +
      '<div class="tira"><button class="pildora' + (S.solo ? " on" : "") + '" data-acc="solo">★ Solo gangas</button>' + (S.conWallapop ? '<button class="pildora' + (S.soloEnvio ? " on" : "") + '" data-acc="envio">Solo con envío</button>' : "") +
      '<button class="pildora" data-acc="orden" aria-label="Cambiar el orden">' + { ganga: "⇅ Ganga", precio: "⇅ Precio", nuevo: "⇅ Nuevos", parecido: "⇅ ♥ Parecidos" }[S.orden] + '</button><button class="pildora" data-acc="avisos" aria-label="Avisos de gangas nuevas">' + (S.avisos ? "🔔" : "🔕") + "</button></div>");
  }
  mensajes();
  var nv = $("nueva");
  $("b-ver").textContent = "v" + S.version + (S.nueva ? " ⬇︎" : ""); $("b-ver").className = "pildora" + (S.nueva ? " elegida" : "");
  nv.style.display = S.act || S.nueva ? "block" : "none";
  nv.textContent = S.act ? S.act.texto : S.nueva ? "Hay versión nueva (" + S.nueva.numero + ")" + (S.nueva.novedades.length ? ": " + S.nueva.novedades[0] : "") + " · Toca para actualizar" : "";
}
function actualDe() { return S.busquedas.filter(function (b) { return b.id === S.actual; })[0] || {}; }
// El que mira las fotos. Llega en trozos, porque pesa; lo que va mirando se queda en «ojoHecho» hasta que la app lo recoge.
var ojoTexto = "", ojoHecho = {};
function ojoTrozo(t) { ojoTexto += t; }
function ojoListo() {
  try { if (!window.OJO) (0, eval)(ojoTexto); } catch (err) { ojoTexto = ""; return err.message; }
  ojoTexto = ""; return window.OJO ? "si" : "no ha llegado";
}
function ojoMira(l) {
  l.reduce(function (p, x) {
    return p.then(function () { return window.OJO.ver(x.src); }).then(function (v) { ojoHecho[x.id] = v; }, function () { ojoHecho[x.id] = ""; });
  }, Promise.resolve());
}
function ojoRecoge() { var r = JSON.stringify(ojoHecho); ojoHecho = {}; return r; }
function ojoVa(o) { S.ojo = o; if (S.vista === "favoritos") favVista(); else estado(); }
function ojoDice() { return !S.ojo ? "" : S.ojo.mal ? "No he podido preparar lo de las fotos. Lo intento otra vez al abrir la app." : "Mirando las fotos: " + S.ojo.van + " de " + S.ojo.de + "…"; }
function mensajes() {
  var av = $("aviso");
  dicho = S.mensaje || fallo;
  if (dicho !== quitado) quitado = ""; // se quita tocándolo, y vuelve a salir si dice otra cosa
  var h = dicho && !quitado ? esc(dicho) : recien ? "Ese anuncio ya no saldrá.<b data-acc=\"devolver\">Deshacer</b>" : "";
  poner(av, h); av.style.display = h ? "block" : "none";
}
// De qué plataforma se ven los anuncios: "" son todas. Con cuántos hay de cada una, para que se note si una no trae nada.
var sitio = "";
function sitios() {
  var r = S.resumen, si = S.conWallapop && r && r.sitios.wallapop;
  if (!si) sitio = "";
  poner($("sitios"), !si ? "" : [["", "Todo", S.solo ? r.gangas : r.total], ["vinted", "Vinted", r.sitios.vinted[S.solo ? "gangas" : "total"]], ["wallapop", "Wallapop", r.sitios.wallapop[S.solo ? "gangas" : "total"]]].map(function (x) {
    return '<button class="' + (sitio === x[0] ? "elegida" : "") + '" data-acc="sitio" data-v="' + x[0] + '">' + x[1] + " " + x[2] + "</button>";
  }).join(""));
  // de lo que ha dado esa plataforma, qué no se enseña y por qué
  var x = sitio && r.sitios[sitio];
  $("nota").textContent = x && x.total && x.descartes.length ? "De " + x.leidos + " leídos, no valen " + x.descartes.map(function (d) { return d[1] + " por " + d[0]; }).join(", ") + "." : "";
}
function ventas() {
  var v = S.ventas, h = "";
  if (v && S.resumen) h = "<b>💰 " + (!v.lista.length ? "Vendidos" : v.lista.length + (v.lista.length === 1 ? " vendido" : " vendidos")) + "</b>" + (v.medio != null ? "a " + euros(v.medio) + (S.resumen.porMl ? " / 100 ml" : "") : v.vigilando ? "aún ninguno, vigilando " + v.vigilando : "aún ninguno");
  poner($("ventas"), h);
  var l = S.recos || [];
  poner($("recos"), !l.length ? "" : "<b>💡 Ganas +" + euros(l[0].gana) + "</b>" + (l.length === 1 ? "1 recomendación" : l.length + " recomendaciones"));
}
function abrirRecos() {
  $("ven-titulo").textContent = "Recomendaciones";
  $("ven-cuerpo").innerHTML = '<div class="ayuda">Anuncios de todas tus búsquedas más baratos que otros iguales que ya se han vendido. Sin contar el envío.</div>' +
    S.recos.map(function (a) {
      return '<div class="ven" data-acc="abrir" data-id="' + esc(a.id) + '">' + (a.foto ? '<img alt="" src="' + esc(a.foto) + '">' : "") + '<div class="cuerpo">' + esc(a.titulo) +
        "<small>Se ha vendido a <b>" + euros(a.vendido) + "</b> (" + (a.n === 1 ? "solo 1 venta" : a.n + " ventas") + ")</small><small>Este lo pagas a <b>" + euros(a.pagas) + "</b> · " + enDonde(a) + (a.envio === false ? " · solo en mano" : "") + "</small><small>" + esc(a.busqueda) + '</small></div><span class="va">+' + euros(a.gana) + "</span></div>";
    }).join("") + '<div class="ayuda">Antes de comprar, mira en el anuncio que sea el mismo y cuánto queda en el bote.</div>';
  $("ven-botones").innerHTML = '<button class="guardar" data-acc="cancelar">Cerrar</button>';
  abrirHoja("hoja-ven");
}
function abrirVentas() {
  var v = S.ventas;
  $("ven-titulo").textContent = "Vendidos";
  $("ven-cuerpo").innerHTML = '<div class="ayuda">Cuando un anuncio de esta búsqueda deja de salir, la app mira si se ha vendido (unos pocos cada vez que la abres). El precio es el que pedía: si hubo rebaja, no se sabe. Si hay algo igual más barato, sale en «Recomendaciones».</div>' +
    v.lista.map(function (a) { return '<div class="ven" data-acc="abrir" data-id="' + esc(a.id) + '">' + (a.foto ? '<img alt="" src="' + esc(a.foto) + '">' : "") + '<div class="cuerpo">' + esc(a.titulo) + "<small>" + enDonde(a) + " · visto vendido " + esc(a.hace) + (a.dias != null ? " · tardó unos " + a.dias + (a.dias === 1 ? " día" : " días") : "") + "</small></div><b>" + euros(a.precio) + "</b></div>"; }).join("") +
    '<div class="ayuda">Vigilando ' + v.vigilando + " que han dejado de salir." + (v.dudas ? " Hay páginas que no entiendo: toca «Copiar pista» y pégalo en el chat." : "") + "</div>";
  $("ven-botones").innerHTML = (v.dudas ? '<button data-acc="ven-copiar">Copiar pista</button>' : "") + '<button class="guardar" data-acc="cancelar">Cerrar</button>';
  abrirHoja("hoja-ven");
}
var CUIDADO = { imitacion: ["¿Imitación?", "por lo que dice, puede ser una imitación"], vacio: ["Bote vacío", "parece que se vende el bote vacío"], caja: ["Solo la caja", "parece que se vende solo la caja"] };
function chapa(a) {
  if (a.ojo) return '<span class="chapa ojo">' + CUIDADO[a.ojo][0] + "</span>";
  if (a.descuento == null) return "";
  var p = Math.round(a.descuento * 100);
  if (p === 0) return "";
  return '<span class="chapa ' + (a.ganga ? "ganga" : p < 0 ? "caro" : "") + '">' + (a.ganga ? "★ " : "") + (p > 0 ? "−" + p : "+" + Math.abs(p)) + " %</span>";
}
function vendedor(a) {
  var t = [];
  if (a.n != null) t.push(a.n > 0 && a.rep != null ? "Vendedor ★ " + String(a.rep).replace(".", ",") + " (" + a.n + ")" : "Vendedor sin valoraciones");
  if (a.pro) t.push("Pro");
  return t.join(" · ");
}
function esFav(id, url) { return S.favs.some(function (f) { return f.id === id || (!!url && f.url === url); }); }
function corazon(id, url) { var si = esFav(id, url); return '<button class="fav' + (si ? " on" : "") + '" data-acc="fav" data-id="' + esc(id) + '" aria-label="' + (si ? "Quitar de favoritos" : "Guardar en favoritos") + '">' + (si ? "♥" : "♡") + '<span class="lk"></span></button>'; }
var favModo = "favs";
function favVista() {
  if (!S.favs.length) favModo = "favs";
  poner($("fav-sitios"), !S.favs.length ? "" : [["favs", "Favoritos " + S.favs.length], ["parecidos", "Parecidos" + (S.parecidos.length ? " " + S.parecidos.length : "")]].map(function (x) { return '<button class="' + (favModo === x[0] ? "elegida" : "") + '" data-acc="fav-modo" data-v="' + x[0] + '">' + x[1] + "</button>"; }).join(""));
  var pa = favModo === "parecidos";
  $("fav-nota").textContent = !pa ? "" : ojoDice() || "De todas tus búsquedas, lo que más se parece por la foto a lo que te gusta.";
  if (pa) { poner($("fav-lista"), S.parecidos.map(carta).join("") || (S.ojo && !S.ojo.mal ? "" : '<div class="vacio" style="grid-column:1/-1">Ahora mismo no hay nada que se parezca mucho en tus búsquedas.<br>Toca «Buscar parecidos» en un favorito y lo busco.</div>')); return; }
  var h = S.favError ? '<div class="aviso" style="grid-column:1/-1">' + esc(S.favError) + "</div>" : "";
  if (!S.favs.length) h += '<div class="vacio" style="grid-column:1/-1">Todavía no hay favoritos.<br>Toca el ♡ de un anuncio, o en Vinted o Wallapop: Compartir → Copiar enlace, y aquí «Pegar enlace copiado».</div>';
  h += S.favs.map(function (a) {
    var cambio = a.fuera ? '<span class="chapa caro">Ya no está</span>' : a.cambio < 0 ? '<span class="chapa ganga">Ha bajado ' + euros(-a.cambio) + "</span>" : a.cambio > 0 ? '<span class="chapa caro">Ha subido ' + euros(a.cambio) + "</span>" : "";
    var meta = [a.marca, a.estado, a.talla ? "talla " + a.talla : ""].filter(Boolean).join(" · ");
    if (a.reservado) meta = "Reservado" + (meta ? " · " + meta : "");
    return '<a class="carta" data-acc="abrir" data-id="' + esc(a.id) + '"><div class="foto"><span class="sitio s-' + a.plataforma + '">' + enDonde(a) + '</span>' + (a.img || a.foto ? '<img alt="" src="' + esc(a.img || a.foto) + '">' : "") + cambio + corazon(a.id) + '</div><div class="texto"><div class="precio">' + (a.precio == null ? "Precio sin leer" : euros(a.precio)) + '</div><div class="titulo">' + esc(a.titulo || "Anuncio " + a.id) + '</div><div class="meta">' + esc(meta) + "</div>" + (a.buscar ? '<button class="buscar" data-acc="buscar-como" data-id="' + esc(a.id) + '">Buscar parecidos</button>' : "") + "</div></a>";
  }).join("");
  poner($("fav-lista"), h);
}
function enDonde(a) { return a.plataforma === "wallapop" ? "Wallapop" : "Vinted"; }
// Las cuentas de un anuncio: de dónde sale el descuento y qué dejaría.
function anuncio(id) { return S.lista.concat(S.parecidos).filter(function (x) { return x.id === id; })[0]; }
function abrirFicha(id) {
  var a = anuncio(id); if (!a) return;
  var linea = function (que, nota, v, clase) { return '<div class="linea"><span>' + que + (nota ? "<small>" + nota + "</small>" : "") + "</span><b" + (clase ? ' class="' + clase + '"' : "") + ">" + v + "</b></div>"; };
  var pagas = a.total != null ? a.total : a.precio;
  var tope = a.tope == null ? "" : ", de hasta " + euros(a.tope) + " (tu máximo)";
  var con = { iguales: " anuncios como este", version: " anuncios de la misma versión, de otros tamaños", todos: " anuncios de esta búsqueda, de todo tipo" }[a.con];
  $("fic-cuerpo").innerHTML = '<div class="cab">' + (a.img ? '<img alt="" src="' + esc(a.img) + '">' : "") + "<div><b>" + esc(a.titulo) + "</b><small>" + esc([enDonde(a), a.reservado ? "reservado" : "", a.bote, a.sinCaja ? "sin caja" : "", a.marca, a.estado, a.talla ? "talla " + a.talla : "", a.ciudad, a.publicado].filter(Boolean).join(" · ")) + "</small><small>" + esc([a.likes != null ? "♥ " + a.likes : "", vendedor(a)].filter(Boolean).join(" · ")) + "</small></div></div>" +
    (a.como ? '<div class="como">♥ Se parece a ' + esc(a.como) + "</div>" : "") +
    (a.ojo ? '<div class="aviso mal">Ojo: ' + CUIDADO[a.ojo][1] + ".</div>" : "") + (a.defecto ? '<div class="aviso">Habla de algún defecto: léelo antes.</div>' : "") +
    linea("Pagas", a.total != null && a.total !== a.precio ? "con la protección de Vinted, sin el envío" : a.envio === false ? "en mano" : "sin el envío", euros(pagas)) +
    (a.piden != null ? linea("Otros piden unos", a.entre + con + (a.queda < a.ml ? ", contando solo lo que queda" : "") + tope, euros(a.piden)) : linea("Otros piden", a.porMl && !a.ml ? "no dice los ml: no se puede comparar" : "hay pocos para comparar", "?")) +
    (a.vendido != null ? linea("Se ha vendido a", (a.nVendidos === 1 ? "solo 1 venta" : a.nVendidos + " ventas") + tope, euros(a.vendido)) : "") +
    (a.gana != null ? linea(a.gana >= 0 ? "Ganarías unos" : "Perderías unos", "vendiéndolo a " + (a.deVentas ? "lo que se ha vendido" : "lo que piden otros"), signo(a.gana), a.gana >= 0 ? "bien" : "mal") : "") +
    '<div class="ayuda">' + (a.leida ? "He leído la descripción" + (a.ojo || a.defecto ? "" : " y no dice nada raro") + ". Aun así, antes de comprar mira las fotos." :
      (a.leida === false ? "No he podido leer su descripción" : a.plataforma === "wallapop" ? "No tiene descripción" : "Aún no he leído su descripción") + ": antes de comprar, mira en el anuncio que sea el mismo" + (a.porMl ? " y cuánto queda en el bote" : "") + ".") + "</div>";
  $("fic-botones").innerHTML = '<button class="guardar" data-acc="abrir" data-id="' + esc(a.id) + '">Abrir en ' + enDonde(a) + '</button><button data-acc="compre" data-id="' + esc(a.id) + '">Lo he comprado</button><button data-acc="quitar" data-id="' + esc(a.id) + '">No me interesa</button>';
  abrirHoja("hoja-fic");
}
// Fuera de la lista al momento; durante unos segundos se puede deshacer.
function quitar(id) {
  var queda = function (a) { return a.id !== id; };
  S.lista = S.lista.filter(queda); S.parecidos = S.parecidos.filter(queda);
  recien = id; clearTimeout(relojRecien); relojRecien = setTimeout(function () { recien = null; mensajes(); }, 7000);
  pintar(); ir("quitar/" + encodeURIComponent(id));
}
function pie() {
  var r = S.resumen, f = sitio ? S.faltan[sitio] : S.faltan.vinted + S.faltan.wallapop, q = !r ? 0 : sitio ? r.sitios[sitio].quitados : r.quitados;
  poner($("pie"), !r ? "" : (f ? '<button class="vinted" data-acc="mas">Ver más (quedan ' + f + ")</button>" : "") + (q ? '<button class="otra" data-acc="ver-quitados">Has quitado ' + q + " · Volver a " + (q === 1 ? "verlo" : "verlos") + "</button>" : ""));
}
function carta(a) {
  var pagas = [];
  if (a.total != null && a.total !== a.precio) pagas.push("pagas " + euros(a.total));
  if (a.ml) pagas.push(a.bote);
  else if (a.porMl) pagas.push("no dice los ml");
  if (a.reservado) pagas.unshift("Reservado");
  if (a.envio != null) pagas.push(a.envio ? "más envío" : "Solo en mano");
  var meta = [a.abierto ? "Ya visto" : "", a.sinCaja ? "Sin caja" : "", a.defecto ? "Con defecto" : "", a.ciudad, a.publicado, a.marca, a.estado, a.talla ? "talla " + a.talla : ""].filter(Boolean).join(" · ");
  var mio = S.inv.articulos.some(function (x) { return x.desde === a.id; });
  return '<a class="carta' + (a.ganga ? " ganga" : "") + (a.abierto ? " abierta-ya" : "") + '" data-acc="abrir" data-id="' + esc(a.id) + '"><div class="foto">' + (a.img ? '<img alt="" src="' + esc(a.img) + '">' : "") + (mio ? '<span class="nuevo mio">Comprado</span>' : a.nuevo ? '<span class="nuevo">Nuevo</span>' : "") + chapa(a) + '<span class="sitio s-' + a.plataforma + '">' + enDonde(a) + '</span>' + corazon(a.id, a.url) + '</div><div class="texto"><button class="puntos" data-acc="mas-de" data-id="' + esc(a.id) + '" aria-label="Cuentas y más opciones">⋯</button><div class="precio">' + euros(a.precio) + (a.costaba ? "<s>" + euros(a.costaba) + "</s>" : "") + '</div><div class="pagas">' + esc(pagas.join(" · ")) + '</div>' + (a.gana > 0 && (a.ganga || (a.deVentas && a.gana >= 5)) ? '<div class="gana">+' + euros(a.gana) + " <small>" + (a.deVentas ? "según ventas" : "a precio normal") + "</small></div>" : "") + (a.como ? '<div class="como">♥ Se parece a un favorito</div>' : "") + '<div class="titulo">' + esc(a.titulo) + '</div><div class="meta">' + esc(meta) + '</div><div class="vend"></div></div></a>';
}
// Cada recuadro se hace una vez y se queda en su sitio: solo se rehace el que trae algo distinto, y los likes y el vendedor se
// escriben dentro. Si se rehicieran todos cada vez que llega un dato, las fotos parpadearían.
var CARTAS = {};
function escribir(el, t) { if (el.textContent !== t) el.textContent = t; }
function porQueNada(r) {
  if (sitio ? r.sitios[sitio].quitados : r.quitados) return "Has quitado los que había.";
  var dos = S.conWallapop && !sitio, quien = dos ? "Vinted y Wallapop" : sitio === "wallapop" ? "Wallapop" : "Vinted";
  if (sitio) r = Object.assign({}, r, r.sitios[sitio], { ejemplo: null });
  if (!r.leidos) return quien + (dos ? " no han" : " no ha") + " dado anuncios para esta búsqueda.";
  return quien + (dos ? " han" : " ha") + " dado " + r.leidos + " anuncios y ninguno pasa tus filtros: " + r.descartes.map(function (d) { return d[1] + " por " + d[0]; }).join(", ") + ".<br>Buscando «" + esc(r.buscado) + "»." +
    (r.ejemplo ? "<br>Uno quitado por la marca: «" + esc(r.ejemplo.titulo) + "», marca «" + esc(r.ejemplo.marca || "sin marca") + "»." : "") + "<br>Quita filtros en «Editar».";
}
function rejilla() {
  var r = $("rejilla"), antes = CARTAS, quedan = {}, l = S.actual ? S.lista.filter(function (a) { return (!S.solo || a.ganga) && (!S.soloEnvio || a.envio !== false) && (!sitio || a.plataforma === sitio); }) : [];
  CARTAS = {};
  if (!l.length) {
    var t = !S.actual ? "No hay búsquedas." + '<br><button data-acc="nueva">Añadir una</button>' : !S.resumen ? (S.ocupado ? "Leyendo" + (S.conWallapop ? " en Vinted y Wallapop" : " en Vinted") + "…<br>Tarda unos segundos." : "") :
      S.soloEnvio && !S.solo && S.resumen.sinEnvio && sitio !== "vinted" ? "Ninguno se puede enviar." + '<br><button data-acc="envio">Ver todos</button>' :
      S.solo && S.resumen.total ? "Ninguna ganga ahora mismo." + '<br><button data-acc="solo">Ver todos</button>' : porQueNada(S.resumen);
    r.innerHTML = t ? '<div class="vacio" style="grid-column:1/-1">' + t + "</div>" + (S.actual && !S.resumen ? '<div class="hueco"></div><div class="hueco"></div>' : "") : "";
    return;
  }
  l.forEach(function (a) {
    var h = carta(a), c = antes[a.id];
    if (!c || c.html !== h) { var caja = document.createElement("div"); caja.innerHTML = h; c = { html: h, nodo: caja.firstChild }; }
    CARTAS[a.id] = c; quedan[a.id] = c.nodo;
    escribir(c.nodo.querySelector(".vend"), vendedor(a));
    escribir(c.nodo.querySelector(".lk"), a.likes ? String(a.likes) : "");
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
  $("f-mas").open = !!b && !!(b.estados.length || b.marcas || b.tallas || b.enlace || (b.descartar && b.descartar !== PERFUME) || b.nombre !== b.texto);
  $("f-borrar").style.display = b ? "block" : "none"; $("f-borrar").textContent = "Borrar"; $("f-error").textContent = "";
  ponerComo(b ? b.parecidoA : null);
  abrirHoja("hoja");
}
// Una búsqueda hecha desde un favorito se ordena por lo que se parezca a él.
var comoEste = null;
function ponerComo(id) {
  comoEste = id; $("f-como").style.display = id ? "flex" : "none";
  var f = S.favs.filter(function (x) { return x.id === id; })[0];
  $("f-como").innerHTML = (f && (f.img || f.foto) ? '<img alt="" src="' + esc(f.img || f.foto) + '">' : "") + "<span>Saldrá primero lo que más se parezca a esta foto. Con pocas palabras hay más donde elegir.</span>";
}
function abrirHoja(id) { var e = editando; cerrarForm(); editando = e; $("velo").style.display = "block"; $(id).className = "hoja abierta"; $(id).scrollTop = 0; document.body.className = "quieto"; }
function cerrarForm() {
  recibido();
  $("velo").style.display = "none"; document.body.className = ""; editando = null;
  ["hoja", "hoja-art", "hoja-venta", "hoja-det", "hoja-ven", "hoja-fic", "hoja-avi"].forEach(function (i) { $(i).className = "hoja"; });
}
function errorForm(m) { recibido(); $("f-error").textContent = m; $("av-error").textContent = m; }
function abrirAvisos() {
  var w = S.widget;
  $("av-si").checked = S.avisos; $("av-error").textContent = "";
  $("av-widget").textContent = !w ? "Falta poner el widget: sin él no hay avisos." : "El widget miró por última vez " + w.hace + "." + (w.ligero ? " Con Vinted el iPhone lo corta (pesa mucho), así que de momento solo avisa de Wallapop. Dilo en el chat." : "");
  $("av-pasos").open = !w;
  abrirHoja("hoja-avi");
}
function ponerResumen(r) { $("f-resumen").textContent = r ? "Filtros de Vinted puestos: " + r : ""; }
// Lo que vuelve de elegir en Vinted se pone en la hoja; no se guarda hasta tocar Guardar.
function ponerFiltros(c) {
  $("f-texto").value = c.texto; $("f-min").value = c.minPrecio; $("f-max").value = c.maxPrecio; $("f-marcas").value = c.marcas; $("f-tallas").value = c.tallas; $("f-enlace").value = c.enlace;
  estSel = c.estados.slice(); pintarEstados(); ponerResumen(c.resumen); $("f-error").textContent = ""; $("f-mas").open = true;
}
function campos() {
  return { id: editando ? editando.id : null, texto: $("f-texto").value, nombre: $("f-nombre").value, maxPrecio: $("f-max").value, minPrecio: $("f-min").value, estados: estSel, marcas: $("f-marcas").value, tallas: $("f-tallas").value, enlace: $("f-enlace").value, descartar: $("f-desc").value, porMl: $("f-ml").checked ? "sí" : "no", wallapop: $("f-wal").checked ? "sí" : "no", parecidoA: comoEste };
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
function color(n) { return n > 0 ? "bien" : n < 0 ? "mal" : ""; }
function tile(t, v, clase, nota, ancho) { return '<div class="tile' + (ancho ? " gordo" : "") + '"><small>' + esc(t) + '</small><b class="' + (clase || "") + '">' + esc(v) + "</b>" + (nota ? "<i>" + nota + "</i>" : "") + "</div>"; }
// 2027-01-05 → 5 ene (con el año si no es este)
function dia(f) { var m = f.split("-"); return +m[2] + " " + ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"][m[1] - 1] + (S.hoy && m[0] === S.hoy.slice(0, 4) ? "" : " " + m[0]); }
function invVista() {
  var I = S.inv, r = I.resumen;
  poner($("inv-res"), tile("Beneficio", signo(r.beneficio), color(r.beneficio), r.vendidos ? "Este mes " + signo(r.esteMes) : "Todavía no has vendido nada", true) +
    tile("En stock", r.stock + " · " + euros(r.invertido), "", r.conValor ? "Se vendería por unos " + euros(r.vale) + (r.conValor < r.stock ? " (" + r.conValor + " de " + r.stock + ")" : "") : "") +
    tile("Vendido", r.vendidos + " · " + euros(r.ingresos), "", r.vendidos ? "Margen " + porc(r.margen) + ", en " + r.diasMedios + (r.diasMedios === 1 ? " día" : " días") : ""));
  poner($("inv-barra"), [["stock", "En stock"], ["vendido", "Vendidos"], ["todo", "Todo"]].map(function (f) { return '<button class="' + (filtroInv === f[0] ? "elegida" : "") + '" data-acc="filtro" data-f="' + f[0] + '">' + f[1] + "</button>"; }).join(""));
  var l = I.articulos.filter(function (a) { return filtroInv === "todo" || (filtroInv === "stock" ? !a.vendido : a.vendido); });
  var h = I.error ? '<div class="aviso">' + esc(I.error) + "</div>" : "";
  if (!l.length) h += '<div class="vacio">' + (I.articulos.length ? "Nada en esta lista." : "Todavía no has guardado nada.<br>Toca el ⋯ de un anuncio en Gangas y «Lo he comprado», o «＋ Añadir».") + "</div>";
  else h += l.map(function (a) {
    var der = a.vendido ? '<span class="' + (a.beneficio >= 0 ? "bien" : "mal") + '">' + signo(a.beneficio) + "</span><small>" + porc(a.margen) + "</small>" : a.valor && a.valor.precio != null ? '<span class="' + color(a.valor.precio - a.coste) + '">≈ ' + signo(a.valor.precio - a.coste) + "</span><small>a " + euros(a.valor.precio) + "</small>" : "En stock";
    return '<div class="art" data-acc="detalle" data-id="' + esc(a.id) + '"><div class="mini">' + (a.img ? '<img alt="" src="' + esc(a.img) + '">' : "") + '</div><div class="cuerpo"><div class="nom">' + esc(a.nombre) + '</div><div class="sub">Compra ' + euros(a.coste) + " · " + cuando(a) + '</div></div><div class="der">' + der + "</div></div>";
  }).join("");
  var c = S.copia;
  if (c && I.articulos.length) h += '<div class="nota">' + (c.error ? "No se ha podido hacer la copia de seguridad en iCloud (" + esc(c.error) + ")." + (c.hay ? " La última es de " + esc(c.hace) + "." : " ¿Está encendido Scriptable en Ajustes → tu nombre → iCloud?") : "Copia de seguridad en tu iCloud: " + esc(c.hace) + ".") + "</div>";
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
  ir("art-guardar/" + encodeURIComponent(JSON.stringify({ id: artEd ? artEd.id : null, nombre: $("a-nombre").value, precio: $("a-precio").value, gastos: $("a-gastos").value, fecha: $("a-fecha").value, notas: $("a-notas").value, desde: artDesde ? artDesde.desde : null, foto: artDesde ? artDesde.foto : null, plataforma: artDesde ? artDesde.plataforma : null, url: artDesde ? artDesde.url : null, marca: artDesde ? artDesde.marca : null, ml: artDesde ? artDesde.ml : null, queda: artDesde ? artDesde.queda : null })));
}
function abrirVenta(a) {
  ventaDe = a;
  $("v-titulo").textContent = a.vendido ? "Editar venta" : "Lo he vendido";
  $("v-nombre").textContent = a.nombre + " · te costó " + euros(a.coste);
  $("v-precio").value = a.venta ? fmt(a.venta.precio) : ""; $("v-precio").placeholder = a.valor && a.valor.precio != null ? "Ahora se vende a unos " + euros(a.valor.precio) : ""; $("v-gastos").value = a.venta && a.venta.gastos ? fmt(a.venta.gastos) : "";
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
// A cuánto se vende ahora lo que aún está en stock.
function valorDe(a) {
  var v = a.valor;
  if (!v) return "";
  if (v.conTope) return '<div class="ayuda">Tu búsqueda «' + esc(v.conTope) + "» tiene precio máximo y solo ve lo barato. Con otra sin máximo te digo a cuánto se vende.</div>";
  if (v.precio == null) return '<div class="ayuda">Pon los ml en el nombre (por ejemplo «100 ml») y te digo a cuánto se vende.</div>';
  return "<br>Ahora se vende a unos <b>" + euros(v.precio) + "</b> (" + (v.deVentas ? (v.n === 1 ? "1 venta" : v.n + " ventas") : "lo que piden en " + v.entre + " anuncios" + (v.vendido != null ? "; vendido a " + euros(v.vendido) : "")) + ')<br><b class="' + color(v.precio - a.coste) + '">' + (v.precio >= a.coste ? "Ganarías unos " : "Perderías unos ") + euros(Math.abs(v.precio - a.coste)) + "</b>";
}
function abrirDetalle(id) {
  var a = buscarArt(id); if (!a) return;
  detId = id; borrarArt = false;
  var h = (a.img ? '<img class="gran" alt="" src="' + esc(a.img) + '">' : "") + "<b>" + esc(a.nombre) + "</b><br>" +
    "Comprado " + (a.sitio ? "en " + a.sitio + " " : "") + "el " + dia(a.compra.fecha) + " por " + euros(a.compra.precio) + (a.compra.gastos ? " + " + euros(a.compra.gastos) + " de gastos" : "") + " (" + euros(a.coste) + " en total)";
  if (a.vendido) h += "<br>Vendido el " + dia(a.venta.fecha) + " por " + euros(a.venta.precio) + (a.venta.gastos ? " − " + euros(a.venta.gastos) + " de gastos" : "") + '<br><b class="' + (a.beneficio >= 0 ? "bien" : "mal") + '">Beneficio: ' + signo(a.beneficio) + " (" + porc(a.margen) + ") · " + cuando(a) + "</b>";
  else h += "<br>En stock " + cuando(a).replace("hace ", "desde hace ").replace("comprado hoy", "desde hoy") + valorDe(a);
  if (a.notas) h += "<br><i>" + esc(a.notas) + "</i>";
  $("det-cuerpo").innerHTML = h;
  $("det-botones").innerHTML = (a.vendido ? '<button class="guardar" data-acc="venta-editar">Editar venta</button>' : '<button class="guardar" data-acc="vender">Lo vendí</button>') +
    (a.desde ? '<button data-acc="abrir" data-id="' + esc(a.desde) + '">Ver anuncio</button>' : "") + '<button data-acc="art-editar">Editar' + (a.vendido ? " compra" : "") + "</button>" + (a.vendido ? '<button data-acc="venta-deshacer">Deshacer venta</button>' : "") + '<button class="borrar" id="d-borrar" data-acc="art-borrar">Borrar</button>';
  abrirHoja("hoja-det");
}
function acc(a, d) {
  if (a === "cambiar") { window.scrollTo(0, 0); ir("cambiar/" + encodeURIComponent(d.id)); }
  else if (a === "quitar-aviso") { quitado = dicho; fallo = ""; recien = null; mensajes(); }
  else if (a === "mas-de") abrirFicha(d.id);
  else if (a === "mas") ir("mas/");
  else if (a === "quitar") { cerrarForm(); quitar(d.id); }
  else if (a === "devolver") { ir("devolver/" + encodeURIComponent(recien)); recien = null; mensajes(); }
  else if (a === "ver-quitados") ir("ver-quitados/");
  else if (a === "actualizar") { if (!S.ocupado) { S.ocupado = true; estado(); ir("actualizar/"); } }
  else if (a === "solo") { S.solo = !S.solo; pintar(); ir("solo/" + (S.solo ? 1 : 0), "solo"); }
  else if (a === "sitio") { sitio = d.v; pintar(); }
  else if (a === "ventas") abrirVentas();
  else if (a === "recos") abrirRecos();
  else if (a === "ven-copiar") { ir("ven-copiar/"); cerrarForm(); }
  else if (a === "orden") { S.orden = { ganga: "precio", precio: "nuevo", nuevo: S.favs.length || actualDe().parecidoA ? "parecido" : "ganga", parecido: "ganga" }[S.orden]; estado(); ir("orden/" + S.orden, "orden"); }
  else if (a === "avisos") abrirAvisos();
  else if (a === "envio") { S.soloEnvio = !S.soloEnvio; pintar(); ir("envio/" + (S.soloEnvio ? 1 : 0), "soloEnvio"); }
  else if (a === "abrir") ir("abrir/" + encodeURIComponent(d.id));
  else if (a === "nueva") abrirForm(null);
  else if (a === "editar") abrirForm(S.busquedas.filter(function (b) { return b.id === S.actual; })[0] || null);
  else if (a === "cancelar") cerrarForm();
  else if (a === "guardar") enviarForm();
  else if (a === "elegir") { $("f-error").textContent = ""; ir("elegir/" + encodeURIComponent(JSON.stringify(campos()))); }
  else if (a === "estado") { var i = estSel.indexOf(d.v); if (i >= 0) estSel.splice(i, 1); else estSel.push(d.v); pintarEstados(); }
  else if (a === "actualizar-app") ir("actualizar-app/");
  else if (a === "ver") { window.scrollTo(0, 0); S.vista = d.v; pintar(); ir("vista/" + d.v, "vista"); }
  else if (a === "compre") { var x = anuncio(d.id); if (x) abrirArt(null, { desde: x.id, nombre: x.titulo, precio: x.precio, gastos: x.total != null && x.total > x.precio ? Math.round((x.total - x.precio) * 100) / 100 : 0, foto: x.foto, plataforma: x.plataforma, url: x.url, marca: x.marca, ml: x.ml, queda: x.queda }); }
  else if (a === "fav") ir("fav/" + encodeURIComponent(d.id));
  else if (a === "fav-pegar") ir("fav-pegar/");
  else if (a === "fav-modo") { favModo = d.v; favVista(); window.scrollTo(0, 0); }
  else if (a === "buscar-como") {
    var q = S.favs.filter(function (y) { return y.id === d.id; })[0]; if (!q) return;
    abrirForm(null); $("f-texto").value = q.buscar; $("f-ml").checked = q.colonia; $("f-desc").value = q.colonia ? PERFUME : ""; ponerComo(q.id);
  }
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
$("av-si").addEventListener("change", function () { S.avisos = this.checked; $("av-error").textContent = ""; estado(); ir("avisos/" + (S.avisos ? 1 : 0), "avisos"); });
$("v-precio").addEventListener("input", previoVenta); $("v-gastos").addEventListener("input", previoVenta);
$("f-ml").addEventListener("change", function () { if (!editando) $("f-desc").value = this.checked ? PERFUME : ""; });
document.addEventListener("scroll", function () { document.querySelector("header").className = window.scrollY > 24 ? "bajado" : ""; }, { passive: true });
pintar(S);
</script></body></html>`;

if (typeof module !== "undefined") {
  module.exports = { OJO, ponerOjos, palabrasDe, pareceColonia, boteDe, senales, descripcionDe, porMirar, versionDe, vendidoComo, valorDeArticulo, recomendar, oportunidades, BUSQUEDAS_INICIALES, vigilar, comoEsta, resumenVentas, anuncioDeEnlace, idDeEnlace, leerFicha, leerPaginaWallapop, urlWallapop, plataformasDe, urlAnuncio, resumenFiltros, motivo, leerDetalle, leerEnlace, urlBusqueda, ESTADOS, leerAlt, leerPagina, leerBote, esLoBuscado, mediana, valorar, lineaDe, etiquetaDescuento, quitarEntidades, numero, haceTexto, esSi, idDe, crearBusqueda, sinRepetidas, estaViejo, hayVersionNueva, VERSION, fusionar, esNuevo, hoyISO, fechaValida, diasEntre, importe, idArticulo, crearArticulo, venderArticulo, costeTotal, beneficio, resumenInventario, articuloParaPagina, leerInventario, tablaInventario, paraPagina, jsonSeguro, htmlApp, vista, actual, DESCUENTO_GANGA, DESCARTAR_PERFUME };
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
const WIDGET = fm ? fm.joinPath(CARPETA, "widget.json") : "";
const FOTOS_FAV = fm ? fm.joinPath(CARPETA, "fotos-favoritos") : "";
const OJOS = fm ? fm.joinPath(CARPETA, "parecidos.json") : ""; // lo que se ha visto en cada foto
const EL_OJO = fm ? fm.joinPath(CARPETA, OJO.archivo) : "";
const FOTOS_INV = fm ? fm.joinPath(CARPETA, "fotos-inventario") : "";

// De { id: hora }, lo apuntado hace menos de esos días.
const recientes = (x, dias) => Object.fromEntries(Object.entries(x && typeof x === "object" ? x : {}).filter(([, hora]) => Date.now() - hora < dias * 86400000));

function cargar() {
  try {
    if (!fm.fileExists(CARPETA)) fm.createDirectory(CARPETA, true);
    if (!fm.fileExists(FOTOS)) fm.createDirectory(FOTOS, true);
    if (!fm.fileExists(FOTOS_INV)) fm.createDirectory(FOTOS_INV, true);
    const e = JSON.parse(fm.readString(ARCHIVO));
    if (Array.isArray(e.busquedas)) return { ...sinRepetidas(e), datos: e.datos || {}, solo: !!e.solo, soloEnvio: !!e.soloEnvio, orden: ORDENES.includes(e.orden) ? e.orden : "ganga", avisos: !!e.avisos, vista: ["inventario", "favoritos"].includes(e.vista) ? e.vista : "gangas", comprobada: Number(e.comprobada) || 0, nueva: e.nueva || null, detalles: e.detalles && typeof e.detalles === "object" ? e.detalles : {}, quitados: recientes(e.quitados, DIAS_QUITADO), abiertos: recientes(e.abiertos, DIAS_QUITADO), copia: e.copia && Array.isArray(e.copia.vistas) ? e.copia : null };
  } catch (err) { /* primera vez o archivo roto: se empieza de cero */ }
  return { busquedas: BUSQUEDAS_INICIALES.map((b) => Object.assign({}, b)), actual: BUSQUEDAS_INICIALES[0].id, datos: {}, solo: false, soloEnvio: false, orden: "ganga", avisos: false, vista: "gangas", comprobada: 0, nueva: null, detalles: {}, quitados: {}, abiertos: {}, copia: null };
}

function guardar(e) {
  try {
    if (!fm.fileExists(CARPETA)) fm.createDirectory(CARPETA, true);
    fm.writeString(ARCHIVO, JSON.stringify(e));
    return true;
  } catch (err) { console.log("No se pudo guardar: " + err.message); return false; }
}

// Lo del widget va en su archivo, porque corre a la vez que la app: cuándo miró y si acabó, cuándo leyó cada búsqueda, de qué ha avisado, y
// las búsquedas que se quedaron a medias (desde cuándo falta avisar).
function leerWidget() {
  let x = null;
  try { if (fm.fileExists(WIDGET)) x = JSON.parse(fm.readString(WIDGET)); } catch (err) { /* como si fuera la primera vez */ }
  x = x && typeof x === "object" ? x : {};
  return { empieza: Number(x.empieza) || 0, acaba: Number(x.acaba) || 0, ligero: Number(x.ligero) || 0, turno: recientes(x.turno, 2), avisados: recientes(x.avisados, 7), pendientes: recientes(x.pendientes, 2) };
}
function guardarWidget(x) {
  try { fm.writeString(WIDGET, JSON.stringify(x)); } catch (err) { console.log("No se pudo guardar lo del widget: " + err.message); }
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

// Vinted quiere las galletas que da su portada. Valen para todo lo que se lee en un rato: pedirla cada vez era bajar otra página entera para nada.
let portada = { hora: 0, galletas: "" };
const hayGalletas = () => Date.now() - portada.hora < MINUTOS_GALLETAS * 60000;
async function paginaVinted(url) {
  const viejas = hayGalletas() && Date.now() - portada.hora > 60000;
  const pedir = async () => {
    if (!hayGalletas()) {
      try { const r = await bajarPagina("https://" + DOMINIO + "/"); portada = { hora: Date.now(), galletas: r.cookies.map((c) => c.name + "=" + c.value).join("; ") }; } catch (err) { /* se intenta igualmente */ }
    }
    return bajarPagina(url, { Cookie: portada.galletas });
  };
  const r = await pedir();
  if (!viejas || (r.estado !== 401 && r.estado !== 403)) return r;
  portada.hora = 0; // puede que ya no las acepte: una vez más, con otras. Si son de ahora mismo no es por eso, y no se insiste
  return pedir();
}

// Devuelve { anuncios } o { error }. Si falla una página más allá de la primera, se queda con las que llegaron.
// «conLaPrimera» recibe los anuncios de la primera página en cuanto llegan, sin esperar a las demás.
async function leerVinted(cfg, conLaPrimera) {
  const todos = [];
  const vistos = new Set();
  for (let n = 1; n <= PAGINAS; n++) {
    if (n > 1) await dormir(1500); // sin prisas, para no parecer un robot
    let r;
    try { r = await paginaVinted(urlBusqueda(cfg, n)); } catch (e) {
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

// Lee y guarda, una plataforma detrás de otra. Devuelve { fallos: [{ plataforma, error }], leidos }: los anuncios que ha leído ahora (si
// falla una, lo que había guardado de ella se queda).
// Leer tarda, y mientras tanto pueden haber pasado cosas: que la búsqueda se haya borrado o ya busque otra cosa (entonces lo leído
// no es suyo), o que otra (la app abierta otra vez, el widget) haya guardado algo. Por eso se añade a lo que haya en el archivo
// AHORA, sin escribir encima todo lo que había al empezar: así se perdería una búsqueda recién guardada.
// Con «alLlegar», una búsqueda que aún no tenía nada se enseña ya con su primera página, y lo de cada plataforma según llega.
// «solo»: leer solo esas plataformas.
async function refrescar(e, cfg, alLlegar, solo) {
  const suya = (x) => { const b = x.busquedas.find((y) => y.id === cfg.id); return !!b && urlBusqueda(b, 1) === urlBusqueda(cfg, 1); };
  const fallos = [];
  const leidos = [];
  const todas = plataformasDe(cfg);
  const sitios = solo ? todas.filter((p) => solo.includes(p)) : todas;
  for (const p of sitios) {
    if (!suya(e)) break; // ya no es la misma búsqueda: no se pregunta más
    const r = await LECTORES[p](cfg, async (primeros) => {
      if (!alLlegar || e.datos[cfg.id] || !suya(e)) return;
      e.datos[cfg.id] = { hora: Date.now(), parcial: true, anuncios: fusionar(null, primeros, 0) };
      await alLlegar();
    });
    if (r.error) { fallos.push({ plataforma: p, error: r.error }); continue; }
    leidos.push(...r.anuncios);
    if (fallos.length && !r.anuncios.length) continue; // la otra ha fallado y esta no trae nada: no hay nada que apuntar
    const ahora = Date.now();
    const apuntar = (x) => {
      if (!suya(x)) return false;
      const antes = x.datos[cfg.id] && !x.datos[cfg.id].parcial ? x.datos[cfg.id] : null;
      const previos = antes ? antes.anuncios : [];
      // «al día» lo marca Vinted, que es de donde viene casi todo: si ha fallado (o no se ha leído), se vuelve a intentar pronto
      x.datos[cfg.id] = { hora: (fallos.length || sitios.length < todas.length) && antes ? antes.hora : ahora, anuncios: previos.filter((a) => plataformaDe(a) !== p).concat(fusionar(previos.filter((a) => plataformaDe(a) === p), r.anuncios, ahora)) };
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
  return { fallos, leidos };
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

// Lo de una búsqueda, ya valorado y filtrado. Se pide muchas veces seguidas (con cada like que llega, y de todas las búsquedas), así que
// se recuerda mientras no cambie nada: lo leído se sustituye entero cada vez que se lee, nunca se retoca.
const VISTAS = new WeakMap();
function vista(e, cfg) {
  const d = e.datos[cfg.id];
  if (!d) return null;
  const ya = VISTAS.get(d);
  if (ya && ya.cfg === cfg && ya.soloEnvio === !!e.soloEnvio && ya.quitados === e.quitados) return ya.v;
  const van = {};
  const v = valorar(d.anuncios.filter((a) => plataformaDe(a) !== "wallapop" || quiereWallapop(cfg)).map((a) => { const p = plataformaDe(a); van[p] = (van[p] || 0) + 1; return Object.assign({}, a, { puesto: van[p] }); }), cfg);
  const quedan = v.lista.filter((a) => !e.quitados || !e.quitados[a.id]); // sin lo que no interesa (para lo «normal» sí cuenta)
  const conEnvio = e.soloEnvio ? quedan.filter((a) => a.envio !== false) : quedan;
  const sitios = {};
  for (const p of plataformasDe(cfg)) {
    const suyos = d.anuncios.filter((a) => plataformaDe(a) === p);
    const cuenta = {};
    for (const a of suyos) { const m = motivo(a, cfg); if (m) cuenta[m] = (cuenta[m] || 0) + 1; }
    const deEsta = (l) => l.filter((a) => plataformaDe(a) === p);
    sitios[p] = { leidos: suyos.length, total: deEsta(conEnvio).length, gangas: deEsta(conEnvio).filter((a) => a.ganga).length, quitados: deEsta(v.lista).length - deEsta(quedan).length, descartes: Object.entries(cuenta).sort((a, b) => b[1] - a[1]) };
  }
  const sale = Object.assign({ hora: d.hora, sitios }, v, { lista: conEnvio, total: conEnvio.length, sinEnvio: quedan.length - conEnvio.length, quitados: v.lista.length - quedan.length });
  VISTAS.set(d, { cfg, soloEnvio: !!e.soloEnvio, quitados: e.quitados, v: sale });
  return sale;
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

const loComprado = () => new Set(cargarInventario().inv.articulos.map((a) => a.desde).filter(Boolean));
const loVendido = () => (cargarVentas() || { ventas: [] }).ventas;

// Los anuncios que se enseñan en alguna de las búsquedas o en el widget: de esos se guardan la foto y lo del vendedor.
const queSalen = (e) => e.busquedas.flatMap((b) => { const v = vista(e, b); return v ? seEnsenan(ordenar(v.lista, e.orden, b)) : []; })
  .concat(oportunidades(e, e.busquedas, loVendido(), Date.now(), loComprado()).slice(0, EN_EL_WIDGET));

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

// Qué anuncios de Vinted se abren esta vez: de los que se ven, los mejores, y antes los que no se han abierto nunca. Se dejan unos huecos para los
// más baratos que no dicen los ml: a lo mejor los dice la descripción, y sin eso no se sabe si son una ganga. Esos, una vez y ya.
function porMirar(e, cfg, ahora) {
  const v = vista(e, cfg);
  const deVinted = (l) => (v ? l : []).filter((a) => plataformaDe(a) === "vinted");
  const salen = deVinted(v && seEnsenan(ordenar(v.lista, e.orden, cfg))).filter((a) => !e.detalles[a.id] || ahora - e.detalles[a.id].hora > HORAS_DETALLE * 3600000);
  const orden = salen.filter((a) => !a.leida).concat(salen.filter((a) => a.leida)).map((a) => a.id);
  const mudos = cfg.porMl ? deVinted(v && v.lista).filter((a) => !a.ml && !a.ojo && !a.leida).sort((a, b) => a.precio - b.precio).slice(0, 4).map((a) => a.id) : [];
  return [...new Set([...orden.slice(0, 4), ...mudos, ...orden])].slice(0, DETALLES_POR_VEZ);
}

// Lo que dice la página de un anuncio, en todas las búsquedas donde sale: likes, vendedor y las señales de la descripción.
function apuntarAnuncio(e, id, html) {
  const hora = Date.now(), texto = descripcionDe(html);
  e.detalles[id] = Object.assign({ hora }, leerDetalle(html) || {}); // sin datos: se apunta igual para no insistir
  for (const cfg of e.busquedas) {
    const d = e.datos[cfg.id];
    if (!d || !d.anuncios.some((a) => a.id === id)) continue;
    e.datos[cfg.id] = Object.assign({}, d, { anuncios: d.anuncios.map((a) => (a.id !== id ? a : Object.assign({}, a, Object.fromEntries(DICHO.map((k) => [k, undefined])), { leida: hora }, texto ? {} : { sinTexto: true }, senales(a.titulo, texto, cfg)))) });
  }
}

// Likes, valoración del vendedor y lo que dice la descripción: hay que abrir la página de cada anuncio (pesa), así que se hace de uno en uno,
// con pausa, por los anuncios que se ven (primero los mejores) y se recuerda unas horas. «sigue» dice si aún hace falta:
// al cerrar la app o pasar a otra búsqueda, para (y ya no escribe nada).
async function bajarDetalles(e, alCambiar, sigue) {
  const cfg = actual(e);
  const v = cfg ? vista(e, cfg) : null;
  if (!v) return;
  const ahora = Date.now();
  const salen = new Set(queSalen(e).map((a) => a.id));
  for (const id of Object.keys(e.detalles)) if (!salen.has(id)) delete e.detalles[id]; // fuera los de anuncios que ya no salen
  const pendientes = porMirar(e, cfg, ahora);
  let fallos = 0;
  for (let i = 0; i < pendientes.length && sigue(); i++) {
    if (i > 0) await dormir(1200);
    if (!sigue()) return;
    let r;
    try { r = await paginaVinted(urlAnuncio({ id: pendientes[i] })); } catch (err) { return; }
    if (!sigue()) return;
    if (r.estado !== 200) { if (++fallos >= 2) return; continue; }
    apuntarAnuncio(e, pendientes[i], r.texto);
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

// Lo mismo para enseñarlo: se pide cada vez que cambia algo en la pantalla, y solo se vuelve a descifrar si el archivo es otro.
let ventasVistas = { texto: null, x: null };
function ventasParaVer() {
  try {
    const texto = fm.fileExists(VENTAS) ? fm.readString(VENTAS) : "";
    if (texto !== ventasVistas.texto) ventasVistas = { texto, x: cargarVentas() };
    return ventasVistas.x;
  } catch (err) { return null; }
}

// Mira de uno en uno, con pausa, unos pocos de los que han dejado de salir en la búsqueda que se ve.
async function mirarVendidos(e, alCambiar, sigue) {
  const cfg = actual(e);
  const hechos = new Set();
  const noQuieren = new Set(); // plataformas que no han contestado: hoy no se les pregunta más, pero a la otra sí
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
        r = await paginaVinted(urlAnuncio(v.a));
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
// ---- lo que se ve en las fotos, en el iPhone ----
function cargarOjos() {
  try { const x = JSON.parse(fm.readString(OJOS)); if (x.version === OJO.version && x.v && typeof x.v === "object") return x.v; } catch (err) { /* aún nada */ }
  return {};
}
// Solo lo de anuncios y favoritos que siguen estando. Devuelve lo que queda.
function guardarOjos(v, e, favs) {
  const estan = new Set([...Object.values(e.datos).flatMap((d) => d.anuncios.map((a) => a.id)), ...favs.map((f) => f.id), ...e.busquedas.map((b) => b.parecidoA)]);
  const queda = Object.fromEntries(Object.entries(v).filter(([id]) => estan.has(id)));
  try { fm.writeString(OJOS, JSON.stringify({ version: OJO.version, v: queda })); } catch (err) { console.log("No se pudo guardar lo de las fotos: " + err.message); }
  return queda;
}
// El ojo, del iPhone o, la primera vez, del repositorio público. null si no llega entero.
async function traerOjo() {
  try { const t = fm.readString(EL_OJO); if (t.length === OJO.largo) return t; } catch (err) { /* hay que bajarlo */ }
  try {
    const t = await new Request(PUBLICADO + OJO.archivo).loadString();
    if (t.length !== OJO.largo) return null;
    try { fm.writeString(EL_OJO, t); } catch (err) { /* otra vez se bajará */ }
    return t;
  } catch (err) { return null; }
}

// Lo que dice ahora la página de un favorito. Con anuncio quitado, «fuera».
async function consultarAnuncio(f) {
  try {
    if (plataformaDe(f) === "wallapop") {
      const w = await bajarPagina(f.url);
      if (w.estado === 404 || w.estado === 410) return { fuera: true };
      return w.estado === 200 ? leerFicha(w.texto) : null;
    }
    const r = await paginaVinted(urlAnuncio({ id: f.id }));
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
      const hay = f.fileExists(ruta);
      if (hay) await Promise.race([f.downloadFileFromiCloud(ruta), dormir(15000)]); // si falta sitio, el iPhone deja en iCloud lo que no se usa, y así no se puede leer
      const viejo = hay ? f.readString(ruta) : "";
      // los ajustes que Scriptable apunta arriba del archivo (icono, «Compartir») se conservan
      const ajustes = (viejo.match(/^\/\/ Variables used by Scriptable\.\n(?:\/\/ (?:These|icon-color|share-sheet|always-run)[^\n]*\n)*/) || [""])[0];
      if (viejo && n.archivo === "Vinted-Gangas.js") f.writeString(f.joinPath(f.documentsDirectory(), "Vinted-Gangas-anterior.js"), viejo);
      f.writeString(ruta, ajustes + n.texto);
    }
  } catch (err) { return mal("no se ha podido guardar (" + err.message + "). Ejecuta Vinted-Actualizar."); }
  return { que: "hecha", texto: "Versión " + man.numero + " instalada. Cierra con la ✕ y vuelve a abrir la app." };
}

// ---- copia en iCloud ----
// En la carpeta Scriptable de iCloud Drive. Cada iPhone escribe solo en su archivo: la copia de otro (o la de antes de borrar Scriptable) no
// se puede pisar, ni aunque iCloud tarde en traerla. Lo que iCloud aún no ha bajado puede salir como «.nombre.icloud».
const ES_COPIA = /^\.?(Vinted-Gangas-copia-[\w-]+\.json)(?:\.icloud)?$/;
// e.copia: { archivo, desde: cuándo empezó a hacerlas este iPhone, hora: la última buena, error, vistas: las de otros que ya se ofrecieron }
const deCopia = (x, que, clave) => (x[que] && Array.isArray(x[que][clave]) ? x[que][clave].filter(Boolean) : []);
const deFabrica = (b) => BUSQUEDAS_INICIALES.some((x) => JSON.stringify(x) === JSON.stringify(b)); // viene puesta y nadie la ha tocado
const hayAlgo = (x) => x.busquedas.some((b) => b && !deFabrica(b)) || [["inventario", "articulos"], ["favoritos", "favoritos"], ["ventas", "ventas"]].some(([que, clave]) => deCopia(x, que, clave).length);
const nuevaCopia = () => ({ archivo: "Vinted-Gangas-copia-" + hoyISO(new Date()) + "-" + Math.random().toString(36).slice(2, 7) + ".json", desde: Date.now(), hora: 0, error: "", vistas: [] });

// Lo que costaría rehacer (búsquedas, favoritos, inventario y lo vendido), por si se cambia de iPhone o se borra Scriptable. Las fotos,
// no. Mientras no haya nada que perder no se hace, para que la última copia que haya sea siempre una con algo. Si algo está guardado pero no
// se entiende, se queda la de antes. Apunta en e.copia cómo ha ido.
function hacerCopia(e) {
  try {
    const leer = (ruta, clave) => {
      if (!fm.fileExists(ruta)) return null;
      let x = null;
      try { x = JSON.parse(fm.readString(ruta)); } catch (err) { /* se dice abajo */ }
      if (!x || !Array.isArray(x[clave])) throw new Error("no se entiende lo guardado en el iPhone");
      return x;
    };
    const hora = Date.now();
    const copia = { version: 1, hora, busquedas: e.busquedas, inventario: leer(INV, "articulos"), favoritos: leer(FAV, "favoritos"), ventas: leer(VENTAS, "ventas") };
    if (!e.copia.hora && !hayAlgo(copia)) return;
    const nube = FileManager.iCloud();
    nube.writeString(nube.joinPath(nube.documentsDirectory(), e.copia.archivo), JSON.stringify(copia));
    Object.assign(e.copia, { hora, error: "" });
  } catch (err) {
    console.log("Sin copia en iCloud: " + err.message);
    e.copia.error = err.message || "no se sabe por qué";
  }
  guardar(e);
}

// Si en iCloud hay una copia de antes de que este iPhone hiciera las suyas, es de otro iPhone o de antes de borrar Scriptable: se ofrece
// una vez. Se junta con lo que haya aquí, que manda.
async function recuperarCopia(e) {
  const c = e.copia;
  let nube, ruta, otras;
  try {
    nube = FileManager.iCloud();
    ruta = (n) => nube.joinPath(nube.documentsDirectory(), n);
    otras = [...new Set(nube.listContents(nube.documentsDirectory()).map((n) => (n.match(ES_COPIA) || [])[1]))].filter((n) => n && n !== c.archivo && !c.vistas.includes(n));
  } catch (err) { return; } // sin iCloud
  if (!otras.length) return;
  await Promise.race([Promise.all(otras.map((n) => Promise.resolve(nube.downloadFileFromiCloud(ruta(n))).catch(() => {}))), dormir(8000)]);
  let x = null;
  const ofrecidas = [];
  for (const n of otras) {
    let texto, y = null;
    try { texto = nube.readString(ruta(n)); } catch (err) { continue; } // no ha llegado: otro día
    try { y = JSON.parse(texto); } catch (err) { /* rota */ }
    if (!y || !Array.isArray(y.busquedas) || !(y.hora < c.desde) || !hayAlgo(y)) { c.vistas.push(n); continue; } // rota, vacía, o de otro iPhone que se usa a la vez
    ofrecidas.push(n);
    if (!x || y.hora > x.hora) x = y;
  }
  if (!x) { guardar(e); return; }
  const preguntar = async (titulo, mensaje, si, no) => { const a = new Alert(); a.title = titulo; a.message = mensaje; a.addAction(si); if (no) a.addCancelAction(no); return (await a.presentAlert()) === 0; };
  const busquedas = x.busquedas.filter(Boolean), articulos = deCopia(x, "inventario", "articulos"), favoritos = deCopia(x, "favoritos", "favoritos"), ventas = deCopia(x, "ventas", "ventas");
  const quiere = await preguntar("Hay una copia de tus datos", "De " + haceTexto(Math.max(0, Date.now() - x.hora)) + ". Búsquedas: " + busquedas.length + ". Inventario: " + articulos.length + ". Favoritos: " + favoritos.length + ". ¿La recupero?", "Sí, recuperar", "No, seguir sin ella");
  if (quiere) {
    const juntar = (copia, aqui, id) => copia.filter((y) => !aqui.some((z) => id(z) === id(y))).concat(aqui);
    const i = cargarInventario(), f = cargarFavoritos(), v = cargarVentas();
    const deVenta = (y) => y.busqueda + " " + (y.a || {}).id;
    const antes = { busquedas: e.busquedas, actual: e.actual };
    e.busquedas = juntar(busquedas, e.busquedas.filter((b) => !deFabrica(b)), (b) => b.id);
    Object.assign(e, sinRepetidas(e));
    if (!e.busquedas.some((b) => b.id === e.actual)) e.actual = e.busquedas[0] ? e.busquedas[0].id : null;
    const bien = [
      !articulos.length || (i.ok && guardarInventario({ articulos: juntar(articulos, i.inv.articulos, (y) => y.id) })),
      !favoritos.length || (f.ok && guardarFavoritos(juntar(favoritos, f.lista, (y) => y.id))),
      !ventas.length || (!!v && guardarVentas({ vigilados: juntar(deCopia(x, "ventas", "vigilados"), v.vigilados, deVenta), ventas: juntar(ventas, v.ventas, deVenta), pistas: v.pistas })),
      guardar(e),
    ];
    if (!bien.every(Boolean)) {
      if (!bien[3]) Object.assign(e, antes);
      await preguntar("No se ha podido recuperar todo", "Puede que no quede sitio en el iPhone. La copia sigue en tu iCloud: al volver a abrir la app te la ofrezco otra vez.", "Vale");
      return;
    }
  }
  c.vistas.push(...ofrecidas);
  if (quiere) hacerCopia(e); else guardar(e); // la de este iPhone ya lo lleva todo
}

// ---- la app ----
const LA_APP = "scriptable:///run/Vinted-Gangas";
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
  let ojo = null; // cómo va lo de mirar las fotos
  let vistas = cargarOjos();
  ponerOjos(vistas, favs);
  let act = null; // cómo va la actualización de la app
  let mostrar = MOSTRAR; // cuántos de cada plataforma: «Ver más» lo sube, y con otra búsqueda se empieza otra vez
  const estadoPagina = () => paraPagina(e, { widget: leerWidget(), ojo, act, mostrar, ventas: ventasParaVer(), ocupado, mensaje, nueva: e.nueva && e.nueva.numero > VERSION ? e.nueva : null, solo: e.solo, vista: e.vista, ahora: Date.now(), hoy: hoyISO(new Date()), fotoDe: unaVez(fotoGuardada, "a"), detalleDe: (id) => e.detalles[id], inv: inv.articulos, invError: invAviso, fotoInv: unaVez(fotoInventario, "i"), favs, fotoFav: unaVez(fotoFavorito, "f"), favError: cargaFav.aviso });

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
  // Mira las fotos que falten: las de los favoritos y, para compararlas, las de lo que se ve. Si se ordena por parecido, las de toda la búsqueda; en la
  // pestaña Favoritos, las de todas. Cada foto se mira una vez. Lo hace la página, que va más deprisa.
  let ojeando = false, ojoPuesto = false, sinOjo = false;
  const noSeVe = new Set(); // fotos que no se han podido abrir: no se insiste hasta la próxima vez
  function porVer() {
    const faltan = (l) => l.filter((a) => a.foto && !vistas[a.id] && !noSeVe.has(a.id));
    const cfg = actual(e);
    if (!favs.length && !e.busquedas.some((b) => b.parecidoA)) return [];
    const todas = e.vista === "favoritos" ? e.busquedas : cfg ? [cfg] : [];
    const de = todas.flatMap((b) => { const v = vista(e, b); return !v ? [] : e.vista === "favoritos" || e.orden === "parecido" ? v.lista : seEnsenan(ordenar(v.lista, e.orden, b)); });
    return [...new Map(faltan(favs).concat(faltan(de)).map((a) => [a.id, a])).values()];
  }
  async function ponerOjo() {
    const t = await traerOjo();
    if (!t || cerrada) return false;
    for (let i = 0; i < t.length; i += 400000) await mandar("ojoTrozo(" + jsonSeguro(t.slice(i, i + 400000)) + ")");
    if (cerrada) return false;
    const r = await Promise.race([w.evaluateJavaScript("ojoListo()"), cierre]);
    if (!cerrada && r !== "si") console.log("El ojo: " + r);
    return r === "si";
  }
  async function datosDeFoto(a) {
    for (const r of [rutaFoto(a.id), rutaFotoFav(a.id)]) if (fm.fileExists(r)) return fm.read(r);
    const req = new Request(a.foto), d = await req.load();
    return req.response.statusCode === 200 ? d : null;
  }
  async function ojear() {
    if (ojeando || sinOjo) return;
    ojeando = true;
    let hechas = 0;
    try {
      for (let l = porVer(); l.length && !cerrada; l = porVer()) {
        await mandar("ojoVa(" + jsonSeguro(ojo = { van: hechas, de: hechas + l.length }) + ")");
        if (!ojoPuesto && !(ojoPuesto = await ponerOjo())) { sinOjo = !cerrada; ojo = { mal: true }; return; }
        const tanda = l.slice(0, 8);
        const fotos = (await Promise.all(tanda.map(async (a) => { try { const d = await datosDeFoto(a); return d && { id: a.id, src: "data:image/webp;base64," + d.toBase64String() }; } catch (err) { return null; } }))).filter(Boolean);
        if (cerrada) return;
        const esperan = new Set(fotos.map((f) => f.id));
        if (fotos.length) await mandar("ojoMira(" + jsonSeguro(fotos) + ")");
        for (let vueltas = 0; esperan.size && !cerrada && vueltas < 150; vueltas++) { // si en medio minuto no dice nada, se deja
          await Promise.race([dormir(200), cierre]);
          let r = null;
          try { r = JSON.parse(await Promise.race([w.evaluateJavaScript("ojoRecoge()"), cierre])); } catch (err) { /* la próxima vez */ }
          for (const id of Object.keys(r || {})) { esperan.delete(id); if (r[id]) vistas[id] = r[id]; vueltas = 0; }
        }
        if (cerrada) break;
        for (const a of tanda) if (!vistas[a.id]) noSeVe.add(a.id);
        ponerOjos(vistas, favs);
        hechas += tanda.length;
        if (hechas % 40 === 0) { vistas = guardarOjos(vistas, e, favs); ponerOjos(vistas, favs); await empujar(); }
      }
      ojo = null;
    } finally {
      ojeando = false;
      if (hechas) { vistas = guardarOjos(vistas, e, favs); ponerOjos(vistas, favs); }
      if (hechas || ojo) await empujar();
    }
  }
  const fotos = () => aparte(bajarFotos(e).then(ojear));
  const completar = () => { aparte(detalles()); fotos(); }; // las fotos, para que la próxima vez salgan al instante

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
        const r = await refrescar(e, cfg, empujar);
        fallos = r.fallos;
        favoritosLeidos(r.leidos);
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
    else fotos();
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
    ponerOjos(vistas, favs);
    return true;
  }
  // Los favoritos que salen en lo que se acaba de leer se ponen al día sin abrir su página.
  function favoritosLeidos(leidos) {
    if (cerrada) return; // puede haber otra abierta que ya sepa algo más nuevo
    if (favoritosEntre(favs, leidos)) cambiarFavoritos((l) => (favoritosEntre(l, leidos) || { lista: l }).lista);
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
    aparte(ojear());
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
      if (leido) { e.abiertos = Object.assign({}, e.abiertos, { [resto]: Date.now() }); guardar(e); await empujar(); } // «Ya visto»
    }
    else if (que === "actualizar") await refrescarAhora();
    else if (que === "elegir") await elegir(JSON.parse(resto));
    else if (que === "fav") await alternarFavorito(resto);
    else if (que === "fav-pegar") {
      const enlace = anuncioDeEnlace(Pasteboard.pasteString());
      if (!enlace) { mensaje = "En lo copiado no hay un enlace de un anuncio de Vinted o de Wallapop."; await empujar(); mensaje = ""; return; }
      if (!favs.some((f) => mismoAnuncio(f, enlace))) { await alternarFavorito(enlace.id, enlace); await mirarFavoritos(); aparte(ojear()); }
    }
    else if (que === "solo") { e.solo = resto === "1"; guardar(e); await empujar(); } // con otra lista: entran las que no cabían
    else if (que === "mas") { mostrar += MOSTRAR; await empujar(); }
    else if (que === "quitar") { e.quitados = Object.assign({}, e.quitados, { [resto]: Date.now() }); guardar(e); await empujar(); }
    else if (que === "devolver") { e.quitados = Object.assign({}, e.quitados); delete e.quitados[resto]; guardar(e); await empujar(); }
    else if (que === "ver-quitados") {
      const cfg = actual(e);
      const suyos = new Set(cfg && e.datos[cfg.id] ? e.datos[cfg.id].anuncios.map((a) => a.id) : []);
      e.quitados = Object.fromEntries(Object.entries(e.quitados).filter(([id]) => !suyos.has(id)));
      guardar(e); await empujar();
    }
    else if (que === "avisos") {
      e.avisos = resto === "1"; guardar(e);
      try {
        if (e.avisos) await notificar("Avisos encendidos", "Así te llegarán las gangas nuevas.", LA_APP); // la primera vez, el iPhone pide permiso
      } catch (err) {
        e.avisos = false; guardar(e);
        await mandar("errorForm(" + jsonSeguro("El iPhone no deja que Scriptable te avise (" + err.message + "). Enciéndelo en Ajustes → Notificaciones → Scriptable.") + "); $(\"av-si\").checked = false");
      }
      await empujar();
    }
    else if (que === "orden") { e.orden = ORDENES.includes(resto) ? resto : "ganga"; guardar(e); await empujar(); await bajarFotos(e); await ojear(); }
    else if (que === "envio") { e.soloEnvio = resto === "1"; guardar(e); await empujar(); } // con otra lista: entran los que no cabían
    else if (que === "cambiar") {
      if (!e.busquedas.some((b) => b.id === resto)) return;
      e.actual = resto; mostrar = MOSTRAR; guardar(e); mensaje = ""; await empujar();
      await alDia();
    } else if (que === "guardar") { // primero se guarda, y luego se le dice a la página
      let c;
      try { c = JSON.parse(resto); } catch (err) { return; }
      const anterior = c.id ? e.busquedas.find((b) => b.id === c.id) : null;
      const r = crearBusqueda(c, e.busquedas, anterior);
      if (!r.ok) return mandar("errorForm(" + jsonSeguro(r.error) + ")");
      const b = r.busqueda;
      const antes = { busquedas: e.busquedas, actual: e.actual, datos: e.datos, orden: e.orden, vista: e.vista };
      e.busquedas = anterior ? e.busquedas.map((x) => (x === anterior ? b : x)) : [...e.busquedas, b];
      e.actual = b.id;
      if (b.parecidoA && !anterior) { e.orden = "parecido"; e.vista = "gangas"; }
      if (anterior && urlBusqueda(b, 1) !== urlBusqueda(anterior, 1)) { e.datos = Object.assign({}, e.datos); delete e.datos[b.id]; } // otra cosa que buscar: lo leído ya no vale
      else if (anterior && e.datos[b.id] && quiereWallapop(b) && !quiereWallapop(anterior)) e.datos = Object.assign({}, e.datos, { [b.id]: Object.assign({}, e.datos[b.id], { hora: Math.min(e.datos[b.id].hora, Date.now() - MINUTOS_VIEJO * 60000 - 1000) }) }); // falta leer Wallapop
      Object.assign(e, sinRepetidas(e)); // si ya había una igual, se va a esa
      if (!guardar(e)) { Object.assign(e, antes); return mandar("errorForm(" + jsonSeguro("No se ha podido guardar en el iPhone. Vuelve a intentarlo.") + ")"); }
      mensaje = "";
      mostrar = MOSTRAR;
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
      const antes = e.vista;
      e.vista = resto === "inventario" || resto === "favoritos" ? resto : "gangas"; guardar(e);
      // al entrar y al salir de Favoritos, sus precios quedan vistos: el punto de la pestaña solo avisa de lo que baje después
      if ([antes, e.vista].includes("favoritos") && favs.some((f) => f.precio != null && f.precio !== f.sabido)) { cambiarFavoritos((l) => l.map((f) => (f.precio == null ? f : Object.assign({}, f, { sabido: f.precio })))); await empujar(); }
      if (e.vista === "favoritos") { await empujar(); aparte(mirarFavoritos().then(ojear)); aparte(ojear()); }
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
      hacerCopia(e);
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
      hacerCopia(e);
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
      delete e.datos[resto]; // lo que se sabe que se vendió se queda: si se vuelve a crear, sirve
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
    if (e.vista === "favoritos") aparte(mirarFavoritos().then(ojear));
    if (Date.now() - e.copia.hora > HORAS_ENTRE_COPIAS * 3600000) { hacerCopia(e); await empujar(); } // una al día, y cada vez que cambia el inventario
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

// Lo que avisa el widget, si se quiere: lo mejor de lo que no estaba antes de «desde» (o ha bajado desde entonces), y los favoritos que
// bajan. Como mucho, un aviso de cada. «avisados»: de qué se ha avisado ya y a qué precio. Si no se puede avisar, el widget sigue.
// «leerlas»: antes de avisar, se lee la descripción de la mejor (y si no es lo que parece, la de la siguiente): que no moleste por una imitación.
async function avisarNovedades(e, cfg, desde, bajan, avisados, leerlas) {
  if (!e.avisos) return;
  const clave = (a) => a.id + ":" + a.precio;
  const buscar = () => oportunidades(e, [cfg], loVendido(), Date.now(), loComprado()).filter((a) => (a.visto >= desde || a.bajo >= desde) && !avisados[clave(a)]);
  let nuevas = buscar();
  for (let n = 0; leerlas && n < 2 && nuevas.length && plataformaDe(nuevas[0]) === "vinted" && !nuevas[0].leida; n++) {
    try {
      const r = await paginaVinted(urlAnuncio(nuevas[0]));
      if (r.estado !== 200) break;
      const archivo = cargar(); // la app puede haber guardado algo mientras tanto
      for (const x of [e, archivo]) apuntarAnuncio(x, nuevas[0].id, r.texto);
      guardar(archivo);
      nuevas = buscar();
    } catch (err) { break; }
  }
  const mas = nuevas.length - 1;
  try {
    if (nuevas.length) {
      const a = nuevas[0];
      for (const x of nuevas) avisados[clave(x)] = desde;
      await notificar((a.ganga ? "Ganga" : "Recomendación") + " en " + PLATAFORMAS[plataformaDe(a)] + ": " + dinero(a.precio) + (a.ganga ? " (" + etiquetaDescuento(a) + ")" : ""),
        a.titulo + (a.gana > 0 ? "\nGanarías unos " + dinero(a.gana) : "") + (mas ? "\nY " + mas + " más en «" + cfg.nombre + "»" : ""), mas ? LA_APP : urlAnuncio(a));
    }
    if (bajan.length) {
      const b = bajan[0];
      await notificar("Ha bajado un favorito: " + dinero(b.favorito.precio), b.favorito.titulo + "\nAntes, " + dinero(b.antes) + (bajan.length > 1 ? "\nY " + (bajan.length - 1) + " más" : ""), bajan.length > 1 ? LA_APP : urlAnuncio(b.favorito));
    }
  } catch (err) { console.log("No se pudo avisar: " + err.message); }
}

// Lee una búsqueda, la que lleva más tiempo sin leerse (o sin intentarlo): una por vez, para no preguntar de más.
async function ponerseAlDia(e) {
  const ahora = Date.now();
  const x = leerWidget();
  if (!x.acaba && ahora - x.empieza < WIDGET_A_MEDIAS) return; // hay otro widget en ello
  if (x.empieza && !x.acaba) { x.ligero = x.acaba = ahora; guardarWidget(x); } // la última vez lo cortaron
  const ligero = esLigero(x, ahora);
  const cuando = (b) => Math.max(e.datos[b.id] ? e.datos[b.id].hora : 0, x.turno[b.id] || 0);
  const cfg = e.busquedas.filter((b) => !ligero || quiereWallapop(b)).sort((a, b) => cuando(a) - cuando(b))[0];
  if (!cfg || ahora - cuando(cfg) < MINUTOS_WIDGET * 60000) return;
  Object.assign(x, { empieza: ahora, acaba: 0 });
  x.turno[cfg.id] = ahora;
  const desde = x.pendientes[cfg.id] = x.pendientes[cfg.id] || ahora;
  guardarWidget(x);
  try {
    const { leidos } = await refrescar(e, cfg, null, ligero ? ["wallapop"] : null);
    const favoritos = cargarFavoritos();
    const r = favoritos.ok ? favoritosEntre(favoritos.lista, leidos) : null;
    if (r) guardarFavoritos(r.lista);
    await avisarNovedades(e, cfg, desde, r ? r.bajan : [], x.avisados, !ligero);
    delete x.pendientes[cfg.id];
    guardarWidget(x); // ya: si lo cortan bajando fotos, avisaría otra vez de lo mismo
    await bajarFotos(e);
  } finally { x.acaba = Date.now(); guardarWidget(x); }
}

// Lo que mide un widget según el ancho de la pantalla: [alto del pequeño y del mediano, ancho del mediano y del grande, alto del grande].
// Es la tabla de Apple (con dos iPhone del mismo ancho, el que menos). En los que no salen, lo que tocaría en el que menos.
const MEDIDAS_WIDGET = { 430: [170, 364, 382], 428: [170, 364, 382], 414: [157, 348, 357], 393: [158, 338, 354], 390: [158, 338, 354], 375: [148, 321, 324], 360: [155, 329, 345], 320: [141, 292, 311] };

// La foto recortada a su medida, para que pese poco: a los widgets les dejan muy poca memoria.
function recortar(foto, medida) {
  const d = new DrawContext();
  d.size = medida; d.respectScreenScale = true; d.opaque = false;
  const k = Math.max(medida.width / foto.size.width, medida.height / foto.size.height);
  const ancho = foto.size.width * k, alto = foto.size.height * k;
  d.drawImageInRect(foto, new Rect((medida.width - ancho) / 2, (medida.height - alto) / 2, ancho, alto));
  return d.getImage();
}

// Lo mejor de todas las búsquedas. Pequeño: uno. Mediano: tres en fila. Grande: seis. En la pantalla de bloqueo, solo letras.
function widget(e) {
  const w = new ListWidget();
  const familia = config.widgetFamily || "medium";
  const color = (claro, oscuro) => Color.dynamic(new Color(claro), new Color(oscuro));
  const escribir = (donde, texto, letra, tono, lineas) => { const x = donde.addText(texto); x.font = letra; x.lineLimit = lineas || 1; if (tono) x.textColor = tono; };
  const l = oportunidades(e, e.busquedas, loVendido(), Date.now(), loComprado());
  const leida = Math.max(0, ...Object.values(e.datos).map((d) => d.hora));
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  w.url = LA_APP;
  if (familia.startsWith("accessory")) {
    const a = l[0];
    escribir(w, familia === "accessoryCircular" ? "★ " + l.length : a ? (a.ganga ? etiquetaDescuento(a) + " · " : "") + dinero(a.precio) : "Sin gangas", Font.boldSystemFont(14));
    if (a && familia === "accessoryRectangular") escribir(w, a.titulo, Font.systemFont(12), null, 2);
    return w;
  }
  w.backgroundColor = color("#FFFFFF", "#191E1C");
  w.setPadding(12, 12, 12, 12);
  const tinta = color("#161A18", "#E6EAE8"), tenue = color("#68726D", "#99A39E");
  const grande = /^(large|extraLarge)/.test(familia), chico = familia === "small";
  const arriba = w.addStack();
  arriba.centerAlignContent();
  escribir(arriba, !l.length ? "Gangas" : "★ " + l.length + (chico ? "" : l.length === 1 ? " ganga" : " gangas"), Font.boldSystemFont(13), tinta);
  arriba.addSpacer();
  if (leida) escribir(arriba, haceTexto(Math.max(0, Date.now() - leida)), Font.systemFont(10), tenue);
  if (!l.length) {
    w.addSpacer();
    escribir(w, leida ? "Ninguna ganga ahora mismo" : "Todavía no se ha leído nada", Font.systemFont(13), tenue, 2);
    w.addSpacer();
    return w;
  }
  const pantalla = Device.screenSize();
  const lado = Math.min(pantalla.width, pantalla.height, 440); // tumbado, es el alto
  const [alto, ancho, altoGrande] = MEDIDAS_WIDGET[lado] || [lado * 0.379, lado * 0.84, lado * 0.862];
  const medida = new Size(Math.floor(chico ? alto - 24 : (ancho - 40) / 3), Math.floor(grande ? (altoGrande - 56) / 2 : alto - 48)); // sin los márgenes, el título y los huecos
  const porFila = chico ? 1 : 3;
  for (let i = 0; i < l.length && i < (grande ? EN_EL_WIDGET : porFila); i += porFila) {
    w.addSpacer(i ? 8 : 6);
    const fila = w.addStack();
    fila.spacing = 8;
    for (const a of l.slice(i, i + porFila)) {
      const c = fila.addStack();
      c.layoutVertically();
      c.size = medida;
      c.cornerRadius = 10;
      if (chico) w.url = urlAnuncio(a); else c.url = urlAnuncio(a);
      let foto = null;
      try { foto = fm.fileExists(rutaFoto(a.id)) ? fm.readImage(rutaFoto(a.id)) : null; } catch (err) { /* sin foto */ }
      if (foto) c.backgroundImage = recortar(foto, medida); else c.backgroundColor = color("#C9D1CD", "#3A4541");
      c.addSpacer();
      const pie = c.addStack();
      pie.layoutVertically();
      pie.backgroundColor = new Color("#000000", 0.6);
      pie.setPadding(4, 7, 5, 4);
      const linea = (texto, letra, tono) => { const x = pie.addStack(); escribir(x, texto, letra, new Color(tono)); x.addSpacer(); }; // el hueco la lleva a la izquierda
      if (grande) linea(a.titulo, Font.systemFont(10), "#FFFFFF");
      linea(dinero(a.precio), Font.boldSystemFont(14), "#FFFFFF");
      linea((a.ganga ? etiquetaDescuento(a) : "") + (a.ganga && a.gana > 0 ? " · " : "") + (a.gana > 0 ? "+" + Math.round(a.gana) + " €" : ""), Font.semiboldSystemFont(10), "#7CF0A8");
    }
    fila.addSpacer(); // con menos de tres, a la izquierda
  }
  w.addSpacer(); // y arriba
  return w;
}

if (typeof Script !== "undefined") (async () => {
  const e = cargar();
  const recibido = [...((args && args.urls) || []), ...((args && args.plainTexts) || [])].join(" ").trim();
  if (recibido) await compartido(recibido);
  else if (config.runsInWidget) {
    await ponerseAlDia(e);
    Script.setWidget(widget(e));
  } else {
    if (!e.copia) e.copia = nuevaCopia();
    try { await recuperarCopia(e); } catch (err) { console.log("No se pudo mirar la copia: " + err.message); } // la app se abre igual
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

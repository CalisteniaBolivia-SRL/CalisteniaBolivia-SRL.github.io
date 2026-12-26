/* =====================================================================================================
   Buscador de inmuebles (SIP) · servidor. Panel: dashboard/buscador-inmuebles.html.
   Todos los días a la hora configurada (07:40 de Bolivia) busca terrenos y locales en Asunción y Gran Asunción,
   los guarda en Firestore y mide qué hay alrededor (OpenStreetMap). No le escribe al director: las novedades se ven en el panel.
   Correo: solo las propuestas a dueños que el director aprobó («Sí va») y mandó desde la ficha, con el texto que vio.
   Fuentes que se leen solas: solo las que lo permiten.
     · Clasipar: su robots.txt permite las listas y las fichas, y sus reglas de uso no prohíben la lectura automática.
     · NO se leen (se cargan a mano): InfoCasas y RE/MAX lo prohíben en sus condiciones; MercadoLibre responde 403;
       Century 21 cierra su buscador en robots.txt; Properati ya no tiene sitio en Paraguay. Revisado el 25/12/2026.
   Reglas de la lectura: se relee robots.txt en cada corrida, de a una página por vez y con pausa, con tope por corrida
   y por mes. Ante un 403, 429 o CAPTCHA se corta esa fuente y se avisa; no se busca otro camino. El teléfono que
   Clasipar tapa detrás de un botón no se destapa: queda «sin dato».
   El texto de los avisos es dato: nunca se interpreta como instrucción y se escapa antes de ponerlo en el correo.
   Datos: inb_aviso, inb_cfg/reglas, inb_estado/{ultima,uso,cerrojo}, inb_corrida, inb_orden. Nada de esto va al repositorio.
   Secreto: INM_CORREO_CLAVE (contraseña de aplicación del Gmail que envía). El Gmail se carga en Configuración.
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const L = require("./buscador-logica");

if (!admin.apps.length) admin.initializeApp();
const INM_CORREO_CLAVE = defineSecret("INM_CORREO_CLAVE");
const REGION = "southamerica-east1", TZ = "America/La_Paz", UA = "buscador-inmuebles/1.0 (compatible; lectura diaria de avisos)";
const PAUSA = 900, CERROJO_MIN = 25;

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const hoyEn = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const horaEn = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
const PAUSA_MAPA = 3000, TOPE_MAPA = 6, TANDA_MAPA = 3, TOPE_REPASO = 40;
const fechaEs = (iso) => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "sin dato");

/* ---------- html ---------- */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ntilde: "ñ", Ntilde: "Ñ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", sup2: "²", deg: "°", ordm: "º" };
const entidades = (t) => t.replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (x, e) => { if (e[0] === "#") { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; } return ENT[e] || x; });
/* Saca código y el texto invisible que el sitio intercala. */
const limpiar = (h) => String(h).replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<span style="font-size:0[^>]*>[\s\S]*?<\/span>/gi, "");
const texto = (h) => entidades(String(h || "").replace(/<br\s*\/?>/gi, " · ").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const uno = (re, s) => { const m = re.exec(s); return m ? texto(m[1]) : ""; };

/* ---------- robots.txt ---------- */
/* Reglas que nos tocan (User-agent: *) → función(ruta) → permitido. Gana la regla más larga. */
function leerRobots(t) {
    const reg = []; let mio = false, enAgentes = false;
    String(t).split(/\r?\n/).forEach((l) => {
        const m = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(l); if (!m) return;
        const k = m[1].toLowerCase(), v = m[2].trim();
        if (k === "user-agent") { if (!enAgentes) mio = false; enAgentes = true; if (v === "*" || /buscador-inmuebles/i.test(v)) mio = true; return; }
        enAgentes = false;
        if (mio && v && (k === "disallow" || k === "allow")) reg.push({ ok: k === "allow", n: v.length, re: new RegExp("^" + v.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")) });
    });
    return (ruta) => { const q = reg.filter((r) => r.re.test(ruta)).sort((a, b) => b.n - a.n || Number(b.ok) - Number(a.ok))[0]; return !q || q.ok; };
}

/* ---------- lector con tope, pausa y corte ante bloqueos ---------- */
class Bloqueo extends Error {}
class Tope extends Error {}
function lector(tope, fetchFn, pausa) {
    const o = { lecturas: 0 };
    o.leer = async (url, sinTope) => {
        if (!sinTope && o.lecturas >= tope) throw new Tope("se llegó al tope de lecturas de la corrida");
        if (o.lecturas) await esperar(pausa == null ? PAUSA : pausa);
        o.lecturas++;
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
        try {
            const r = await (fetchFn || fetch)(url, { headers: { "User-Agent": UA, "Accept": "text/html,text/plain,*/*", "Accept-Language": "es-PY,es" }, signal: ctl.signal, redirect: "follow" });
            if (r.status === 403 || r.status === 429 || r.status === 401) throw new Bloqueo("el sitio no permite la lectura (respondió " + r.status + ")");
            const h = await r.text();
            if (r.status >= 500) throw new Error("respondió " + r.status);
            if (/(g-recaptcha-response|hcaptcha|cf-challenge|challenge-platform|captcha-delivery)/i.test(h) && h.length < 30000) throw new Bloqueo("el sitio pidió un CAPTCHA");
            return { estado: r.status, html: h };
        } catch (e) { if (e && e.name === "AbortError") throw new Error("no respondió en 20 segundos"); throw e; } finally { clearTimeout(t); }
    };
    return o;
}

/* ---------- Clasipar ---------- */
const CLASIPAR = "https://clasipar.paraguay.com";
/* Código de cada ciudad en Clasipar. Una zona agregada en Configuración que no esté acá se avisa en la corrida. */
const CIUDADES = { "asuncion": "asuncion-3", "lambare": "lambare-28", "fernando de la mora": "fernando-de-la-mora-23", "san lorenzo": "san-lorenzo-35", "luque": "luque-30", "mariano roque alonso": "mariano-roque-alonso-31", "capiata": "capiata-22", "aregua": "aregua-21", "san antonio": "san-antonio-34" };
const SECCIONES = [["terrenos", "terreno"], ["locales-oficinas-salones", "local"], ["depositos", "local"]];
const operacionDe = (t) => { const s = L.sinTildes(t); return /alquil/.test(s) && !/vend|venta/.test(s) ? "alquiler" : /vend|venta/.test(s) && !/alquil/.test(s) ? "venta" : null; };
const fotoDe = (u) => (u && !/img-load|logo|\/src\//.test(u) ? (u.startsWith("//") ? "https:" + u : u) : null);

/* Lista de una sección en una ciudad → tarjetas { link, titulo, operacion, precio, moneda, foto, vendedor }. */
function leerListaClasipar(html, tipo) {
    const o = [], vistos = {};
    limpiar(html).split(/<article class="box-anuncio/).slice(1).forEach((c) => {
        const m = /<a href="(https:\/\/clasipar\.paraguay\.com\/inmuebles\/[a-z-]+\/[^"]+-\d{4,9})" class="titAnuncio"(?:\s+title="([^"]*)")?/.exec(c); if (!m || vistos[m[1]]) return; vistos[m[1]] = 1;
        const p = L.leerPrecio(uno(/class="price">([\s\S]*?)<\/p>/, c));
        const de = uno(/Vendido por\s*<a[^>]*>([\s\S]*?)<\/a>/, c);
        o.push({ link: m[1], titulo: texto(m[2] || "").slice(0, 160), tipo, operacion: operacionDe(uno(/<h6>([\s\S]*?)Ofrecido por/, c)), precio: p.precio, moneda: p.moneda, foto: fotoDe((/<img src="([^"]+)"/.exec(c) || [])[1]), contacto: de.length > 2 ? de.slice(0, 120) : null });
    });
    return o;
}
/* Ficha → los datos que figuran; lo que no figura queda null. */
function leerFichaClasipar(html) {
    const s = limpiar(html), i = s.indexOf('class="tit-anuncio"'); if (i < 0) return null;
    const cuerpo = s.slice(Math.max(0, i - 400)), dato = (r) => uno(new RegExp("<span>\\s*" + r + ":?\\s*<\\/span>\\s*<h6>([\\s\\S]*?)<\\/h6>"), cuerpo);
    const p = L.leerPrecio(uno(/class="user-price">([\s\S]*?)<\/h3>/, cuerpo)), f = /(\d{2})\/(\d{2})\/(\d{4})/.exec(dato("Publicado el"));
    const g = /google\.com\/maps\/embed[^"']*?[?&]q=(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(html), co = g ? L.leerCoord(g[1] + "," + g[2]) : null;
    const an = uno(/infoAnunciante__header">[\s\S]*?<h5>([\s\S]*?)<(?:br|small|\/h5)/, cuerpo), fotos = [];
    (cuerpo.match(/\/\/clasicdn\.paraguay\.com\/pictures\/[^"'\s)]+\.(?:jpe?g|png|webp)/gi) || []).forEach((u) => { const x = "https:" + u; if (fotos.length < 6 && !fotos.includes(x)) fotos.push(x); });
    return { titulo: uno(/<h1 class="tit-anuncio">([\s\S]*?)<\/h1>/, cuerpo).slice(0, 160), operacion: operacionDe(uno(/<h6 class="pull-left">([\s\S]*?)<\/h6>/, cuerpo)), precio: p.precio, moneda: p.moneda, precioSinMoneda: p.dudoso,
        ciudad: dato("Ciudad") || null, direccion: dato("Zona").slice(0, 200) || null, publicado: f ? f[3] + "-" + f[2] + "-" + f[1] : null, contacto: an.length > 2 ? an.slice(0, 120) : null,
        descripcion: uno(/<p class="desc-user">([\s\S]*?)<\/p>/, cuerpo), fotos, ubic: co ? { lat: co.lat, lng: co.lng, de: "aviso" } : null };
}
/* Tarjeta + ficha → aviso listo para guardar. */
function armarAviso(t, f, zonaLista, r, tc, hoy) {
    f = f || {};
    const titulo = f.titulo || t.titulo, desc = f.descripcion || "", zona = L.zonaRegla(f.ciudad, r) || (f.ciudad ? f.ciudad : zonaLista), m = L.leerM2(titulo, desc, t.tipo), confirmar = [];
    const precio = f.precio || t.precio || null, moneda = f.precio ? f.moneda : t.moneda, delTitulo = operacionDe(titulo), operacion = delTitulo || f.operacion || t.operacion || null;
    /* algunos ponen «VENDO…» en la sección de alquiler: vale el título y se pide confirmar */
    if (delTitulo && (f.operacion || t.operacion) && delTitulo !== (f.operacion || t.operacion)) confirmar.push("si es venta o alquiler");
    if (m.dudoso) confirmar.push("los m²");
    if (precio && !moneda) confirmar.push("la moneda");
    const dudoso = L.precioRaro(L.aUsd(precio, moneda, tc), operacion, m.m2);
    if (dudoso) confirmar.push("el precio");
    return { link: L.linkLimpio(t.link), fuente: "Clasipar", titulo, tipo: t.tipo, operacion, zona: zona || null, direccion: f.direccion || null, m2: m.m2, precio, moneda: moneda || null, precioAviso: precio, monedaAviso: moneda || null, precioDudoso: dudoso,
        publicado: f.publicado || null, contacto: f.contacto || t.contacto || null, fotos: f.fotos && f.fotos.length ? f.fotos : t.foto ? [t.foto] : [], descripcion: desc.slice(0, 1200) || null, confirmar,
        senales: L.leerSenales(titulo, (f.direccion || "") + " . " + desc, m.m2, r), riesgos: L.leerRiesgos(titulo, desc), visto1: hoy, visto2: hoy, historial: precio ? [{ f: hoy, precio, moneda: moneda || null }] : [], baja: null, duplicadoDe: null,
        estado: "Nuevo", motivo: null, notas: [], sup: {}, manual: false, ubic: f.ubic || null, entorno: null, ubicOk: null, ubicLeida: true, decision: null, propuestas: [] };
}

/* Recorre las listas y lee la ficha de los que no conocemos. previos: { id: aviso }. */
async function buscarClasipar(r, tc, previos, hoy, lec) {
    const o = { nuevos: [], vistos: [], fallas: [], pendientes: 0 };
    const rb = await lec.leer(CLASIPAR + "/robots.txt"); const puede = rb.estado === 200 ? leerRobots(rb.html) : () => rb.estado === 404;
    const cola = [], ya = {};
    for (const zona of r.zonas) {
        const c = CIUDADES[L.sinTildes(zona)]; if (!c) { o.fallas.push("Clasipar: la zona «" + zona + "» no tiene código conocido"); continue; }
        for (const [sec, tipo] of SECCIONES) {
            const ruta = "/inmuebles/" + sec + "/localidad:" + c;
            if (!puede(ruta)) { o.fallas.push("Clasipar: su robots.txt ahora no permite leer " + sec); continue; }
            let x; try { x = await lec.leer(CLASIPAR + ruta); } catch (e) { if (e instanceof Bloqueo || e instanceof Tope) throw Object.assign(e, { parcial: o }); o.fallas.push("Clasipar, " + sec + " en " + zona + ": " + e.message); continue; }
            if (x.estado === 404 || x.estado === 410) continue;
            const l = leerListaClasipar(x.html, tipo);
            if (!l.length && /box-anuncio/.test(x.html)) o.fallas.push("Clasipar cambió el formato de su lista (" + sec + " en " + zona + ")");
            l.forEach((t) => { const id = L.idDe(t.link); if (ya[id]) return; ya[id] = 1; if (previos[id]) o.vistos.push({ id, precio: t.precio, moneda: t.moneda }); else cola.push([id, t, zona]); });
        }
    }
    o.leidos = Object.keys(ya).length;
    /* reparte las fichas entre zonas y secciones, así el tope no deja una zona afuera */
    const grupos = {}; cola.forEach((c) => { const k = c[2] + c[1].tipo + c[1].operacion; (grupos[k] || (grupos[k] = [])).push(c); });
    const turno = []; while (Object.keys(grupos).length) Object.keys(grupos).forEach((k) => { turno.push(grupos[k].shift()); if (!grupos[k].length) delete grupos[k]; });
    let seguidas = 0;
    /* avisos guardados antes de que se leyera el punto GPS: se repasan de a poco */
    o.repaso = [];
    for (const v of o.vistos.filter((x) => { const a = previos[x.id]; return !a.ubicLeida && !a.ubic && a.link && a.estado !== "Descartado" && !a.duplicadoDe; }).slice(0, TOPE_REPASO)) {
        try { const x = await lec.leer(previos[v.id].link), f = x.estado === 200 ? leerFichaClasipar(x.html) : null; o.repaso.push({ id: v.id, ubic: (f && f.ubic) || null }); }
        catch (e) { if (e instanceof Bloqueo) throw Object.assign(e, { parcial: o }); break; }
    }
    for (let i = 0; i < turno.length; i++) {
        const [id, t, zona] = turno[i];
        try {
            if (!puede(new URL(t.link).pathname)) continue;
            const x = await lec.leer(t.link); seguidas = 0;
            if (x.estado === 404 || x.estado === 410) continue;
            const f = leerFichaClasipar(x.html); if (!f) { o.fallas.push("Clasipar cambió el formato de sus fichas"); o.pendientes = turno.length - i; break; }
            o.nuevos.push(Object.assign({ id }, armarAviso(t, f, zona, r, tc, hoy)));
        } catch (e) {
            if (e instanceof Tope) { o.pendientes = turno.length - i; break; }
            if (e instanceof Bloqueo) throw Object.assign(e, { parcial: o });
            if (++seguidas >= 3) { o.fallas.push("Clasipar dejó de responder: " + e.message); o.pendientes = turno.length - i; break; }
        }
    }
    if (!o.leidos) throw Object.assign(new Error(o.fallas[0] ? o.fallas[0].replace(/^Clasipar[:,]?\s*/, "") : "no trajo ningún aviso"), { parcial: o });
    return o;
}
const FUENTES = [["Clasipar", buscarClasipar]];

/* ---------- qué hay alrededor (OpenStreetMap, gratis; solo viajan las coordenadas) ---------- */
const MAPA = "https://overpass-api.de/api/interpreter";
function distancia(p, a, b) {
    const R = 6371000, g = Math.PI / 180, k = Math.cos(p.lat * g), X = (q) => [(q.lon - p.lng) * g * k * R, (q.lat - p.lat) * g * R], A = X(a), B = X(b), d = [B[0] - A[0], B[1] - A[1]], l = d[0] * d[0] + d[1] * d[1];
    const t = l ? Math.max(0, Math.min(1, -(A[0] * d[0] + A[1] * d[1]) / l)) : 0; return Math.hypot(A[0] + t * d[0], A[1] + t * d[1]);
}
async function entorno(u, hoy, fetchFn) {
    const c = u.lat + "," + u.lng, z = "(around:600," + c + ")", q = "[out:json][timeout:20];(nwr" + z + "[shop];nwr" + z + '[amenity~"^(bank|pharmacy|restaurant|fast_food|cafe|bar|fuel|clinic|hospital|school|university|marketplace)$"];nwr' + z + "[office];);out count;way(around:1000," + c + ')[highway~"^(trunk|primary|secondary)$"];out tags geom;';
    const r = await (fetchFn || fetch)(MAPA + "?data=" + encodeURIComponent(q), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000) });
    if (r.status !== 200) throw new Error("respondió " + r.status);
    const j = JSON.parse(await r.text()), n = (j.elements || []).find((e) => e.type === "count"); if (!n) throw new Error("respuesta incompleta");
    let av = null; j.elements.forEach((w) => { const g = w.geometry || []; for (let i = 1; i < g.length; i++) { const m = distancia(u, g[i - 1], g[i]); if (m <= 1000 && (!av || m < av.m)) av = { m: Math.round(m), nombre: String((w.tags && w.tags.name) || "").slice(0, 80) || null }; } });
    return { comercios: Number(n.tags.total) || 0, avenida: av, f: hoy };
}
/* Primero los que cierran en los números. Si el servicio pide parar, se para. */
async function medirEntornos(l, r, tc, hoy, fetchFn, pausa) {
    const o = { hechos: {}, falla: null };
    for (const x of L.ordenar(l.map((a) => ({ a, c: L.calcular(a, r, tc) })), hoy).slice(0, TOPE_MAPA)) {
        if (Object.keys(o.hechos).length) await esperar(pausa == null ? PAUSA_MAPA : pausa);
        try { o.hechos[x.a.id] = await entorno(x.a.ubic, hoy, fetchFn); } catch (e) { o.falla = e.name === "TimeoutError" ? "no respondió" : e.message; break; }
    }
    return o;
}
/* Una tanda chica de ubicaciones pendientes. Si OpenStreetMap pide parar, sigue en la próxima vuelta. */
async function medirPendientes({ db, ahora, fetchFn, pausa }) {
    const q = await db.collection("inb_aviso").where("porMedir", "==", true).limit(TANDA_MAPA).get(), l = []; q.forEach((d) => l.push(Object.assign({}, d.data(), { id: d.id })));
    const o = await medirEntornos(l.filter((a) => a.ubic), L.reglas({}), null, hoyEn(ahora), fetchFn, pausa);
    for (const a of l) { if (!a.ubic) await db.collection("inb_aviso").doc(a.id).set({ porMedir: false }, { merge: true }); else if (o.hechos[a.id]) await db.collection("inb_aviso").doc(a.id).set({ entorno: o.hechos[a.id], porMedir: false }, { merge: true }); }
    if (l.length) console.log("inmueblesBuscador ubicaciones: " + Object.keys(o.hechos).length + " medidas de " + l.length + (o.falla ? " · OpenStreetMap: " + o.falla : ""));
    return o;
}
/* Los links cortos de Google Maps se siguen un paso; ningún otro sitio. */
async function puntoDe(t, fetchFn) {
    let c = L.leerCoord(t), u = String(t || "").trim();
    for (let i = 0; !c && i < 3 && /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//.test(u); i++) { const r = await (fetchFn || fetch)(u, { redirect: "manual", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) }); u = (r.headers && r.headers.get("location")) || ""; c = L.leerCoord(u); }
    return c;
}

/* ---------- tipo de cambio (lo guarda cambioDia, del Banco Central del Paraguay) ---------- */
async function tipoCambio(db, hoy) {
    const [y, m] = [+hoy.slice(0, 4), +hoy.slice(5, 7)];
    for (let i = 0; i < 3; i++) {
        const k = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7), d = await db.collection("hold_tc").doc(k).get(), ds = (d.exists && d.data().dias) || {};
        const dia = Object.keys(ds).filter((x) => ds[x] && ds[x].py > 0 && k + "-" + x <= hoy).sort().pop();
        if (dia) return { v: ds[dia].py, fecha: k + "-" + dia, fuente: "Banco Central del Paraguay" };
    }
    return null;
}

/* Primera vez: deja escritas las reglas de arranque. Después manda lo que diga el panel. */
async function asegurarCfg(db) {
    const ref = db.collection("inb_cfg").doc("reglas"), d = await ref.get();
    if (!d.exists) await ref.set(Object.assign({}, L.REGLAS, { remitente: "", por: "Sistema", actualizado: new Date().toISOString() }));
}

/* ---------- una corrida ---------- */
async function tomarCerrojo(db, ahora) {
    const ref = db.collection("inb_estado").doc("cerrojo");
    return db.runTransaction(async (t) => { const d = await t.get(ref), x = d.exists ? d.data() : {}; if (x.desde && ahora - Date.parse(x.desde) < CERROJO_MIN * 60000) return false; t.set(ref, { desde: ahora.toISOString() }); return true; });
}
const soltar = (db) => db.collection("inb_estado").doc("cerrojo").set({ desde: null });

async function buscar({ db, ahora, origen, fetchFn, pausa }) {
    const hoy = hoyEn(ahora), mes = hoy.slice(0, 7), est = db.collection("inb_estado");
    const [cfg, uso, tc, q] = await Promise.all([db.collection("inb_cfg").doc("reglas").get(), est.doc("uso").get(), tipoCambio(db, hoy), db.collection("inb_aviso").get()]);
    const r = L.reglas(cfg.exists ? cfg.data() : {}), usado = uso.exists && uso.data().mes === mes ? uso.data().lecturas || 0 : 0, previos = {};
    q.forEach((d) => { previos[d.id] = Object.assign({ id: d.id }, d.data()); });
    const res = { fecha: ahora.toISOString(), dia: hoy, origen, nuevos: 0, bajas: 0, vistos: 0, pendientes: 0, fuentes: [], fallas: [], tc, ok: false };
    if (!tc) res.fallas.push("Tipo de cambio: no hay ninguno guardado; los precios en guaraníes quedan sin pasar a dólares");
    else if (L.dias(tc.fecha, hoy) > 5) res.fallas.push("Tipo de cambio: el último guardado es del " + fechaEs(tc.fecha));
    const lec = lector(Math.max(0, Math.min(r.maxLecturas, r.topeMes - usado)), fetchFn, pausa), escribir = {}, v = tc && tc.v;
    for (const [nombre, fn] of FUENTES) {
        let o = null, error = null;
        try { if (r.topeMes - usado <= 0) throw new Tope("se llegó al tope de lecturas del mes"); o = await fn(r, v, previos, hoy, lec); }
        catch (e) { error = (e && e.message) || String(e); o = e && e.parcial; }
        if (error) res.fallas.push(nombre + ": " + error); if (o) res.fallas.push(...o.fallas.filter((f) => !error || !f.includes(error)));
        const cant = { nuevos: 0, vistos: 0 };
        if (o) {
            o.nuevos.forEach((a) => { const id = a.id, d = Object.assign({}, a); delete d.id; escribir[id] = d; previos[id] = a; cant.nuevos++; });
            o.vistos.forEach((x) => {
                const a = previos[x.id], c = { visto2: hoy }; cant.vistos++;
                /* se compara contra el precio que tenía el aviso, no contra el que haya corregido el director */
                const cmp = L.compararPrecio({ precio: a.precioAviso, moneda: a.monedaAviso, historial: a.historial }, x.precio, x.moneda, hoy, v);
                if (cmp) {
                    Object.assign(c, { precio: cmp.precio, moneda: cmp.moneda, precioAviso: cmp.precio, monedaAviso: cmp.moneda, historial: cmp.historial, precioDudoso: L.precioRaro(L.aUsd(cmp.precio, cmp.moneda, v), a.operacion, a.m2) });
                    if (cmp.baja) { c.baja = cmp.baja; c.avisadoBaja = null; res.bajas++; if (a.estado === "Descartado") { c.estado = "Nuevo"; c.notas = (a.notas || []).concat([{ f: ahora.toISOString(), por: "Sistema", t: "Volvió a la lista porque bajó de precio. Se había descartado por: " + (a.motivo || "sin motivo") }]).slice(-60); c.motivo = null; } }
                }
                escribir[x.id] = Object.assign(escribir[x.id] || {}, c); previos[x.id] = Object.assign({}, a, c);
            });
            (o.repaso || []).forEach((x) => { const c = { ubicLeida: true }; if (x.ubic) c.ubic = x.ubic; escribir[x.id] = Object.assign(escribir[x.id] || {}, c); previos[x.id] = Object.assign({}, previos[x.id], c); });
            res.pendientes += o.pendientes || 0;
        }
        res.nuevos += cant.nuevos; res.vistos += cant.vistos;
        res.fuentes.push({ nombre, ok: !error, error, nuevos: cant.nuevos, vistos: cant.vistos });
    }
    const faltan = Object.values(previos).filter((a) => a.ubic && !a.entorno && a.estado !== "Descartado"), med = await medirEntornos(faltan, r, v, hoy, fetchFn, pausa);
    /* las que quedan se miden solas, de a pocas, en las vueltas de cada 10 minutos */
    faltan.forEach((a) => { const e = med.hechos[a.id], c = e ? { entorno: e, porMedir: false } : { porMedir: true }; if (!e && a.porMedir) return; escribir[a.id] = Object.assign(escribir[a.id] || {}, c); previos[a.id] = Object.assign({}, previos[a.id], c); });
    res.medidos = Object.keys(med.hechos).length; res.porMedir = faltan.length - res.medidos;
    const dup = L.duplicados(Object.values(previos), v);
    Object.keys(dup).forEach((id) => { escribir[id] = Object.assign(escribir[id] || {}, { duplicadoDe: dup[id] }); previos[id].duplicadoDe = dup[id]; });
    const ids = Object.keys(escribir);
    for (let i = 0; i < ids.length; i += 400) { const b = db.batch(); ids.slice(i, i + 400).forEach((id) => b.set(db.collection("inb_aviso").doc(id), escribir[id], { merge: true })); await b.commit(); }
    res.ok = res.fuentes.some((f) => f.ok); res.lecturas = lec.lecturas; res.duracion = Math.round((Date.now() - ahora.getTime()) / 1000);
    res.gasto = Math.round((usado + lec.lecturas) * r.costoLectura * 100) / 100;
    await est.doc("uso").set({ mes, lecturas: usado + lec.lecturas, gasto: res.gasto });
    return { res, r, avisos: Object.values(previos), hoy };
}

/* ---------- correo ---------- */
const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/* La carta en PDF, tal cual el texto aprobado. */
function cartaPdf(texto, empresa) {
    return new Promise((ok, no) => {
        const P = require("pdfkit"), d = new P({ size: "A4", margin: 64, info: { Title: "Propuesta", Author: empresa } }), t = []; d.on("data", (x) => t.push(x)); d.on("end", () => ok(Buffer.concat(t))); d.on("error", no);
        d.font("Helvetica-Bold").fontSize(15).text(empresa); d.moveTo(64, d.y + 6).lineTo(531, d.y + 6).lineWidth(1).stroke("#1A1D21"); d.moveDown(1.6);
        /* las letras estándar del PDF no tienen emojis: se sacan */
        d.font("Helvetica").fontSize(11).text(texto.replace(/[^\n\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022]/g, ""), { lineGap: 3 }); d.end();
    });
}
/* Va a un tercero: solo se reintenta si seguro no salió (no conectó, o Gmail pidió probar más tarde). Solo da por enviado con la confirmación. */
async function mandar(correo, para, transporte, espera) {
    let error = "", hechos = 0;
    for (let i = 0; i < 3; i++) {
        if (i) await esperar(espera == null ? 15000 * i : espera);
        hechos++;
        try {
            const x = await transporte.sendMail({ from: transporte.de, to: para.join(", "), subject: correo.asunto, text: correo.texto, html: correo.html, attachments: correo.adjuntos });
            const ok = (x.accepted || []).map((e) => String(e.address || e).toLowerCase()), faltan = para.filter((p) => !ok.includes(p.toLowerCase()));
            if (/^250/.test(String(x.response || "")) && !faltan.length) return { ok: true, id: x.messageId || null, intentos: hechos, respuesta: String(x.response).slice(0, 120) };
            error = faltan.length ? "Gmail no aceptó a " + faltan.length + " destinatario(s)" : "Gmail no confirmó el envío (" + String(x.response || "sin respuesta").slice(0, 80) + ")"; break;
        } catch (e) { error = ((e && e.message) || String(e)).slice(0, 200); if (e && e.responseCode === 535) error = "Gmail no aceptó la clave de aplicación: hay que cargarla."; if (!(e && (e.command === "CONN" || (e.responseCode >= 400 && e.responseCode < 500)))) { if (!(e && e.responseCode)) error += ". Mirá en «Enviados» de Gmail antes de repetir"; break; } }
    }
    return { ok: false, error, intentos: hechos };
}
function gmail(usuario, clave, nombre) {
    const t = require("nodemailer").createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: usuario, pass: String(clave || "").replace(/\s/g, "") }, connectionTimeout: 20000, socketTimeout: 30000 });
    t.de = { name: nombre, address: usuario }; return t;
}
const CORREO = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
/* Manda al dueño la propuesta que el director aprobó. Todo se vuelve a comprobar acá. */
async function mandarPropuesta({ db, o, ahora, transporte, espera }) {
    const no = (error) => ({ estado: "error", error }), ref = db.collection("inb_aviso").doc(String(o.aviso || "x")), [d, cfg] = await Promise.all([ref.get(), db.collection("inb_cfg").doc("reglas").get()]);
    if (!d.exists) return no("Ese aviso no está en la lista.");
    const a = d.data(), c = cfg.exists ? cfg.data() : {}, para = String(o.para || "").trim(), texto = String(o.texto || "").trim(), asunto = String(o.asunto || "").replace(/[\r\n]+/g, " ").trim(), nivel = L.ubicacion(a, c).nivel;
    if (a.decision !== "si") return no("Falta marcar «Sí va» en este inmueble.");
    if (nivel === "falta" || nivel === "no") return no("Falta confirmar que la ubicación sirve.");
    if (!CORREO.test(para)) return no("El correo del dueño no es válido."); if (texto.length < 40 || texto.length > 6000 || !asunto || asunto.length > 200) return no("Revisá el asunto y el texto.");
    if (!CORREO.test(String(c.remitente || ""))) return no("Falta cargar en Configuración el Gmail que envía.");
    if ((a.propuestas || []).some((p) => p.medio === "correo" && p.para === para && p.texto === texto)) return no("Esa misma propuesta ya se le mandó a " + para + ".");
    const emp = String(c.razon || L.REGLAS.razon), html = "<div style=\"font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;max-width:640px;color:#1A1D21;white-space:pre-wrap\">" + esc(texto) + "</div>";
    const env = await mandar({ asunto, texto, html, adjuntos: [{ filename: "Propuesta.pdf", content: await cartaPdf(texto, emp), contentType: "application/pdf" }] }, [para], transporte || gmail(c.remitente, INM_CORREO_CLAVE.value(), emp), espera);
    if (!env.ok) return no("NO se envió: " + env.error);
    const f = ahora.toISOString(), por = String(o.por || "").slice(0, 120), x = { propuestas: (a.propuestas || []).concat([{ f, medio: "correo", para, por, asunto, texto }]).slice(-20), correo: para, notas: (a.notas || []).concat([{ f, por, t: "Propuesta enviada por correo a " + para + "." }]).slice(-60) };
    if (a.estado === "Nuevo" || a.estado === "Contactado" || a.estado === "Visitado") x.estado = "Carta enviada";
    await ref.set(x, { merge: true }); return { estado: "listo", aviso: o.aviso };
}

/* ---------- arranque ---------- */
/* ¿Toca la corrida del día? Después de la hora configurada, una vez por día; si se cortó a la mitad, hasta 3 intentos. */
function toca(r, prog, ahora) {
    if (!r.activo || horaEn(ahora) < r.hora) return false;
    const hoy = hoyEn(ahora); if (!prog || prog.dia !== hoy) return true;
    return !prog.terminada && (prog.intentos || 0) < 3;
}
async function correr({ db, ahora, origen, fetchFn, pausa }) {
    db = db || admin.firestore(); ahora = ahora || new Date();
    if (!(await tomarCerrojo(db, ahora))) return null;
    const ult = db.collection("inb_estado").doc("ultima");
    try {
        await ult.set({ corriendo: true, desde: ahora.toISOString() }, { merge: true });
        let res;
        try { res = (await buscar({ db, ahora, origen, fetchFn, pausa })).res; }
        catch (e) { console.error("inmueblesBuscador", e); res = { fecha: ahora.toISOString(), dia: hoyEn(ahora), origen, ok: false, fuentes: [], nuevos: 0, bajas: 0, vistos: 0, fallas: [((e && e.message) || String(e)).slice(0, 300)], tc: null }; }
        const guardar = { corriendo: false, desde: null, busqueda: res };
        if (origen === "programada") guardar.programada = res;
        await ult.set(guardar, { mergeFields: Object.keys(guardar) });
        await db.collection("inb_corrida").doc(res.fecha.replace(/[:.]/g, "-")).set(res);
        console.log("inmueblesBuscador " + origen + ": " + res.nuevos + " nuevos, " + res.bajas + " bajas, " + res.vistos + " ya vistos, " + (res.medidos || 0) + " ubicaciones medidas y " + (res.porMedir || 0) + " por medir" + (res.fallas.length ? " · " + res.fallas.join(" · ") : ""));
        return res;
    } finally { await soltar(db); }
}

exports.inmueblesDia = onSchedule({ schedule: "*/10 5-22 * * *", timeZone: TZ, region: REGION, timeoutSeconds: 900, memory: "256MiB", retryCount: 0, maxInstances: 1 }, async () => {
    const db = admin.firestore(); await asegurarCfg(db);
    const ahora = new Date(), [c, p] = await Promise.all([db.collection("inb_cfg").doc("reglas").get(), db.collection("inb_estado").doc("programada").get()]);
    const r = L.reglas(c.exists ? c.data() : {}), prog = p.exists ? p.data() : null; if (!toca(r, prog, ahora)) { await medirPendientes({ db, ahora }); return; }
    const hoy = hoyEn(ahora), n = (prog && prog.dia === hoy ? prog.intentos || 0 : 0) + 1; await p.ref.set({ dia: hoy, intentos: n, terminada: false });
    const res = await correr({ db, ahora, origen: "programada" });
    await p.ref.set({ dia: hoy, intentos: n, terminada: !!res });
});
/* Pedidos del panel: «Buscar ahora», leer un link, medir una ubicación y mandar una propuesta. Entran por Firestore (solo Dirección General puede crearlos). */
exports.inmueblesOrden = onDocumentCreated({ document: "inb_orden/{id}", region: REGION, timeoutSeconds: 540, memory: "256MiB", maxInstances: 3, retry: false, secrets: [INM_CORREO_CLAVE] }, async (ev) => {
    if (!ev.data) return; await atenderOrden({ db: admin.firestore(), ref: ev.data.ref, o: ev.data.data() || {}, ahora: new Date() });
});
async function atenderOrden({ db, ref, o, ahora, fetchFn, pausa, transporte, espera }) {
    const fin = (x) => ref.set(Object.assign({ fin: new Date().toISOString() }, x), { merge: true });
    try {
        if (o.tipo === "buscar") { const res = await correr({ db, ahora, origen: "a mano", fetchFn, pausa }); return await fin(res ? { estado: "listo", nuevos: res.nuevos } : { estado: "error", error: "Ya hay una búsqueda en marcha." }); }
        if (o.tipo === "propuesta") {
            /* Firestore puede entregar el mismo pedido dos veces: solo el primero manda */
            const mio = await db.runTransaction(async (t) => { const d = await t.get(ref); if (!d.exists || d.data().estado !== "pedido") return false; t.set(ref, { estado: "enviando" }, { merge: true }); return true; });
            if (!mio) return; return await fin(await mandarPropuesta({ db, o, ahora, transporte, espera }));
        }
        if (o.tipo === "ubicar") {
            const ra = db.collection("inb_aviso").doc(String(o.aviso || "x")); if (!(await ra.get()).exists) return await fin({ estado: "error", error: "Ese aviso no está en la lista." });
            const p = await puntoDe(o.link, fetchFn); if (!p) return await fin({ estado: "error", error: "No encontré el punto en ese link. Pegá el link de Google Maps o las coordenadas, por ejemplo -25.28, -57.63." });
            await ra.set({ ubic: Object.assign(p, { de: "cargada" }), entorno: null, ubicOk: null, porMedir: true }, { merge: true });
            try { await ra.set({ entorno: await entorno(p, hoyEn(ahora), fetchFn), porMedir: false }, { merge: true }); } catch (e) { return await fin({ estado: "error", error: "El punto quedó guardado. OpenStreetMap está ocupado: se mide solo en los próximos minutos." }); }
            return await fin({ estado: "listo", aviso: o.aviso });
        }
        if (o.tipo !== "leer") return await fin({ estado: "error", error: "Pedido desconocido." });
        const link = L.linkLimpio(o.link); if (!link || L.fuenteDe(link) !== "Clasipar" || !/^https:\/\/clasipar\.paraguay\.com\/inmuebles\/[a-z-]+\/[^/?]+-\d{4,9}$/.test(link)) return await fin({ estado: "error", error: "Ese sitio no se puede leer solo. Cargá los datos a mano." });
        const id = L.idDe(link), previo = await db.collection("inb_aviso").doc(id).get(); if (previo.exists) return await fin({ estado: "listo", aviso: id, repetido: true });
        const hoy = hoyEn(ahora), [c, tc] = await Promise.all([db.collection("inb_cfg").doc("reglas").get(), tipoCambio(db, hoy)]), r = L.reglas(c.exists ? c.data() : {}), lec = lector(3, fetchFn, pausa);
        const rb = await lec.leer(CLASIPAR + "/robots.txt"); if (rb.estado === 200 && !leerRobots(rb.html)(new URL(link).pathname)) throw new Error("el sitio no permite leer esa página");
        const x = await lec.leer(link), f = x.estado === 200 ? leerFichaClasipar(x.html) : null; if (!f) return await fin({ estado: "error", error: "El aviso ya no está publicado o cambió de formato." });
        const a = armarAviso({ link, tipo: /\/terrenos\//.test(link) ? "terreno" : "local" }, f, null, r, tc && tc.v, hoy); a.manual = true; if (a.ubic) { a.entorno = await entorno(a.ubic, hoy, fetchFn).catch(() => null); a.porMedir = !a.entorno; }
        await db.collection("inb_aviso").doc(id).set(a); return await fin({ estado: "listo", aviso: id });
    } catch (e) { await fin({ estado: "error", error: ((e && e.message) || String(e)).slice(0, 200) }); }
}
exports._internos = { asegurarCfg, leerRobots, lector, leerListaClasipar, leerFichaClasipar, armarAviso, buscarClasipar, tipoCambio, buscar, medirPendientes, entorno, puntoDe, cartaPdf, mandarPropuesta, mandar, toca, correr, atenderOrden, texto, limpiar, Bloqueo };

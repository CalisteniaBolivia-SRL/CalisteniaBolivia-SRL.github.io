/* =====================================================================================================
   Buscador de inmuebles (SIP) · servidor. Panel: dashboard/buscador-inmuebles.html.
   Todos los días a la hora configurada (07:40 de Bolivia) busca terrenos y locales en Asunción y Gran Asunción,
   los guarda en Firestore, los calcula con buscador-logica.js (sin IA) y manda el correo.
   Fuentes que se leen solas: solo las que lo permiten.
     · Clasipar: su robots.txt permite las listas y las fichas, y sus reglas de uso no prohíben la lectura automática.
     · NO se leen (se cargan a mano): InfoCasas y RE/MAX lo prohíben en sus condiciones; MercadoLibre responde 403;
       Century 21 cierra su buscador en robots.txt; Properati ya no tiene sitio en Paraguay. Revisado el 25/12/2026.
   Reglas de la lectura: se relee robots.txt en cada corrida, de a una página por vez y con pausa, con tope por corrida
   y por mes. Ante un 403, 429 o CAPTCHA se corta esa fuente y se avisa; no se busca otro camino. El teléfono que
   Clasipar tapa detrás de un botón no se destapa: queda «sin dato».
   El texto de los avisos es dato: nunca se interpreta como instrucción y se escapa antes de ponerlo en el correo.
   Datos: inb_aviso, inb_cfg/reglas, inb_estado/{ultima,uso,cerrojo}, inb_corrida, inb_orden. Nada de esto va al repositorio.
   Secretos: INM_CORREO_CLAVE (contraseña de aplicación de Gmail) e INM_CORREO_PARA (Gmail de arranque: destinatario y
   remitente hasta que se cambien en Configuración; va como secreto porque el repositorio es público).
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const L = require("./buscador-logica");

if (!admin.apps.length) admin.initializeApp();
const INM_CORREO_CLAVE = defineSecret("INM_CORREO_CLAVE"), INM_CORREO_PARA = defineSecret("INM_CORREO_PARA");
const REGION = "southamerica-east1", TZ = "America/La_Paz", UA = "buscador-inmuebles/1.0 (compatible; lectura diaria de avisos)";
const PANEL = "https://calisteniabolivia-srl.github.io/dashboard/buscador-inmuebles.html";
const PAUSA = 900, CERROJO_MIN = 25;

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const hoyEn = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const horaEn = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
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
    const an = uno(/infoAnunciante__header">[\s\S]*?<h5>([\s\S]*?)<(?:br|small|\/h5)/, cuerpo), fotos = [];
    (cuerpo.match(/\/\/clasicdn\.paraguay\.com\/pictures\/[^"'\s)]+\.(?:jpe?g|png|webp)/gi) || []).forEach((u) => { const x = "https:" + u; if (fotos.length < 6 && !fotos.includes(x)) fotos.push(x); });
    return { titulo: uno(/<h1 class="tit-anuncio">([\s\S]*?)<\/h1>/, cuerpo).slice(0, 160), operacion: operacionDe(uno(/<h6 class="pull-left">([\s\S]*?)<\/h6>/, cuerpo)), precio: p.precio, moneda: p.moneda, precioSinMoneda: p.dudoso,
        ciudad: dato("Ciudad") || null, direccion: dato("Zona").slice(0, 200) || null, publicado: f ? f[3] + "-" + f[2] + "-" + f[1] : null, contacto: an.length > 2 ? an.slice(0, 120) : null,
        descripcion: uno(/<p class="desc-user">([\s\S]*?)<\/p>/, cuerpo), fotos };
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
        estado: "Nuevo", motivo: null, notas: [], sup: {}, manual: false, avisadoNuevo: null, avisadoBaja: null };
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

/* Primera vez: deja escrita la configuración de arranque con el Gmail del secreto. Después manda lo que diga el panel. */
async function asegurarCfg(db, para) {
    const ref = db.collection("inb_cfg").doc("reglas"), d = await ref.get(), c = d.exists ? d.data() : {}, mail = String(para || "").trim(), n = {};
    if (!d.exists) Object.assign(n, L.REGLAS, { remitente: "", por: "Sistema", actualizado: new Date().toISOString() });
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { if (!(c.destinatarios || []).length) n.destinatarios = [mail]; if (!c.remitente) n.remitente = mail; }
    if (Object.keys(n).length) await ref.set(n, { merge: true });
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
            res.pendientes += o.pendientes || 0;
        }
        res.nuevos += cant.nuevos; res.vistos += cant.vistos;
        res.fuentes.push({ nombre, ok: !error, error, nuevos: cant.nuevos, vistos: cant.vistos });
    }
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
const COLOR = { "VA": "#1B7F4B", "VA CON AJUSTES": "#9A6A00", "SIN DATOS": "#555B63", "NO VA": "#B3261E" };
/* Qué va en el correo: nuevos y bajas que todavía no se avisaron, y hasta 3 anteriores buenos sin contactar. */
function elegirCorreo(avisos, r, tc, hoy) {
    const l = L.ordenar(avisos.filter((a) => !a.duplicadoDe && a.estado !== "Descartado" && a.estado !== "Cerrado").map((a) => ({ a, c: L.calcular(a, r, tc) })), hoy);
    const bajas = l.filter((x) => x.a.baja && !x.a.avisadoBaja && x.a.avisadoNuevo), nuevos = l.filter((x) => !x.a.avisadoNuevo && !x.a.manual);
    const antes = l.filter((x) => x.a.avisadoNuevo && !(x.a.baja && !x.a.avisadoBaja) && x.a.estado === "Nuevo" && /^VA/.test(x.c.veredicto)).slice(0, 3);
    return { nuevos, bajas, antes };
}
const TOPE_CORREO = 25;
function armarCorreo(sel, res, hoy) {
    const asunto = "Top inmuebles Asunción - " + fechaEs(hoy), va = (l, v) => l.filter((x) => x.c.veredicto === v).length, todos = sel.bajas.concat(sel.nuevos);
    const pl = (n, u, v) => n + " " + (n === 1 ? u : v), fallas = res.fallas.length ? "Aviso: " + res.fallas.join(" · ") : "";
    if (!res.ok) return { asunto: asunto + " - falló la búsqueda", texto: "La búsqueda de hoy falló: " + (res.fallas.join(" · ") || "sin detalle") + ". No se perdió nada; se reintenta mañana o con «Buscar ahora»: " + PANEL,
        html: "<p>La búsqueda de hoy <b>falló</b>: " + esc(res.fallas.join(" · ") || "sin detalle") + ".</p><p>No se perdió nada. Se reintenta mañana, o ahora desde el <a href=\"" + PANEL + "\">panel</a> con «Buscar ahora».</p>" };
    if (!todos.length) { const t = "Hoy no hay avisos nuevos ni bajas de precio." + (fallas ? " " + fallas : ""); return { asunto, texto: t, html: "<p>" + esc(t) + "</p>" }; }
    const nVa = va(todos, "VA"), nAj = va(todos, "VA CON AJUSTES"), mejor = todos.find((x) => /^VA/.test(x.c.veredicto));
    const concl = (nVa ? pl(nVa, "aviso cierra", "avisos cierran") + " con tus reglas" + (nAj ? " y " + nAj + " más si " + (nAj === 1 ? "baja" : "bajan") + " de precio" : "") : nAj ? "Ninguno cierra como está; " + pl(nAj, "cierra si baja", "cierran si bajan") + " de precio" : "Ninguno de los avisos nuevos cierra con tus reglas")
        + (mejor ? ". El primero para llamar: " + (mejor.a.zona || "zona sin dato") + ", " + (mejor.a.m2 ? L.redondo(mejor.a.m2) + " m²" : "m² sin dato") : "") + ".";
    const fila = (x) => { const a = x.a, c = x.c, p = c.pedido != null ? L.usd(c.pedido) : L.precioTexto(a), un = a.operacion === "alquiler" ? "/mes" : "";
        return { zona: a.zona || "sin dato", m2: a.m2 ? L.redondo(a.m2) + " m²" + ((a.confirmar || []).includes("los m²") ? " (confirmar)" : "") : "sin dato", op: a.operacion === "alquiler" ? "Alquiler" : a.operacion === "venta" ? "Venta" : "sin dato", pedido: p + (c.pedido != null ? un : ""), max: c.maximo > 0 ? L.usd(c.maximo) + un : c.maximo === 0 ? "no cierra" : "sin dato", ver: c.veredicto, link: a.link || PANEL + "#a=" + a.id, titulo: a.titulo || "Aviso" }; };
    const seccion = (t, l) => {
        if (!l.length) return { h: "", t: "" };
        const fs = l.slice(0, TOPE_CORREO).map(fila), mas = l.length - fs.length, cel = "padding:8px 6px;border-bottom:1px solid #DDD;vertical-align:top;font-size:14px";
        return { h: "<h3 style=\"margin:20px 0 6px;font-size:15px\">" + t + "</h3>" + fs.map((f) => "<div style=\"" + cel + "\"><b style=\"color:" + COLOR[f.ver] + "\">" + f.ver + "</b> · " + esc(f.zona) + " · " + esc(f.m2) + " · " + f.op + "<br>Piden <b>" + esc(f.pedido) + "</b> · máximo <b>" + esc(f.max) + "</b><br><a href=\"" + esc(f.link) + "\">" + esc(f.titulo) + "</a></div>").join("") + (mas > 0 ? "<p>Y " + mas + " más en el panel.</p>" : ""),
            t: "\n" + t.toUpperCase() + "\n" + fs.map((f) => "- " + f.ver + " | " + f.zona + " | " + f.m2 + " | " + f.op + " | piden " + f.pedido + " | máximo " + f.max + "\n  " + f.link).join("\n") + (mas > 0 ? "\nY " + mas + " más en el panel." : "") + "\n" };
    };
    const s = [seccion("Bajaron de precio", sel.bajas), seccion("Nuevos", sel.nuevos), seccion("Anteriores sin contactar", sel.antes)];
    const pie = "La renta a inquilinos es un supuesto. En los avisos de venta falta saber si el dueño acepta alquilar con opción." + (res.tc ? " Cambio: Gs " + L.redondo(res.tc.v) + " por dólar (" + res.tc.fuente + ", " + fechaEs(res.tc.fecha) + ")." : "") + (fallas ? " " + fallas : "");
    return { asunto, texto: concl + "\n" + s.map((x) => x.t).join("") + "\n" + pie + "\nPanel: " + PANEL,
        html: "<div style=\"font-family:Segoe UI,Arial,sans-serif;max-width:640px;color:#1A1D21\"><p style=\"font-size:16px\"><b>" + esc(concl) + "</b></p>" + s.map((x) => x.h).join("") + "<p style=\"color:#666;font-size:12px\">" + esc(pie) + "</p><p><a href=\"" + PANEL + "\">Abrir el panel</a></p></div>" };
}
/* Manda con hasta 3 intentos. Solo da por enviado si el servidor de Gmail aceptó a todos los destinatarios. */
async function mandar(correo, para, transporte, espera) {
    let error = "", hechos = 0;
    for (let i = 0; i < 3; i++) {
        if (i) await esperar(espera == null ? 15000 * i : espera);
        hechos++;
        try {
            const x = await transporte.sendMail({ from: transporte.de, to: para.join(", "), subject: correo.asunto, text: correo.texto, html: correo.html });
            const ok = (x.accepted || []).map((e) => String(e.address || e).toLowerCase()), faltan = para.filter((p) => !ok.includes(p.toLowerCase()));
            if (/^250/.test(String(x.response || "")) && !faltan.length) return { ok: true, id: x.messageId || null, intentos: hechos, respuesta: String(x.response).slice(0, 120) };
            error = faltan.length ? "Gmail no aceptó a " + faltan.length + " destinatario(s)" : "Gmail no confirmó el envío (" + String(x.response || "sin respuesta").slice(0, 80) + ")";
        } catch (e) { error = ((e && e.message) || String(e)).slice(0, 200); if (e && e.responseCode === 535) error = "Gmail rechazó la contraseña de aplicación. Hay que cargar una nueva."; }
    }
    return { ok: false, error, intentos: hechos };
}
function gmail(usuario, clave) {
    const t = require("nodemailer").createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: usuario, pass: String(clave || "").replace(/\s/g, "") }, connectionTimeout: 20000, socketTimeout: 30000 });
    t.de = '"Buscador de inmuebles" <' + usuario + ">"; return t;
}
async function correoDiario({ db, res, r, avisos, hoy, transporte, espera }) {
    if (!r.destinatarios.length || !r.remitente) return { ok: false, error: "Falta cargar los destinatarios o el Gmail que envía, en Configuración.", intentos: 0, fecha: new Date().toISOString() };
    const sel = elegirCorreo(avisos, r, res.tc && res.tc.v, hoy), c = armarCorreo(sel, res, hoy), env = await mandar(c, r.destinatarios, transporte || gmail(r.remitente, INM_CORREO_CLAVE.value()), espera);
    env.fecha = new Date().toISOString(); env.asunto = c.asunto; env.para = r.destinatarios.length;
    /* recién con la confirmación se marca cada aviso como avisado; si falló, entra en el próximo correo */
    if (env.ok && res.ok) {
        const marcas = {}; sel.nuevos.forEach((x) => { marcas[x.a.id] = { avisadoNuevo: hoy }; if (x.a.baja) marcas[x.a.id].avisadoBaja = hoy; }); sel.bajas.forEach((x) => { marcas[x.a.id] = Object.assign(marcas[x.a.id] || {}, { avisadoBaja: hoy }); });
        const ids = Object.keys(marcas); for (let i = 0; i < ids.length; i += 400) { const b = db.batch(); ids.slice(i, i + 400).forEach((id) => b.set(db.collection("inb_aviso").doc(id), marcas[id], { merge: true })); await b.commit(); }
    }
    return env;
}

/* ---------- arranque ---------- */
/* ¿Toca la corrida del día? Después de la hora configurada, una vez por día; si se cortó a la mitad, hasta 3 intentos. */
function toca(r, prog, ahora) {
    if (!r.activo || horaEn(ahora) < r.hora) return false;
    const hoy = hoyEn(ahora); if (!prog || prog.dia !== hoy) return true;
    return !prog.terminada && (prog.intentos || 0) < 3;
}
async function correr({ db, ahora, origen, conCorreo, fetchFn, transporte, pausa, espera }) {
    db = db || admin.firestore(); ahora = ahora || new Date();
    if (!(await tomarCerrojo(db, ahora))) return null;
    const ult = db.collection("inb_estado").doc("ultima");
    try {
        await ult.set({ corriendo: true, desde: ahora.toISOString() }, { merge: true });
        let x, res;
        try { x = await buscar({ db, ahora, origen, fetchFn, pausa }); res = x.res; }
        catch (e) { console.error("inmueblesBuscador", e); const c = await db.collection("inb_cfg").doc("reglas").get(); res = { fecha: ahora.toISOString(), dia: hoyEn(ahora), origen, ok: false, fuentes: [], nuevos: 0, bajas: 0, vistos: 0, fallas: [((e && e.message) || String(e)).slice(0, 300)], tc: null }; x = { res, r: L.reglas(c.exists ? c.data() : {}), avisos: [], hoy: res.dia }; }
        const guardar = { corriendo: false, desde: null, busqueda: res };
        if (conCorreo) { res.correo = await correoDiario(Object.assign({ db, transporte, espera }, x)).catch((e) => ({ ok: false, error: ((e && e.message) || String(e)).slice(0, 200), fecha: new Date().toISOString() })); guardar.correo = res.correo; if (!res.correo.ok) console.error("inmueblesBuscador, correo:", res.correo.error); }
        if (origen === "programada") guardar.programada = res;
        await ult.set(guardar, { mergeFields: Object.keys(guardar) });
        await db.collection("inb_corrida").doc(res.fecha.replace(/[:.]/g, "-")).set(res);
        console.log("inmueblesBuscador " + origen + ": " + res.nuevos + " nuevos, " + res.bajas + " bajas, " + res.vistos + " ya vistos" + (res.fallas.length ? " · " + res.fallas.join(" · ") : ""));
        return res;
    } finally { await soltar(db); }
}

exports.inmueblesDia = onSchedule({ schedule: "*/10 5-22 * * *", timeZone: TZ, region: REGION, timeoutSeconds: 900, memory: "256MiB", retryCount: 0, maxInstances: 1, secrets: [INM_CORREO_CLAVE, INM_CORREO_PARA] }, async () => {
    const db = admin.firestore(); await asegurarCfg(db, INM_CORREO_PARA.value());
    const ahora = new Date(), [c, p] = await Promise.all([db.collection("inb_cfg").doc("reglas").get(), db.collection("inb_estado").doc("programada").get()]);
    const r = L.reglas(c.exists ? c.data() : {}), prog = p.exists ? p.data() : null; if (!toca(r, prog, ahora)) return;
    const hoy = hoyEn(ahora), n = (prog && prog.dia === hoy ? prog.intentos || 0 : 0) + 1; await p.ref.set({ dia: hoy, intentos: n, terminada: false });
    const res = await correr({ db, ahora, origen: "programada", conCorreo: true });
    await p.ref.set({ dia: hoy, intentos: n, terminada: !!res });
});
/* Pedidos del panel: «Buscar ahora» y leer un link. Entran por Firestore (solo Dirección General puede crearlos). */
exports.inmueblesOrden = onDocumentCreated({ document: "inb_orden/{id}", region: REGION, timeoutSeconds: 540, memory: "256MiB", maxInstances: 1, retry: false }, async (ev) => {
    if (!ev.data) return; await atenderOrden({ db: admin.firestore(), ref: ev.data.ref, o: ev.data.data() || {}, ahora: new Date() });
});
async function atenderOrden({ db, ref, o, ahora, fetchFn, pausa }) {
    const fin = (x) => ref.set(Object.assign({ fin: new Date().toISOString() }, x), { merge: true });
    try {
        if (o.tipo === "buscar") { const res = await correr({ db, ahora, origen: "a mano", conCorreo: false, fetchFn, pausa }); return await fin(res ? { estado: "listo", nuevos: res.nuevos } : { estado: "error", error: "Ya hay una búsqueda en marcha." }); }
        if (o.tipo !== "leer") return await fin({ estado: "error", error: "Pedido desconocido." });
        const link = L.linkLimpio(o.link); if (!link || L.fuenteDe(link) !== "Clasipar" || !/^https:\/\/clasipar\.paraguay\.com\/inmuebles\/[a-z-]+\/[^/?]+-\d{4,9}$/.test(link)) return await fin({ estado: "error", error: "Ese sitio no se puede leer solo. Cargá los datos a mano." });
        const id = L.idDe(link), previo = await db.collection("inb_aviso").doc(id).get(); if (previo.exists) return await fin({ estado: "listo", aviso: id, repetido: true });
        const hoy = hoyEn(ahora), [c, tc] = await Promise.all([db.collection("inb_cfg").doc("reglas").get(), tipoCambio(db, hoy)]), r = L.reglas(c.exists ? c.data() : {}), lec = lector(3, fetchFn, pausa);
        const rb = await lec.leer(CLASIPAR + "/robots.txt"); if (rb.estado === 200 && !leerRobots(rb.html)(new URL(link).pathname)) throw new Error("el sitio no permite leer esa página");
        const x = await lec.leer(link), f = x.estado === 200 ? leerFichaClasipar(x.html) : null; if (!f) return await fin({ estado: "error", error: "El aviso ya no está publicado o cambió de formato." });
        const a = armarAviso({ link, tipo: /\/terrenos\//.test(link) ? "terreno" : "local" }, f, null, r, tc && tc.v, hoy); a.manual = true; a.avisadoNuevo = hoy;
        await db.collection("inb_aviso").doc(id).set(a); return await fin({ estado: "listo", aviso: id });
    } catch (e) { await fin({ estado: "error", error: ((e && e.message) || String(e)).slice(0, 200) }); }
}
exports._internos = { asegurarCfg, leerRobots, lector, leerListaClasipar, leerFichaClasipar, armarAviso, buscarClasipar, tipoCambio, buscar, elegirCorreo, armarCorreo, mandar, correoDiario, toca, correr, atenderOrden, texto, limpiar, Bloqueo };

/* «Virales» · lógica pura (sin red ni base de datos), para poder probarla. Bolivia y Paraguay usan lo mismo.
   Un «video» normalizado: { id, plataforma, enlace, autor, titulo, publicado (ms), duracion (s), vistas, likes, comentarios,
   compartidos, guardados, miniatura, audio, anuncio }. Un dato que la fuente no da queda en null («sin dato»): nunca se inventa. */
const DIA = 86400000;
const PALABRAS = ["calistenia", "calisthenics", "gym", "dominadas", "muscle up", "street workout", "rutina gym", "humor gym"];
const INICIAL = {
    palabras: PALABRAS, hashtags: PALABRAS.map((p) => p.replace(/\s+/g, "")), cuentas_tiktok: [], cuentas_instagram: [],
    activo: false, tope_usd: 60, por_dia: 5, dias: 30
};
const ESTADOS = ["propuesto", "por_hacer", "grabando", "editando", "publicado", "descartado"];
const FORMATOS = ["tutorial", "reto", "humor", "demostracion", "rutina", "error_comun", "transformacion", "motivacion", "opinion", "otro"];
/* Pesos del puntaje: lo que más pesa es cuántas veces superó el video lo normal de esa cuenta. */
const PESOS = { multiplo: 45, vistas_dia: 20, interaccion: 15, facilidad: 20 };

const num = (v) => { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
const texto = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max || 500);
const redondo = (n, d) => { const k = Math.pow(10, d || 0); return Math.round(n * k) / k; };
const tope01 = (n) => Math.max(0, Math.min(1, n));
/* Número o fecha ISO → milisegundos; null si no hay fecha. */
function momento(v) {
    if (v == null || v === "") return null;
    const n = Number(v);
    const ms = Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(v);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/* ---------- normalizar lo que devuelve cada red ---------- */
const url1 = (o) => { const u = o && Array.isArray(o.url_list) ? o.url_list.find((x) => /^https:/.test(x)) : null; return u || null; };
const PUBLICIDAD = /#(ad|ads|sponsored|publicidad|anuncio|colaboracionpagada|paidpartnership|publi)(?![\wáéíóúñ])/i;

function deTikTok(crudo) {
    const a = (crudo && crudo.aweme_info) || crudo || {};
    const id = String(a.aweme_id || a.id || ""), autor = texto(a.author && a.author.unique_id, 60);
    if (!/^\d{5,30}$/.test(id) || !autor) return null;
    const st = a.statistics || {}, v = a.video || {}, m = a.music || {}, dur = num(v.duration);
    const mp4 = [url1(v.download_no_watermark_addr), url1(v.play_addr), url1(v.download_addr)].filter(Boolean);
    return {
        id: "tt_" + id, plataforma: "tiktok", enlace: "https://www.tiktok.com/@" + autor + "/video/" + id, autor,
        autor_nombre: texto(a.author.nickname, 80) || autor, seguidores: num(a.author.follower_count) || null,
        titulo: texto(a.desc, 600), publicado: momento(a.create_time || a.create_time_utc), duracion: dur == null || !dur ? null : redondo(dur > 1000 ? dur / 1000 : dur, 1),
        vistas: num(st.play_count), likes: num(st.digg_count), comentarios: num(st.comment_count), compartidos: num(st.share_count), guardados: num(st.collect_count),
        miniatura: url1(v.origin_cover) || url1(v.cover) || url1(v.dynamic_cover), audio: m.title ? { titulo: texto(m.title, 120), autor: texto(m.author, 80) || null } : null,
        anuncio: a.is_ad === true || a.is_ads === true || a.is_paid_content === true || PUBLICIDAD.test(a.desc || ""), mp4, es_video: !a.image_post_info
    };
}
/* Sirve para la búsqueda de reels, el hashtag, los reels de una cuenta y el detalle de una publicación. */
function deInstagram(crudo) {
    const p = (crudo && crudo.media) || crudo || {};
    const cod = String(p.shortcode || p.code || ""), du = Object.assign({}, p.user, p.owner), autor = texto(du.username || (p.user && p.user.username), 60);
    if (!/^[\w-]{5,40}$/.test(cod) || !autor) return null;
    const cap = p.caption && typeof p.caption === "object" ? p.caption.text : p.caption;
    const borde = ((((p.edge_media_to_caption || {}).edges || [])[0] || {}).node || {}).text;
    const cuenta = (o) => num(o && o.count), titulo = texto(cap || borde, 600), m = p.clips_music_attribution_info || null;
    const mini = p.thumbnail_src || p.display_url || p.display_uri || (((p.image_versions2 || {}).candidates || [])[0] || {}).url || null;
    const mp4 = [p.video_url].concat((p.video_versions || []).map((x) => x && x.url)).filter((x) => /^https:/.test(x || ""));
    const vistas = [p.play_count, p.ig_play_count, p.video_play_count].map(num).find((x) => x != null && x > 0);
    /* Instagram manda -1 o nada cuando la cuenta oculta los «me gusta»: queda sin dato. */
    const likes = [num(p.like_count), cuenta(p.edge_media_preview_like)].find((x) => x != null);
    const coment = [num(p.comment_count), cuenta(p.edge_media_to_parent_comment), cuenta(p.edge_media_preview_comment)].find((x) => x != null);
    return {
        id: "ig_" + cod, plataforma: "instagram", enlace: "https://www.instagram.com/reel/" + cod + "/", autor, autor_nombre: texto(du.full_name, 80) || autor,
        seguidores: [num(du.follower_count), cuenta(du.edge_followed_by)].find((x) => x != null) ?? null, titulo,
        publicado: momento(p.taken_at || p.created_at || p.taken_at_timestamp), duracion: num(p.video_duration) || null,
        vistas: vistas ?? null, likes: likes ?? null, comentarios: coment ?? null, compartidos: num(p.share_count ?? p.reshare_count), guardados: null,
        miniatura: /^https:/.test(mini || "") ? mini : null, audio: m && m.song_name ? { titulo: texto(m.song_name, 120), autor: texto(m.artist_name, 80) || null } : null,
        anuncio: p.is_ad === true || p.is_paid_partnership === true || p.is_affiliate === true || PUBLICIDAD.test(titulo), mp4, es_video: p.is_video !== false
    };
}

/* ---------- filtrar en nuestro servidor (los filtros de la API no son confiables) ---------- */
const huella = (v) => { const t = v.titulo.toLowerCase().replace(/[#@][\wáéíóúñ]+/g, "").replace(/[^a-z0-9áéíóúñ]+/g, " ").trim(); return t.length >= 15 ? t.slice(0, 80) + "|" + (v.duracion ? Math.round(v.duracion) : "?") : null; };
function filtrar(lista, o) {
    const ahora = o.ahora, dias = o.dias || 30, vistos = new Set(o.vistos || []), ids = new Map(), huellas = new Set(), quitados = { anuncio: 0, repetido: 0, viejo: 0, sin_fecha: 0, ya_estaba: 0, no_video: 0 };
    lista.filter(Boolean).forEach((v) => {
        if (v.es_video === false || (v.duracion && v.duracion > 180)) { quitados.no_video++; return; }
        if (v.anuncio) { quitados.anuncio++; return; }
        if (vistos.has(v.id)) { quitados.ya_estaba++; return; }
        if (!v.publicado) { quitados.sin_fecha++; return; }
        if (v.publicado > ahora + DIA || ahora - v.publicado > dias * DIA) { quitados.viejo++; return; }
        const h = huella(v);
        if (ids.has(v.id) || (h && huellas.has(h))) { quitados.repetido++; const x = ids.get(v.id); if (x) ["vistas", "likes", "comentarios", "compartidos", "duracion"].forEach((k) => { if (x[k] == null) x[k] = v[k]; }); return; }
        if (h) huellas.add(h);
        ids.set(v.id, Object.assign({}, v));
    });
    return { videos: [...ids.values()], quitados };
}
/* Quiénes merecen que se gaste un crédito en mirar su cuenta: los de más movimiento por día, repartidos entre las dos redes y sin repetir autor más de 2 veces. */
function preseleccion(videos, ahora, porRed) {
    const fuerza = (v) => { const d = Math.max(1, (ahora - v.publicado) / DIA); return ((v.vistas || 0) + 12 * (v.likes || 0) + 40 * (v.comentarios || 0)) / d; };
    return ["tiktok", "instagram"].reduce((t, red) => {
        const autores = {};
        return t.concat(videos.filter((v) => v.plataforma === red).sort((a, b) => fuerza(b) - fuerza(a)).filter((v) => (autores[v.autor] = (autores[v.autor] || 0) + 1) <= 2).slice(0, porRed));
    }, []);
}
/* Mediana de vistas de la cuenta, sin contar el mismo video. Con menos de 5 videos no es una mediana seria: sin dato. */
function mediana(lista) { const s = lista.slice().sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; }
function medianaCuenta(videos, menos) {
    const v = (videos || []).filter((x) => x && x.id !== menos && num(x.vistas) > 0).map((x) => x.vistas);
    return v.length >= 5 ? mediana(v) : null;
}

/* ---------- puntaje ---------- */
function puntaje(v, o) {
    const ahora = o.ahora, dias = v.publicado ? Math.max(0.5, (ahora - v.publicado) / DIA) : null;
    const med = num(o.mediana), vistas = num(v.vistas), fac = num(o.facilidad);
    const multiplo = vistas != null && med ? vistas / med : null;
    const vdia = vistas != null && dias ? vistas / dias : null;
    const partes = [v.likes, v.comentarios, v.compartidos].map(num), hay = partes.some((x) => x != null);
    const inter = vistas && hay ? partes.reduce((s, x) => s + (x || 0), 0) / vistas : null;
    /* Escalas: 30 veces lo normal = 100; de 1.000 a 1.000.000 de vistas por día; 12 % de interacción = 100. */
    const nota = {
        multiplo: multiplo == null ? null : tope01(Math.log(Math.max(multiplo, 1)) / Math.log(30)) * 100,
        vistas_dia: vdia == null ? null : tope01(Math.log10(Math.max(vdia, 1000) / 1000) / 3) * 100,
        interaccion: inter == null ? null : tope01(inter / 0.12) * 100,
        facilidad: fac == null ? null : Math.min(100, fac)
    };
    let suma = 0, peso = 0;
    Object.keys(PESOS).forEach((k) => { if (nota[k] != null) { suma += nota[k] * PESOS[k]; peso += PESOS[k]; } });
    if (!peso) return { total: null, partes: nota, multiplo: null, vistas_dia: null, interaccion: null, faltan: Object.keys(PESOS) };
    /* Lo que falta no se completa: baja la confianza (hasta 40 % menos), así un video sin mediana no le gana a uno medido. */
    const base = suma / peso * (0.6 + 0.4 * peso / 100), ajuste = num(o.ajuste) || 1;
    return {
        total: Math.round(Math.max(0, Math.min(100, base * ajuste))), partes: Object.fromEntries(Object.entries(nota).map(([k, x]) => [k, x == null ? null : Math.round(x)])),
        multiplo: multiplo == null ? null : redondo(multiplo, 1), vistas_dia: vdia == null ? null : Math.round(vdia), interaccion: inter == null ? null : redondo(inter * 100, 1),
        mediana: med, ajuste: redondo(ajuste, 2), faltan: Object.keys(PESOS).filter((k) => nota[k] == null)
    };
}
/* Los mejores del día: por puntaje, máximo uno por autor. */
function elegir(lista, n) {
    const autores = new Set();
    return lista.filter((x) => x.puntaje && x.puntaje.total != null).sort((a, b) => b.puntaje.total - a.puntaje.total || (b.vistas || 0) - (a.vistas || 0))
        .filter((x) => { const k = x.plataforma + x.autor.toLowerCase(); if (autores.has(k)) return false; autores.add(k); return true; }).slice(0, n);
}

/* ---------- resultados propios: 24 h, 72 h y 7 días ---------- */
const MEDIDAS = [["h24", 24, 36], ["h72", 72, 96], ["d7", 168, 240]];
/* Qué medir ahora. «tarde» = ya pasó la ventana (se pegó el enlace tarde): queda «sin dato», no se pone un número de otro momento. */
function porMedir(res, ahora) {
    if (!res || !res.publicado) return { medir: null, tarde: [] };
    const h = (ahora - res.publicado) / 3600000, m = res.medidas || {}, tarde = []; let medir = null;
    MEDIDAS.forEach(([k, desde, hasta]) => { if (m[k]) return; if (h > hasta) tarde.push(k); else if (h >= desde && !medir) medir = k; });
    return { medir, tarde };
}
const mejorMedida = (res) => { const m = (res && res.medidas) || {}; return ["d7", "h72", "h24"].map((k) => m[k]).find((x) => x && num(x.vistas) != null) || null; };
/* Por formato: cuánto rinde contra el promedio propio, comparando siempre la misma medida (7 días). Ajusta el puntaje recién con 3 videos, y como mucho ±15 %. */
function formatos(tareas) {
    const f = {};
    tareas.filter((t) => t.estado === "publicado" && t.resultado).forEach((t) => {
        const d7 = ((t.resultado.medidas || {}).d7) || null, x = (f[t.formato || "otro"] = f[t.formato || "otro"] || { publicados: 0, v: [] });
        x.publicados++; if (d7 && num(d7.vistas) != null) x.v.push(d7.vistas);
    });
    const todas = Object.values(f).flatMap((x) => x.v), general = mediana(todas);
    return Object.keys(f).map((k) => {
        const med = mediana(f[k].v), r = med != null && general ? med / general : null;
        return { formato: k, publicados: f[k].publicados, medidos: f[k].v.length, mediana_7d: med, contra_promedio: r == null ? null : redondo(r, 2), ajuste: r != null && f[k].v.length >= 3 && todas.length >= 5 ? redondo(Math.max(0.85, Math.min(1.15, Math.pow(r, 0.25))), 2) : 1 };
    }).sort((a, b) => (b.contra_promedio || 0) - (a.contra_promedio || 0) || b.publicados - a.publicados);
}

/* ---------- gasto ---------- */
/* Dólares por millón de tokens [entrada, salida, lectura de caché]. */
const PRECIOS = [[/^claude-opus-5-[56]/, 4, 20, 0.2], [/^claude-(opus|fable)/, 10, 50, 1], [/^claude-sonnet/, 3, 15, 0.3], [/^claude-haiku-5/, 0.5, 2.5, 0.05], [/./, 10, 50, 1]];
const USD_CREDITO = 47 / 25000;   // paquete de 25.000 créditos de ScrapeCreators
function costoIA(modelo, uso) {
    const p = PRECIOS.find((x) => x[0].test(String(modelo || ""))), u = uso || {};
    return ((u.input_tokens || 0) * p[1] + (u.cache_creation_input_tokens || 0) * p[1] * 1.25 + (u.cache_read_input_tokens || 0) * p[3] + (u.output_tokens || 0) * p[2]) / 1e6;
}

/* ---------- transcripción ---------- */
const reloj = (s) => { const m = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/.exec(s); return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number((m[4] + "00").slice(0, 3)) / 1000 : null; };
function deVTT(vtt) {
    const r = [];
    String(vtt || "").replace(/\r/g, "").split(/\n{2,}/).forEach((b) => {
        const l = b.split("\n"), i = l.findIndex((x) => x.includes("-->")); if (i < 0) return;
        const [a, z] = l[i].split("-->"), t = texto(l.slice(i + 1).join(" ").replace(/<[^>]+>/g, ""), 1000), ini = reloj(a), fin = reloj(z);
        if (t && ini != null) r.push({ inicio: redondo(ini, 2), fin: fin == null ? null : redondo(fin, 2), texto: t });
    });
    return r;
}
/* { frases: [{inicio, fin, texto}], origen: "subtitulos" | "automatica", con_tiempos } o null si el video no tiene voz. */
function transcripcion(d) {
    const x = d && Array.isArray(d.transcripts) ? d.transcripts[0] : d; if (!x) return null;
    const crudo = typeof x.transcript === "string" ? x.transcript : typeof x.text === "string" ? x.text : "", vtt = /-->/.test(crudo);
    let frases = (x.transcript_with_timestamp || []).map((f) => ({ inicio: num(f.start), fin: num(f.end), texto: texto(f.text, 1000) })).filter((f) => f.texto && f.inicio != null);
    if (!frases.length && vtt) frases = deVTT(crudo);
    if (frases.length) return { frases, con_tiempos: true, origen: vtt ? "subtitulos" : "automatica" };
    const t = vtt ? "" : texto(crudo, 12000);
    return t ? { frases: [{ inicio: null, fin: null, texto: t }], con_tiempos: false, origen: "automatica" } : null;
}

/* ---------- cortes y cuadros ---------- */
/* Cortes de cámara medidos en el video → tramos [inicio, fin]. Junta los de menos de 0,3 s (destellos). */
function tramos(cortes, dur) {
    const c = [0]; (cortes || []).filter((x) => x > 0.3 && x < dur - 0.3).sort((a, b) => a - b).forEach((x) => { if (x - c[c.length - 1] >= 0.3) c.push(redondo(x, 2)); });
    return c.map((x, i) => [x, i + 1 < c.length ? c[i + 1] : redondo(dur, 2)]);
}
/* En qué segundos sacar cuadros: el gancho bien de cerca (cada 0,5 s hasta el 3) y después 1 a 3 por toma, hasta «max». */
function instantes(tr, dur, max) {
    const s = new Set(); for (let x = 0; x <= Math.min(3, dur - 0.1); x += 0.5) s.add(redondo(x, 2));
    const resto = []; tr.forEach(([a, z]) => { const l = z - a; (l > 4 ? [0.12, 0.5, 0.88] : l > 1.5 ? [0.25, 0.75] : [0.5]).forEach((k) => resto.push(redondo(a + l * k, 2))); });
    const libres = Math.max(0, max - s.size), cand = resto.filter((x) => x > 3 && x < dur - 0.05), paso = Math.max(1, cand.length / Math.max(1, libres));
    for (let i = 0; i < cand.length; i += paso) s.add(cand[Math.floor(i)]);
    return [...s].sort((a, b) => a - b).slice(0, max);
}

/* ---------- guion ---------- */
const palabrasDe = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/).filter(Boolean);
/* Frases del guion nuevo que repiten 6 o más palabras seguidas del original. */
function copiado(guion, original) {
    const o = " " + palabrasDe(original).join(" ") + " ", mal = [];
    if (o.length < 10) return mal;
    guion.forEach((g) => { const p = palabrasDe(g); for (let i = 0; i + 6 <= p.length; i++) if (o.includes(" " + p.slice(i, i + 6).join(" ") + " ")) { mal.push(p.slice(i, i + 6).join(" ")); break; } });
    return mal;
}
const logoDe = (pais) => "Calistenia Company " + (pais === "paraguay" ? "Paraguay" : "Bolivia");
/* Siempre cierra con el logo: lo pone el servidor, no depende de que la IA se acuerde. */
function cerrarConLogo(escenas, pais) {
    const e = (escenas || []).filter((x) => !x.es_logo).map((x, i) => Object.assign({}, x, { escena: i + 1 }));
    const fin = e.length ? num(e[e.length - 1].fin) || 0 : 0;
    return e.concat([{ escena: e.length + 1, inicio: fin, fin: redondo(fin + 2, 1), plano: "Placa final", accion: "Logo de " + logoDe(pais) + " a pantalla completa, fondo negro.", dialogo: "", texto_pantalla: logoDe(pais), es_logo: true }]);
}
/* Con el permiso del autor cargado: mismo desglose de escenas, con las palabras originales en su segundo. */
function guionOriginal(analisis, pais) {
    const fr = ((analisis.transcripcion || {}).frases) || [], tx = analisis.texto_pantalla || [], usado = new Set();
    const dentro = (l, a, z, u) => l.filter((f, i) => { if (u && u.has(i)) return false; const s = f.inicio == null ? 0 : f.inicio, ok = s >= a && s < z; if (ok && u) u.add(i); return ok; }).map((f) => f.texto).join(" ");
    const esc = (analisis.escenas || []).map((e, i, t) => ({ inicio: e.inicio, fin: e.fin, plano: [e.plano, e.camara].filter(Boolean).join(" · "), accion: e.accion, dialogo: dentro(fr, i ? e.inicio : 0, i + 1 < t.length ? t[i + 1].inicio : Infinity, usado), texto_pantalla: dentro(tx, e.inicio, e.fin) }));
    return cerrarConLogo(esc, pais);
}

/* ---------- configuración ---------- */
const limpia = (l, max, f) => [...new Set((Array.isArray(l) ? l : []).map(f).filter(Boolean))].slice(0, max);
const cuenta = (x) => { const t = String(x || "").trim().replace(/^https?:\/\/(www\.)?(tiktok|instagram)\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0]; return /^[\w.]{2,40}$/.test(t) ? t.toLowerCase() : ""; };
function config(c) {
    const x = Object.assign({}, INICIAL, c || {}), n = (v, a, z, d) => { const k = num(v); return k == null ? d : Math.max(a, Math.min(z, k)); };
    return {
        palabras: limpia(x.palabras, 20, (p) => texto(p, 60).toLowerCase()), hashtags: limpia(x.hashtags, 20, (h) => String(h || "").toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 60)),
        cuentas_tiktok: limpia(x.cuentas_tiktok, 20, cuenta), cuentas_instagram: limpia(x.cuentas_instagram, 20, cuenta),
        activo: x.activo === true, tope_usd: n(x.tope_usd, 0, 1000, INICIAL.tope_usd), por_dia: Math.round(n(x.por_dia, 1, 10, 5)), dias: Math.round(n(x.dias, 7, 90, 30))
    };
}
/* Enlace propio pegado al publicar → { plataforma, enlace, id } o null. */
function enlacePropio(u) {
    let l; try { l = new URL(String(u || "").trim()); } catch (e) { return null; }
    const h = l.hostname.replace(/^www\./, "").toLowerCase(); let m;
    if (l.protocol !== "https:") return null;
    if (h === "tiktok.com" && (m = /^\/@([\w.]+)\/video\/(\d{5,30})/.exec(l.pathname))) return { plataforma: "tiktok", id: "tt_" + m[2], enlace: "https://www.tiktok.com/@" + m[1] + "/video/" + m[2] };
    if ((h === "vm.tiktok.com" || h === "vt.tiktok.com") && /^\/\w{5,20}\/?$/.test(l.pathname)) return { plataforma: "tiktok", id: null, enlace: "https://" + h + l.pathname };
    if (h === "instagram.com" && (m = /^\/(?:[\w.]+\/)?(?:reels?|p)\/([\w-]{5,40})/.exec(l.pathname))) return { plataforma: "instagram", id: "ig_" + m[1], enlace: "https://www.instagram.com/reel/" + m[1] + "/" };
    return null;
}

module.exports = { DIA, INICIAL, ESTADOS, FORMATOS, PESOS, MEDIDAS, USD_CREDITO, num, texto, momento, deTikTok, deInstagram, filtrar, preseleccion, mediana, medianaCuenta, puntaje, elegir, porMedir, mejorMedida, formatos, costoIA, deVTT, transcripcion, tramos, instantes, copiado, logoDe, cerrarConLogo, guionOriginal, config, enlacePropio };

/* =====================================================================================================
   Departamentos en venta y en alquiler para Pavel Corp (dashboard/deptos.html) · servidor.
   Usa los mismos lectores, permisos (robots.txt), pausas y cortes que el buscador de S&P (inmuebles-buscador.js) y corre dentro de sus
   funciones: una vez por día por país (inmueblesDia) y cuando el panel lo pide (inmueblesOrden, tipo «buscar» con para: «deptos»).
   Los alquileres se leen enteros cada día: dicen cuánto se pagaría de alquiler. Las ventas de UbicaProp son miles: se leen por tramos.
   Guarda en inb_estado/deptos (resumen) y inb_estado/deptos_N (avisos juntos, en texto). En Bolivia, inb_bo_estado.
   ===================================================================================================== */
const D = require("./deptos-logica"), L = require("./buscador-logica");
const HORA = "05:10", PARTE = 700, TRAMO = 60, REMAX = "https://remax.bo", UBICA = "https://ubicaprop.com.py", CLASIPAR = "https://clasipar.paraguay.com";
const CLASI = { "asuncion": "asuncion-3", "lambare": "lambare-28", "fernando de la mora": "fernando-de-la-mora-23", "san lorenzo": "san-lorenzo-35", "luque": "luque-30", "mariano roque alonso": "mariano-roque-alonso-31" };
const slug = (t) => D.sinTildes(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const limpio = (o) => { Object.keys(o).forEach((k) => { if (o[k] == null || o[k] === "") delete o[k]; }); return o; };
const armar = (o, tc) => { const u = D.aUsd(o.p, o.c, tc), t = (o.t || "").slice(0, 110); return limpio(Object.assign(o, { i: L.idDe(o.l), l: L.linkLimpio(o.l), t, u: u ? Math.round(u * 100) / 100 : null, x: D.enObra(t + " " + (o.desc || "")) ? 1 : null, desc: null })); };

async function permiso(base, lec, S) { const r = await lec.leer(base + "/robots.txt"); return r.estado === 200 ? S.leerRobots(r.html) : () => r.estado === 404; }

/* ---------- RE/MAX Bolivia: se lee entero ---------- */
async function remax({ zonas, lec, tc, S }) {
    const o = { l: [], fallas: [], completos: {} }, puede = await permiso(REMAX, lec, S), s = "RE/MAX Bolivia";
    for (const [op, k] of [["alquiler", "a"], ["venta", "v"]]) {
        let entero = true;
        for (const zona of zonas) for (let pag = 1, total = 1; pag <= total && pag <= 60; pag++) {
            const u = "/search/" + op + "/departamento/" + slug(zona) + (pag > 1 ? "?page=" + pag : ""); if (!puede(u)) throw new Error("su robots.txt ahora no permite leer");
            let x; try { x = await lec.leer(REMAX + u); } catch (e) { if (e instanceof S.Bloqueo) throw Object.assign(e, { parcial: o }); o.fallas.push(s + ", " + op + " página " + pag + ": " + e.message); entero = false; if (/tope|tiempo máximo/.test(e.message)) return o; continue; }
            const p = S.datosRemax(x.html), d = p && p.listingsData; if (!d || !Array.isArray(d.data)) { o.fallas.push(s + " cambió el formato de su lista"); entero = false; break; }
            total = Number(d.last_page) || 1;
            d.data.forEach((a) => {
                const i = a.listing_information || {}, g = a.location || {}, pr = a.price || a.prices || {}, us = (a.presentation_agent || a.agent || {}).user || {}, ciudad = S.texto(g.city && g.city.name);
                if (a.status_listing_id !== 2 || a.hidden_price || !/^[a-z0-9-]+$/i.test(a.slug || "") || slug(ciudad) !== slug(zona)) return;
                const barrio = S.texto(g.zone && g.zone.name).slice(0, 60), dorm = Number(i.number_bedrooms) || null, foto = (a.default_imagen || {}).url;
                o.l.push(armar({ l: REMAX + "/propiedad/" + a.slug, o: k, d: dorm, m: Number(i.construction_area_m) || null, p: Number(pr.amount) || null, c: pr.currency_id === 2 ? "USD" : pr.currency_id === 1 ? "BOB" : null, z: zona, b: barrio, t: S.texto(a.title) || "Departamento" + (dorm ? " de " + dorm + " dorm." : "") + (barrio ? ", " + barrio : ""),
                    f: /^https:\/\/intramax\.bo\//.test(foto || "") ? foto : null, s, k: S.texto(us.name_to_show).slice(0, 60), w: String(us.phone_number || "").replace(/[^\d+]/g, "").slice(0, 16), pub: /^\d{4}-\d{2}-\d{2}/.test(a.date_of_listing || "") ? a.date_of_listing.slice(0, 10) : null }, tc));
            });
        }
        o.completos[s + k] = entero;
    }
    return o;
}

/* ---------- UbicaProp: alquileres enteros, ventas por tramos (marca = { i: zona, pag }) ---------- */
function dormUbica(html) {
    const o = {}; S_partes(html).forEach((c) => { const m = /<span>\s*(\d+)\s*dorm/i.exec(c), l = c.slice(0, c.indexOf('"')); if (m) o[UBICA + l] = Number(m[1]); else if (/<span>\s*monoamb/i.test(c)) o[UBICA + l] = 1; }); return o;
}
const S_partes = (html) => String(html).split(/<a href="(?=\/propiedad\/[^"]+" class="tarjeta")/).slice(1);
async function ubica({ zonas, lec, tc, S, marca }) {
    const o = { l: [], fallas: [], completos: {}, marca: marca || null }, puede = await permiso(UBICA, lec, S), s = "UbicaProp"; let hubo = false;
    const leer = async (u, k, zona) => {
        if (!puede(u)) throw new Error("su robots.txt ahora no permite leer");
        let x; try { x = await lec.leer(UBICA + u); } catch (e) { if (e instanceof S.Bloqueo) throw Object.assign(e, { parcial: o }); if (/tope|tiempo máximo/.test(e.message)) return "fin"; o.fallas.push(s + ", " + u + ": " + e.message); return "mal"; }
        if (x.estado !== 200) return null;
        const p = S.leerListaUbica(x.html), dm = dormUbica(x.html); if (!p.l.length && S_partes(x.html).length) { o.fallas.push(s + " cambió el formato de su lista"); return "mal"; }
        p.l.forEach((t) => { if (!t.libre || slug(t.ciudad || "") !== slug(zona)) return; hubo = true; o.l.push(armar({ l: t.link, o: k, d: dm[t.link] || D.dormDe(t.titulo), m: t.m2, p: t.precio, c: t.moneda, z: zona, b: t.barrio, t: t.titulo, f: t.foto, s }, tc)); });
        return p.mas;
    };
    let entero = true;
    for (const zona of zonas) for (let u = "/alquiler/departamentos/" + slug(zona) + "/", n = 0; u && n < 40; n++) { u = await leer(u, "a", zona); if (u === "fin" || u === "mal") { entero = false; break; } }
    o.completos[s + "a"] = entero;
    let i = (Number(marca && marca.i) || 0) % zonas.length, pag = Math.max(1, Number(marca && marca.pag) || 1);
    for (let n = 0, vueltas = 0; n < TRAMO && vueltas < zonas.length; n++) {
        const c = "venta/departamentos/" + slug(zonas[i]) + "/", mas = await leer(pag > 1 ? "/mas/" + c + pag + "/" : "/" + c, "v", zonas[i]); if (mas === "fin") break;
        if (mas && mas !== "mal" && pag < 250) pag++; else { i = (i + 1) % zonas.length; pag = 1; vueltas++; }
    }
    o.marca = { i, pag }; if (!hubo) throw Object.assign(new Error(o.fallas[0] || "no trajo ningún aviso"), { parcial: o }); return o;
}

/* ---------- Clasipar: la primera página de cada ciudad (lo más nuevo) ---------- */
async function clasipar({ zonas, lec, tc, S }) {
    const o = { l: [], fallas: [], completos: {} }, puede = await permiso(CLASIPAR, lec, S), s = "Clasipar";
    for (const zona of zonas) {
        const c = CLASI[D.sinTildes(zona)], u = "/inmuebles/departamentos/localidad:" + c; if (!c) continue; if (!puede(u)) throw new Error("su robots.txt ahora no permite leer");
        let x; try { x = await lec.leer(CLASIPAR + u); } catch (e) { if (e instanceof S.Bloqueo) throw Object.assign(e, { parcial: o }); o.fallas.push(s + " en " + zona + ": " + e.message); continue; }
        if (x.estado !== 200) continue;
        S.leerListaClasipar(x.html, "local").forEach((t) => { if (!t.operacion) return; o.l.push(armar({ l: t.link, o: t.operacion === "venta" ? "v" : "a", d: D.dormDe(t.titulo), m: L.leerM2(t.titulo, "", "local").m2, p: t.precio, c: t.moneda, z: zona, t: t.titulo, f: t.foto, s, k: t.contacto }, tc)); });
    }
    return o;
}
const FUENTES = { bo: [["RE/MAX Bolivia", remax]], py: [["UbicaProp", ubica], ["Clasipar", clasipar]] };

/* ---------- guardar y leer ---------- */
async function guardados(db) {
    const est = db.collection("inb_estado"), m = await est.doc("deptos").get(), meta = m.exists ? m.data() : {}, l = [];
    for (let i = 0; i < (meta.partes || 0); i++) { const d = await est.doc("deptos_" + i).get(); try { l.push(...JSON.parse((d.exists && d.data().t) || "[]")); } catch (e) { console.warn("deptos: parte " + i + " ilegible"); } }
    return { meta, l };
}
async function correr({ db, S, ahora, origen, fetchFn, pausa }) {
    const P = D.pais(db.pais === "bo" ? "bo" : "py"), est = db.collection("inb_estado"), hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(ahora), g = await guardados(db);
    if (g.meta.corriendo && ahora - Date.parse(g.meta.corriendo) < 15 * 60000) return null;
    await est.doc("deptos").set({ corriendo: ahora.toISOString() }, { merge: true });
    const res = { corriendo: null, fecha: ahora.toISOString(), origen, fuentes: [], fallas: [] };
    try {
        const tc = await S.tipoCambio(db, hoy), leidos = []; let completos = {}, marca = g.meta.marca || null; if (!tc) res.fallas.push("No hay tipo de cambio: los avisos en moneda local quedan sin precio en dólares");
        /* cada sitio con su propio contador: van a la vez */
        await Promise.all(FUENTES[P.id].map(async ([nombre, fn]) => {
            let o, error = null; try { o = await fn({ zonas: P.zonas, lec: S.lector(140, fetchFn, pausa), tc: tc && tc.v, S, marca }); } catch (e) { error = e.message; o = e.parcial || null; }
            if (error) res.fallas.push(nombre + ": " + error); if (o) { res.fallas.push(...o.fallas.slice(0, 5)); leidos.push(...o.l); if (!error) completos = Object.assign(completos, o.completos); if (o.marca) marca = o.marca; }
            res.fuentes.push({ nombre, ok: !error, n: o ? o.l.length : 0 });
        }));
        const antes = {}; g.l.forEach((a) => { antes[a.i] = 1; }); const todo = D.juntar(g.l, leidos, hoy, completos);
        Object.assign(res, { nuevos: todo.filter((a) => a.o === "v" && !antes[a.i]).length, ventas: todo.filter((a) => a.o === "v").length, alquileres: todo.filter((a) => a.o === "a").length, marca, partes: Math.ceil(todo.length / PARTE), tc: tc || null, ok: res.fuentes.some((f) => f.ok), dia: hoy });
        for (let i = 0; i < res.partes; i++) await est.doc("deptos_" + i).set({ t: JSON.stringify(todo.slice(i * PARTE, (i + 1) * PARTE)), f: hoy });
    } catch (e) { console.error("deptos", e); res.fallas.push(String(e.message || e).slice(0, 200)); res.ok = false; }
    await est.doc("deptos").set(res, { merge: true });
    console.log("deptos " + P.id + " " + origen + ": " + (res.ventas || 0) + " en venta, " + (res.alquileres || 0) + " en alquiler, " + (res.nuevos || 0) + " nuevos" + (res.fallas.length ? " · " + res.fallas.join(" · ") : "")); return res;
}
/* Una vez por día por país; si falló, hasta 3 intentos. */
async function vuelta({ db, S, ahora }) {
    const hora = new Intl.DateTimeFormat("en-GB", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit", hour12: false }).format(ahora), hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(ahora); if (hora < HORA) return false;
    const ref = db.collection("inb_estado").doc("deptos"), d = await ref.get(), m = d.exists ? d.data() : {}, n = m.diaProg === hoy ? m.intentos || 0 : 0; if ((m.ok && m.dia === hoy) || n >= 3) return false;
    await ref.set({ diaProg: hoy, intentos: n + 1 }, { merge: true }); await correr({ db, S, ahora, origen: "programada" }); return true;
}
module.exports = { correr, vuelta, guardados, _internos: { remax, ubica, clasipar, dormUbica } };

/* =====================================================================================================
   Estudio de mercado interno · quién nos compra, mes a mes: sucursal, género, edad, plan y si es nuevo.
   Sale de las ventas de membresías (Bolivia: MCP de Calistenia; Paraguay: py_ventas) y de la ficha del ERP
   (sexo y fecha de nacimiento). Guarda, con el prefijo del país:
     · crm_mercado_base/AAAA-MM → las ventas del mes sin nombres (solo la lee el servidor)
     · crm_mercado/AAAA-MM y crm_mercado/actual → solo cantidades, sin ningún dato de una persona
   Los meses cerrados se bajan una sola vez; el actual y el anterior, en cada vuelta. Si falta historia, sigue
   donde quedó. Nunca se adivina el sexo ni la edad: lo que falta en la ficha es «sin dato».
   ===================================================================================================== */
const EDADES = ["menos18", "18a24", "25a34", "35a44", "45a54", "55mas", "sd"];
const INICIO = { bolivia: "2021-08" };
const REPITE = 100, VUELVE = 120;   // días
const DIA = 86400000;
const num = (f) => Date.parse(f + "T00:00:00Z") / DIA;
const mover = (m, n) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
const finMes = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const limpio = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);

function sexo(s) { const t = String(s || "").trim().toLowerCase(); return /^(f|muj)/.test(t) ? "F" : /^(m|h|var)/.test(t) ? "M" : "?"; }
function banda(nac, mes) {
    if (!nac) return "sd";
    let e = +mes.slice(0, 4) - +nac.slice(0, 4); if (mes.slice(5, 7) < nac.slice(5, 7)) e--;
    return e < 5 || e > 90 ? "sd" : e < 18 ? "menos18" : e < 25 ? "18a24" : e < 35 ? "25a34" : e < 45 ? "35a44" : e < 55 ? "45a54" : "55mas";
}
/* Ficha del ERP → Map(id → [sexo, nacimiento]). Un dato de relleno no se cuenta: si TODAS las fichas dicen el mismo sexo,
   o si una misma fecha de nacimiento se repite en más del 2 % de las fichas (y en 30 o más), vale como sin dato. */
function personas(filas) {
    const M = new Map(), nac = {}, sx = { F: 0, M: 0 }; let con = 0;
    (filas || []).forEach((x) => {
        if (!x || !x.key) return;
        const s = sexo(x.sexo), f = /^\d{4}-\d{2}-\d{2}/.test(String(x.fecha_nacimiento || "")) ? String(x.fecha_nacimiento).slice(0, 10) : "";
        if (s !== "?") sx[s]++; if (f) { nac[f] = (nac[f] || 0) + 1; con++; }
        M.set(x.key_calistenia || x.key, [s, f]);
    });
    const dudoso = sx.F + sx.M >= 30 && (!sx.F || !sx.M), malas = new Set(Object.keys(nac).filter((f) => nac[f] >= 30 && nac[f] > con * 0.02));
    if (dudoso || malas.size) M.forEach((v) => { if (dudoso) v[0] = "?"; if (malas.has(v[1])) v[1] = ""; });
    return { M, dudoso, nacimiento: con > 0 };
}
/* Venta de Bolivia → filas [cliente, sucursal, plan, monto, fecha, cuenta]. Un plan de dos personas reparte el monto y cuenta como una venta. */
function deBolivia(v) {
    const f = String(v.fecha || "").slice(0, 10), m = Number(v.precio) || 0, c = (v.clientes || []).map((x) => x && x.key_usuario).filter(Boolean);
    if (v.anulada || !f || m <= 0) return [];
    return (c.length ? c : [""]).map((k, i, l) => [k, limpio(v.sucursal, 60) || "Sin sucursal", limpio(v.paquete, 90) || "Sin nombre", Math.round(m / l.length * 100) / 100, f, i ? 0 : 1]);
}
function deParaguay(v) {
    const m = Number(v && v.membresias) || 0; if (!v || v.anul || !v.f || m <= 0) return [];
    const p = Object.keys(v.p || {}).sort((a, b) => v.p[b] - v.p[a])[0];
    return [[v.cl || "", "Multiplaza", limpio(p, 90) || "Sin nombre", m, String(v.f).slice(0, 10), 1]];
}

/* base: { "AAAA-MM": filas }. Devuelve { mes: { c: [[suc,sexo,edad,tipo,clientes,ventas,monto,volvieron]], p: [[suc,plan,sexo,edad,ventas,monto]], rep } }.
   Cada cliente cuenta UNA vez por mes, en la sucursal de su última compra; la plata queda en la sucursal que vendió.
   Tipo: N primera compra · R compró en los últimos 120 días · V volvió después de más tiempo · ? falta historia. */
function contar(base, P, hoy, completo) {
    const meses = Object.keys(base).sort(), dias = new Map(), out = {};
    meses.forEach((m) => base[m].forEach((r) => { if (!r[0]) return; const l = dias.get(r[0]); if (l) l.push(num(r[4])); else dias.set(r[0], [num(r[4])]); }));
    dias.forEach((l) => l.sort((a, b) => a - b));
    meses.forEach((m) => {
        const C = {}, Q = {}, cli = new Map(), rep = num(finMes(m)) + REPITE <= num(hoy);
        const celda = (s, g, e, t) => { const k = [s, g, e, t].join("|"); return C[k] || (C[k] = [s, g, e, t, 0, 0, 0, 0]); };
        const quien = (id) => { const x = P.M.get(id); return x ? [x[0], banda(x[1], m)] : ["?", "sd"]; };
        base[m].forEach((r) => { if (!r[0]) return; const c = cli.get(r[0]), d = num(r[4]); if (!c) cli.set(r[0], { a: d, z: d, s: r[1] }); else { if (d < c.a) c.a = d; if (d >= c.z) { c.z = d; c.s = r[1]; } } });
        cli.forEach((c, id) => {
            const l = dias.get(id); let ant = null, sig = false;
            for (const d of l) { if (d < c.a) ant = d; if (d > c.z && d <= c.z + REPITE) sig = true; }
            c.t = ant != null ? (c.a - ant <= VUELVE ? "R" : completo ? "V" : "?") : completo ? "N" : "?";
            c.q = quien(id); const x = celda(c.s, c.q[0], c.q[1], c.t); x[4]++; if (sig && rep) x[7]++;
        });
        base[m].forEach((r) => {
            const c = cli.get(r[0]), q = c ? c.q : ["?", "sd"], x = celda(r[1], q[0], q[1], c ? c.t : "?"); x[5] += r[5]; x[6] += r[3];
            const k = [r[1], r[2], q[0], q[1]].join("|"), p = Q[k] || (Q[k] = [r[1], r[2], q[0], q[1], 0, 0]); p[4] += r[5]; p[5] += r[3];
        });
        const red = (l, i) => l.map((x) => { x[i] = Math.round(x[i]); return x; });
        out[m] = { c: red(Object.values(C), 6), p: red(Object.values(Q), 5), rep };
    });
    return out;
}

/* deps: { db, clientes(pais), calistenia(nombre, args), ahora(), hoy(pais), col(pais, n) } */
function crear(deps) {
    const { col, hoy, ahora } = deps, fichas = {};
    const docs = async (q) => (await q.get()).docs.map((d) => Object.assign({ _id: d.id }, d.data()));
    async function ventasMes(m, h) {
        const filas = []; let off = 0, van = 0;
        while (off != null) {
            const fin = finMes(m), r = await deps.calistenia("listar_ventas", { desde: m + "-01", hasta: fin > h ? h : fin, limite: 200, offset: off }), l = (r && r.filas) || null;
            if (!l) throw new Error("Calistenia no devolvió las ventas de " + m + ".");
            l.forEach((v) => filas.push(...deBolivia(v))); van += l.length; off = l.length && r.siguiente_offset != null ? r.siguiente_offset : null;
            if (off == null && van < Number(r.total)) throw new Error("Las ventas de " + m + " llegaron cortadas.");
        }
        return filas;
    }
    /* Baja lo que falta hasta `limite` (hora en ms) y rehace las cantidades. El mes más nuevo primero. */
    async function vuelta(pais, limite) {
        const h = hoy(pais), mes = h.slice(0, 7), B = col(pais, "crm_mercado_base"), base = {}, iso = new Date(ahora()).toISOString(); let faltan = 0, error = null;
        if (pais === "paraguay") (await docs(col(pais, "ventas"))).forEach((d) => { if (/^\d{4}-\d{2}$/.test(d._id) && d._id <= mes) base[d._id] = [].concat(...Object.values(d.ventas || {}).map(deParaguay)); });
        else {
            const ya = {}; (await docs(B)).forEach((d) => { ya[d._id] = d; });
            const lista = []; for (let m = mes; m >= INICIO.bolivia; m = mover(m, -1)) lista.push(m);
            for (const m of lista) {
                const g = ya[m], listo = g && g.cerrado;
                if (!listo && !error && ahora() < limite) {
                    try {
                        const f = await ventasMes(m, h); base[m] = f;
                        await B.doc(m).set({ filas: JSON.stringify(f), cerrado: m < mover(mes, -1), fecha: iso }); continue;
                    } catch (e) { error = e; }
                }
                if (g) base[m] = JSON.parse(g.filas); else faltan++;
            }
            if (error && !Object.keys(base).length) throw error;
        }
        const meses = Object.keys(base).filter((m) => base[m].length).sort(); if (!meses.length) return { meses: 0, faltan };
        if (!fichas[pais] || ahora() - fichas[pais].a > 3600000) fichas[pais] = { a: ahora(), P: personas(await deps.clientes(pais)) };
        const P = fichas[pais].P, R = contar(base, P, h, !faltan), C = col(pais, "crm_mercado");
        for (const m of Object.keys(R)) await C.doc(m).set({ c: JSON.stringify(R[m].c), p: JSON.stringify(R[m].p), rep: R[m].rep });
        await C.doc("actual").set({ fecha: iso, hoy: h, faltan, dudoso: P.dudoso, nacimiento: P.nacimiento, meses: meses.length, error: error ? limpio(error.message, 200) : null });
        return { meses: meses.length, faltan, error: error ? error.message : null };
    }
    async function leer(pais) {
        const l = await docs(col(pais, "crm_mercado")), a = l.find((d) => d._id === "actual"); if (!a) return { vacio: true };
        const meses = {}; l.forEach((d) => { if (d._id !== "actual") meses[d._id] = { c: JSON.parse(d.c), rep: !!d.rep }; });
        return { al: a.fecha, hoy: a.hoy, faltan: a.faltan, dudoso: !!a.dudoso, nacimiento: !!a.nacimiento, error: a.error || null, meses };
    }
    async function planes(pais, mes) { const d = await col(pais, "crm_mercado").doc(mes).get(); return { mes, p: d.exists ? JSON.parse(d.data().p) : [] }; }
    return { vuelta, leer, planes };
}
module.exports = { crear, contar, personas, deBolivia, deParaguay, banda, sexo, mover, EDADES };

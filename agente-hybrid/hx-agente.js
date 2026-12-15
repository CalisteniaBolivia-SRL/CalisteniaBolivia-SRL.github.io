/* Agente de la computadora de Hybrid: cada tanto lee los CSV que exporta Xperto (solo lectura) y empuja al centro de
   mando los totales y (desde la v2) el detalle completo de ventas y movimientos. No toca Xperto.
   Uso: node hx-agente.js   (o  node hx-agente.js --una-vez ). Config en hx-config.json. */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), https = require("https"), crypto = require("crypto");
const L = require("./hx-agente-logica.js");
const VERSION = "2";
const cfgPath = path.join(__dirname, "hx-config.json");
let cfg; try { cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch (e) { console.error("Falta hx-config.json (copiá hx-config.ejemplo.json y completalo)."); process.exit(1); }
const DIR = cfg.carpeta || path.join(os.homedir(), "Documents"), CADA = Math.max(1, Number(cfg.cada_minutos) || 10) * 60000;
const PARTE = 1000;                          // filas por envío (un documento por parte en el servidor)
let ultimaFirma = "";
const enviados = new Map();                  // grupo → huella de lo último que se mandó (se manda solo lo que cambió)

function firma() { try { return fs.readdirSync(DIR).filter((n) => /^xperto.*\.csv$/i.test(n)).map((n) => n + ":" + fs.statSync(path.join(DIR, n)).mtimeMs).join("|"); } catch (e) { return ""; } }
function enviar(cuerpo) {
    return new Promise((ok, mal) => {
        const u = new URL(cfg.url), data = JSON.stringify(cuerpo);
        const r = https.request({ hostname: u.hostname, path: u.pathname, method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data), "x-hx-token": cfg.token, "x-hx-version": VERSION } }, (res) => {
            let t = ""; res.on("data", (c) => (t += c)); res.on("end", () => (res.statusCode === 200 ? ok(t) : mal(new Error(res.statusCode + " " + t))));
        });
        r.setTimeout(120000, () => r.destroy(new Error("tiempo agotado")));
        r.on("error", mal); r.end(data);
    });
}
async function enviarDetalle() {
    let n = 0;
    for (const g of L.detalle(DIR)) {
        const partes = Math.max(1, Math.ceil(g.filas.length / PARTE));
        for (let p = 0; p < partes; p++) {
            const cuerpo = { detalle: { tipo: g.tipo, sucursal: g.sucursal, mes: g.mes, parte: p, partes, cabecera: g.cabecera, filas: g.filas.slice(p * PARTE, (p + 1) * PARTE) } };
            const clave = g.tipo + "|" + g.sucursal + "|" + g.mes + "|" + p, h = crypto.createHash("sha1").update(JSON.stringify(cuerpo)).digest("hex");
            if (enviados.get(clave) === h) continue;
            try { await enviar(cuerpo); enviados.set(clave, h); n++; }
            catch (e) { console.error(new Date().toISOString(), "Detalle", clave, "no se pudo enviar:", e.message); }
        }
    }
    if (n) console.log(new Date().toISOString(), "Detalle enviado:", n, "partes");
}
async function ciclo(forzar) {
    const f = firma();
    if (!forzar && f && f === ultimaFirma) return;      // no cambió ningún archivo
    const hoy = new Date().toISOString().slice(0, 10);
    const res = L.resumir(L.cargar(DIR), hoy, 62);
    if (!res.meses.length) { console.log(new Date().toISOString(), "No hay ventas en", DIR); return; }
    try { const r = await enviar(res); ultimaFirma = f; console.log(new Date().toISOString(), "Enviado:", r); }
    catch (e) { console.error(new Date().toISOString(), "No se pudo enviar:", e.message); return; }
    if (cfg.detalle !== false) await enviarDetalle();
}
const una = process.argv.includes("--una-vez");
console.log(new Date().toISOString(), "Agente de Hybrid v" + VERSION, "· carpeta", DIR);
ciclo(true).then(() => { if (!una) setInterval(() => ciclo(false), CADA); });

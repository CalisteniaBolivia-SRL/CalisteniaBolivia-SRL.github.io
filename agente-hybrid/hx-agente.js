/* Agente de la computadora de Hybrid: cada tanto lee los CSV que exporta Xperto (solo lectura) y empuja los totales al
   centro de mando. No toca Xperto. Uso: node hx-agente.js   (o  node hx-agente.js --una-vez ). Config en hx-config.json. */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), https = require("https");
const L = require("./hx-agente-logica.js");
const cfgPath = path.join(__dirname, "hx-config.json");
let cfg; try { cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch (e) { console.error("Falta hx-config.json (copiá hx-config.ejemplo.json y completalo)."); process.exit(1); }
const DIR = cfg.carpeta || path.join(os.homedir(), "Documents"), CADA = Math.max(1, Number(cfg.cada_minutos) || 10) * 60000;
let ultimaFirma = "";

function firma() { try { return fs.readdirSync(DIR).filter((n) => /^xperto.*\.csv$/i.test(n)).map((n) => n + ":" + fs.statSync(path.join(DIR, n)).mtimeMs).join("|"); } catch (e) { return ""; } }
function enviar(cuerpo) {
    return new Promise((ok, mal) => {
        const u = new URL(cfg.url), data = JSON.stringify(cuerpo);
        const r = https.request({ hostname: u.hostname, path: u.pathname, method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data), "x-hx-token": cfg.token } }, (res) => {
            let t = ""; res.on("data", (c) => (t += c)); res.on("end", () => (res.statusCode === 200 ? ok(t) : mal(new Error(res.statusCode + " " + t))));
        });
        r.on("error", mal); r.end(data);
    });
}
async function ciclo(forzar) {
    const f = firma();
    if (!forzar && f && f === ultimaFirma) return;      // no cambió ningún archivo
    const hoy = new Date().toISOString().slice(0, 10);
    const res = L.resumir(L.cargar(DIR), hoy, 62);
    if (!res.meses.length) { console.log(new Date().toISOString(), "No hay ventas en", DIR); return; }
    try { const r = await enviar(res); ultimaFirma = f; console.log(new Date().toISOString(), "Enviado:", r); }
    catch (e) { console.error(new Date().toISOString(), "No se pudo enviar:", e.message); }
}
const una = process.argv.includes("--una-vez");
ciclo(true).then(() => { if (!una) setInterval(() => ciclo(false), CADA); });

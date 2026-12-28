// Publica las funciones de Firebase en lotes chicos (lo usa .github/workflows/desplegar-funciones.yml).
// Google limita la CPU total por región. Cada función publicada arranca una instancia nueva, que sigue contando varios
// minutos aunque esté quieta: después de unas 18 funciones seguidas se llega al límite («Quota exceeded for total
// allowable CPU»). Por eso, cuando aparece ese error:
//  - se reintentan SOLO las funciones que fallaron (volver a publicar las que salieron bien gasta más CPU y otra compilación);
//  - se espera 5 minutos, para que Google libere las instancias quietas, antes de seguir con el resto.
// Mientras tanto cada función sigue atendiendo con su versión anterior.
const { spawn } = require("child_process");

const LOTE = 6;
const ESPERA_CUPO = 5 * 60e3;
const ESPERA_OTRO = 90e3;
const MAX_CUPO = 8;                // intentos por función si lo que falta es cupo
const MAX_OTRO = 3;                // intentos por función si el error es otro
const TIEMPO_MAX = 75 * 60e3;      // no empieza lotes nuevos después de esto (el trabajo entero tiene 90 minutos)

// Mira la salida de «firebase deploy» y separa, de las funciones del lote, las publicadas, las que fallaron por cupo y el resto.
function leerSalida(lote, codigo, salida) {
  if (codigo === 0) return { bien: [...lote], cupo: [], otro: [] };
  const texto = salida.replace(/\x1b\[[0-9;]*m/g, "");
  const publicadas = new Set([...texto.matchAll(/functions\[(?:[\w-]+:)?([\w-]+)\([\w-]+\)\] Successful \w+ operation/g)].map((m) => m[1]));
  // El error de cupo nombra el servicio de Cloud Run: el nombre de la función en minúsculas y con guiones.
  const sinCupo = new Set([...texto.matchAll(/Cloud Run service ([\w-]+),[^\n]*Quota exceeded/g)].map((m) => m[1]));
  const r = { bien: [], cupo: [], otro: [] };
  for (const f of lote) {
    if (publicadas.has(f)) r.bien.push(f);
    else if (sinCupo.has(f.toLowerCase().replace(/_/g, "-"))) r.cupo.push(f);
    else r.otro.push(f);
  }
  return r;
}

// desplegar(lote) devuelve { codigo, salida }. Devuelve las publicadas y las que no se pudieron.
async function publicar(funciones, { desplegar, esperar, ahora = Date.now, log = console.log }) {
  const inicio = ahora();
  const publicadas = [], fallidas = [], intentos = new Map();
  let cola = [...funciones], n = 0;
  while (cola.length) {
    if (ahora() - inicio > TIEMPO_MAX) { log("Se terminó el tiempo: no se empiezan más lotes."); break; }
    const lote = cola.slice(0, LOTE);
    cola = cola.slice(LOTE);
    log(`::group::Lote ${++n}: ${lote.join(", ")}`);
    const { codigo, salida } = await desplegar(lote);
    log("::endgroup::");
    const r = leerSalida(lote, codigo, salida);
    publicadas.push(...r.bien);
    const deNuevo = (lista, max) => lista.filter((f) => {
      intentos.set(f, (intentos.get(f) || 0) + 1);
      if (intentos.get(f) < max) return true;
      fallidas.push(f);
      return false;
    });
    const cupo = deNuevo(r.cupo, MAX_CUPO), otro = deNuevo(r.otro, MAX_OTRO);
    cola = [...cupo, ...cola, ...otro];
    log(`Publicadas ${publicadas.length} de ${funciones.length}.` + (r.cupo.length ? ` Sin cupo de CPU: ${r.cupo.join(", ")}.` : "") + (r.otro.length ? ` Con otro error: ${r.otro.join(", ")}.` : ""));
    if (!cola.length) break;
    if (r.cupo.length) { log("Se esperan 5 minutos a que Google libere CPU."); await esperar(ESPERA_CUPO); }
    else if (cola.every((f) => intentos.has(f))) { log("Se reintenta en 90 segundos."); await esperar(ESPERA_OTRO); }
  }
  return { publicadas, fallidas: [...fallidas, ...cola] };
}

function firebase(proyecto) {
  return (lote) => new Promise((listo) => {
    let salida = "";
    const p = spawn("firebase", ["deploy", "--only", lote.map((f) => "functions:" + f).join(","), "--project", proyecto, "--non-interactive"], { stdio: ["ignore", "pipe", "pipe"] });
    p.stdout.on("data", (d) => { salida += d; process.stdout.write(d); });
    p.stderr.on("data", (d) => { salida += d; process.stderr.write(d); });
    p.on("error", (e) => { console.error(e.message); listo({ codigo: 1, salida }); });
    p.on("close", (codigo) => listo({ codigo, salida }));
  });
}

module.exports = { leerSalida, publicar };

if (require.main === module) (async () => {
  const funciones = (process.env.ONLY || "").split(",").map((f) => f.replace(/^functions:/, "")).filter(Boolean);
  if (!funciones.length) throw new Error("No hay funciones para publicar.");
  const r = await publicar(funciones, { desplegar: firebase(process.env.PROYECTO), esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)) });
  if (r.fallidas.length) {
    console.log(`::error::No se pudieron publicar ${r.fallidas.length} de ${funciones.length}: ${r.fallidas.join(", ")} (siguen con su versión anterior; el resto quedó publicado)`);
    process.exit(1);
  }
  console.log(`Publicadas las ${funciones.length} funciones.`);
})().catch((e) => { console.error(e.message); process.exit(1); });

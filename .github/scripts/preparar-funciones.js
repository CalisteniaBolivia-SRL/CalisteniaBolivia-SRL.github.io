// Prepara la publicación automática de las funciones (lo usa .github/workflows/desplegar-funciones.yml).
// 1) Qué publicar: solo las funciones que YA están publicadas en Google y siguen en el código. Una función nueva
//    se publica la primera vez a mano (a propósito), así nada se pone en marcha sin que alguien lo decida.
// 2) Parámetros (defineString): la CLI los exige aunque tengan valor por defecto. Se toman los valores que tienen
//    hoy las funciones publicadas (así no se pisan) y, si no hay, el valor por defecto del código. Van a un .env
//    que solo existe en la máquina de GitHub durante la publicación; los valores se ocultan del registro.
const fs = require("fs");
const path = require("path");

const P = process.env.PROYECTO;
const T = process.env.TOKEN;
const PRUEBA = !!process.env.PRUEBA;   // prueba local: no escribe el .env ni muestra valores
const DIR = path.join(process.cwd(), "functions");

async function listarPublicadas() {
  const todas = [];
  let pag = "";
  do {
    const r = await fetch(`https://cloudfunctions.googleapis.com/v2/projects/${P}/locations/-/functions?pageSize=200${pag ? "&pageToken=" + pag : ""}`, { headers: { Authorization: "Bearer " + T } });
    if (!r.ok) throw new Error("No se pudo listar las funciones publicadas: " + r.status + " " + (await r.text()));
    const j = await r.json();
    todas.push(...(j.functions || []));
    pag = j.nextPageToken || "";
  } while (pag);
  return todas;
}

function parametrosDelCodigo() {
  const params = {};
  for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(DIR, f), "utf8");
    const re = /defineString\(\s*["']([A-Z0-9_]+)["']\s*(?:,\s*\{[^}]*?default:\s*["']([^"']*)["'])?/g;
    let m;
    while ((m = re.exec(src))) if (!(m[1] in params)) params[m[1]] = m[2] ?? "";
  }
  return params;
}

// 3) Las funciones nunca publicadas se sacan del index.js de la máquina de GitHub (no del repositorio): si no, la CLI exige
//    los secretos de sus archivos aunque no se publiquen y falla para todas.
const sinNuevas = (src, nuevas) => nuevas.reduce((t, n) => t.replace(new RegExp("^exports\\." + n + " = require\\([^\\n]*\\)\\." + n + ";[^\\n]*\\n", "m"), ""), src);
module.exports = { sinNuevas };

const dotenv = (v) => '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n") + '"';

if (require.main === module) (async () => {
  const publicadas = await listarPublicadas();
  // firebase-admin 12 no entiende el archivo de credenciales de la identificación sin claves y falla al cargar el código.
  // Para leer qué funciones exporta no hace falta: se carga sin esa variable (igual que hace firebase-tools al publicar).
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  delete process.env.GOOGLE_GHA_CREDS_PATH;
  const enCodigo = Object.entries(require(path.join(DIR, "index.js")))
    .filter(([, v]) => typeof v === "function" || (v && typeof v === "object" && v.__endpoint))
    .map(([k]) => k);
  const ids = [...new Set(publicadas.map((f) => f.name.split("/").pop()))];
  const publicar = ids.filter((id) => enCodigo.includes(id)).sort();
  const nuevas = enCodigo.filter((id) => !ids.includes(id)).sort();
  const sinCodigo = ids.filter((id) => !enCodigo.includes(id)).sort();
  if (!publicar.length) throw new Error("No hay funciones publicadas que coincidan con el código: no se publica nada.");

  const params = parametrosDelCodigo();
  const lineas = [];
  for (const [nombre, porDefecto] of Object.entries(params)) {
    // El valor no vacío que más funciones tienen hoy (una función publicada a mano con valores por defecto no pisa al resto).
    const cuenta = new Map();
    for (const f of publicadas) {
      const v = f.serviceConfig?.environmentVariables?.[nombre];
      if (v) cuenta.set(v, (cuenta.get(v) || 0) + 1);
    }
    const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
    const valor = orden.length ? orden[0][0] : porDefecto;
    if (valor && !PRUEBA) console.log("::add-mask::" + valor);
    lineas.push(`${nombre}=${dotenv(valor)}`);
    console.log(`parámetro ${nombre}: ${orden.length ? `valor publicado (lo tienen ${orden[0][1]} funciones)` : "valor por defecto del código (ninguna función lo tiene cargado)"}`);
    if (orden.length > 1) console.log(`::warning::El parámetro ${nombre} tiene ${orden.length} valores distintos en las funciones publicadas; se usa el más repetido.`);
  }
  if (!PRUEBA) fs.writeFileSync(path.join(DIR, `.env.${P}`), lineas.join("\n") + "\n");

  const indice = path.join(DIR, "index.js");
  if (!PRUEBA && nuevas.length) fs.writeFileSync(indice, sinNuevas(fs.readFileSync(indice, "utf8"), nuevas));

  console.log(`Se publican ${publicar.length}: ${publicar.join(", ")}`);
  if (nuevas.length) console.log(`::notice::Funciones en el código que nunca se publicaron (no se tocan; la primera vez es a mano): ${nuevas.join(", ")}`);
  if (sinCodigo.length) console.log(`::warning::Funciones publicadas que ya no están en el código (no se borran): ${sinCodigo.join(", ")}`);
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `only=${publicar.map((id) => "functions:" + id).join(",")}\n`);
})().catch((e) => { console.error(e.message); process.exit(1); });

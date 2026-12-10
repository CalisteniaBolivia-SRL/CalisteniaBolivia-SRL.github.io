/* Muro de récords · lógica compartida (sin datos): ejercicios, formato de la marca y ranking por sucursal.
   Marcas: (py_)rec_marca → { uid, por, alumno, sexo: "H"|"M", ejercicio, marca, sucursal, fecha, ts, key? } */
(function (raiz) {
    "use strict";
    /* u: "rep" repeticiones · "seg" segundos sostenidos. En todos, más es mejor. */
    var EJERCICIOS = [
        { id: "dominadas", nombre: "Dominadas", u: "rep" },
        { id: "fondos", nombre: "Fondos en paralelas", u: "rep" },
        { id: "flexiones", nombre: "Flexiones", u: "rep" },
        { id: "muscle_ups", nombre: "Muscle ups", u: "rep" },
        { id: "plancha", nombre: "Plancha", u: "seg" },
        { id: "parada_manos", nombre: "Parada de manos", u: "seg" },
        { id: "l_sit", nombre: "L-sit", u: "seg" }
    ];
    var SEDES = { bolivia: ["Cristo", "Sur", "Equipetrol", "Pirai", "Cusis", "Busch", "Mutualista", "Chonta", "Berea", "Santos Dumont", "Guaracachi"], paraguay: [] };
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
    /* «Calistenia Cristo» y «Cristo» son la misma sucursal: alcanza con que un nombre contenga al otro. */
    function mismaSede(a, b) { a = norm(a); b = norm(b); if (!a || !b) return false; return a === b || (" " + a + " ").indexOf(" " + b + " ") >= 0 || (" " + b + " ").indexOf(" " + a + " ") >= 0; }
    function ejercicio(id) { for (var i = 0; i < EJERCICIOS.length; i++) if (EJERCICIOS[i].id === id) return EJERCICIOS[i]; return null; }
    function formato(marca, ej) {
        var n = Number(marca) || 0, e = typeof ej === "string" ? ejercicio(ej) : ej;
        if (e && e.u === "seg") { var m = Math.floor(n / 60), s = Math.round(n % 60); return m ? m + ":" + String(s).padStart(2, "0") + " min" : s + " seg"; }
        return n + (n === 1 ? " rep" : " reps");
    }
    /* Marca válida para guardar: devuelve el texto del problema o null. */
    function revisar(d) {
        var e = ejercicio(d.ejercicio), n = Number(d.marca);
        if (!e) return "Elegí el ejercicio.";
        if (String(d.alumno || "").trim().length < 3) return "Escribí el nombre y apellido del alumno.";
        if (d.sexo !== "H" && d.sexo !== "M") return "Elegí la categoría (hombres o mujeres).";
        if (String(d.sucursal || "").trim().length < 2) return "Elegí la sucursal.";
        if (!(n > 0) || n !== Math.floor(n)) return "La marca tiene que ser un número entero mayor que cero.";
        if (n > (e.u === "seg" ? 3600 : 500)) return "Esa marca es demasiado alta: revisala.";
        return null;
    }
    /* Tableros de una sucursal: por ejercicio, los mejores de cada categoría (la mejor marca de cada alumno). */
    function tableros(marcas, sucursal, top) {
        top = top || 5;
        return EJERCICIOS.map(function (e) {
            var cat = { H: {}, M: {} };
            (marcas || []).forEach(function (m) {
                if (m.ejercicio !== e.id || !cat[m.sexo] || !mismaSede(m.sucursal, sucursal)) return;
                var k = m.key || norm(m.alumno), n = Number(m.marca) || 0, a = cat[m.sexo][k];
                if (!(n > 0)) return;
                if (!a || n > a.marca || (n === a.marca && String(m.fecha) < String(a.fecha))) cat[m.sexo][k] = { alumno: m.alumno, key: m.key || null, marca: n, fecha: m.fecha || "", por: m.por || "" };
            });
            var lista = function (o) { return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return b.marca - a.marca || String(a.fecha).localeCompare(String(b.fecha)); }).slice(0, top); };
            return { ejercicio: e, H: lista(cat.H), M: lista(cat.M) };
        }).filter(function (t) { return t.H.length || t.M.length; });
    }
    /* Foto del alumno: el entrenador escribe el nombre; acá se busca su key entre los clientes de la sucursal
       ([{ key, nombre }]). Vale si el nombre es igual, o si todas las palabras escritas están en el nombre de UN solo
       cliente (dos o más palabras). Si hay duda, sin foto: nunca la foto de otra persona. */
    function indiceClientes(clientes) {
        var ex = {}, l = [];
        (clientes || []).forEach(function (c) { var n = norm(c.nombre); if (!n || !c.key) return; if (ex[n] && ex[n] !== c.key) ex[n] = "?"; else ex[n] = c.key; l.push({ key: c.key, w: n.split(" ") }); });
        return { ex: ex, l: l };
    }
    function buscarKey(alumno, idx) {
        var n = norm(alumno); if (!n || !idx) return null;
        if (idx.ex[n]) return idx.ex[n] === "?" ? null : idx.ex[n];
        var w = n.split(" "); if (w.length < 2) return null;
        var hallados = {}, cant = 0;
        idx.l.forEach(function (c) { if (w.every(function (x) { return c.w.indexOf(x) >= 0; }) && !hallados[c.key]) { hallados[c.key] = 1; cant++; } });
        return cant === 1 ? Object.keys(hallados)[0] : null;
    }
    /* Cumpleañeros: «Bar Brother» / «Bar Sister» según el nombre de pila. El ERP no guarda el sexo, así que se deduce del nombre
       (termina en «a» = mujer, salvo excepciones; unos pocos nombres de mujer no terminan en «a»). Si alguno sale mal, avisar y se agrega a las listas. */
    var HOMBRES_A = ["joshua", "josua", "luca", "borja", "mustafa", "jha", "bautista", "nikita", "elia", "sasha", "ezra"];
    var MUJERES_X = ["ruth", "raquel", "carmen", "beatriz", "mercedes", "lourdes", "milagros", "pilar", "esther", "miriam", "noemi", "abigail", "yaneth", "janeth", "janet", "elizabeth", "jennifer", "nicole", "michelle", "allison", "alison", "ashley", "kimberly", "lizeth", "lisbeth", "maribel", "isabel", "soledad", "dolores", "concepcion", "consuelo", "ines", "luz", "flor", "karen", "sharon", "stephanie", "estefani", "stefany", "mabel", "belen", "rocio", "yazmin", "jazmin", "ivonne", "yvonne", "liz", "lilian", "marisol", "rosario", "araceli", "thais", "emily", "emilie", "brenda", "meliza", "melisa", "shirley", "britany", "brittany", "kassandra", "cassandra", "dayana", "abril", "amparo", "mirian", "sofi", "naomi", "judith", "edith", "alejandra", "marian", "marlen", "marleny", "yoselin", "joselin", "jocelyn", "yuli", "mery", "mary", "kathy", "kathia", "katherine", "kathleen", "catherine"];
    function generoDe(nombre) {
        var p = norm(nombre).split(" ")[0] || "";
        if (!p) return "H";
        if (MUJERES_X.indexOf(p) >= 0) return "M";
        if (/a$/.test(p) && HOMBRES_A.indexOf(p) < 0) return "M";
        return "H";
    }
    /* «¡Felicidades Bar Brother!» / «Bar Sister» / «Bar Brothers y Bar Sisters», según quiénes cumplen hoy. */
    function felicidades(lista) {
        var h = 0, m = 0; (lista || []).forEach(function (a) { if (generoDe(a.nombre) === "M") m++; else h++; });
        var t = [];
        var ambos = h && m;   // si hay de los dos, siempre en plural
        if (h) t.push(h === 1 && !ambos ? "Bar Brother" : "Bar Brothers");
        if (m) t.push(m === 1 && !ambos ? "Bar Sister" : "Bar Sisters");
        return "¡Felicidades " + (t.join(" y ") || "Bar Brothers y Bar Sisters") + "!";
    }
    var API = { generoDe: generoDe, felicidades: felicidades, indiceClientes: indiceClientes, buscarKey: buscarKey, EJERCICIOS: EJERCICIOS, SEDES: SEDES, norm: norm, mismaSede: mismaSede, ejercicio: ejercicio, formato: formato, revisar: revisar, tableros: tableros };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.RECORDS = API;
})(typeof window !== "undefined" ? window : globalThis);

/* GPS de zonas · locales anotados en la calle. Se guardan primero en el teléfono (sirve sin señal) y después se suben a
   Firestore (gps_local / py_gps_local; las fotos y la nota de voz, en su subcolección «media»). Nunca al repositorio. */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", COL = (PY ? "py_" : "") + "gps_local", PAIS = PY ? "paraguay" : "bolivia", bd = null, subiendo = null, oyentes = [], estado = "";
    var CAMPOS = ["lat", "lon", "fecha", "por", "por_id", "ciudad", "zona", "calle", "nota", "tel", "precio", "moneda", "m2", "altura", "parqueo", "texto", "fotos", "audio", "act"];
    function abrir() {
        if (bd) return bd;
        bd = new Promise(function (ok, mal) { var r = indexedDB.open("cm_gps", 1); r.onupgradeneeded = function () { r.result.createObjectStore("locales", { keyPath: "id" }); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { bd = null; mal(r.error); }; });
        return bd;
    }
    function op(modo, f) { return abrir().then(function (d) { return new Promise(function (ok, mal) { var t = d.transaction("locales", modo), r = f(t.objectStore("locales")); t.oncomplete = function () { ok(r && r.result); }; t.onerror = t.onabort = function () { mal(t.error || new Error("el teléfono no dejó guardar")); }; }); }); }
    function todos() { return op("readonly", function (s) { return s.getAll(); }).then(function (l) { return (l || []).filter(function (x) { return x.pais === PAIS; }); }); }
    function avisar() { oyentes.forEach(function (f) { f(); }); }
    function col() { return firebase.firestore().collection(COL); }
    function nube() { try { return !!(window.CMFB && CMFB.sesionVigente() && firebase.auth().currentUser); } catch (e) { return false; } }
    /* media: [{t:"foto"|"audio", d:dataURL}] */
    function guardar(x) { x = Object.assign({}, x, { pais: PAIS, act: new Date().toISOString(), sube: 1 }); if (!x.id) x.id = "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); return op("readwrite", function (s) { return s.put(x); }).then(function () { avisar(); subir(); return x; }); }
    function dato(x) { var o = {}, m = x.media || []; CAMPOS.forEach(function (c) { if (x[c] != null && x[c] !== "") o[c] = x[c]; }); o.fotos = m.filter(function (q) { return q.t === "foto"; }).length; o.audio = m.some(function (q) { return q.t === "audio"; }); return o; }
    function subir() {
        if (subiendo) return subiendo; if (!nube() || navigator.onLine === false) return Promise.resolve();
        subiendo = todos().then(function (l) {
            return l.filter(function (x) { return x.sube; }).reduce(function (p, x) {
                return p.then(function () {
                    var ref = col().doc(x.id), fin = x.borrado ? Promise.all([0, 1, 2, 3, 4, 5].map(function (i) { return ref.collection("media").doc("m" + i).delete(); })).then(function () { return ref.delete(); }).then(function () { return op("readwrite", function (s) { return s.delete(x.id); }); })
                        : ref.set(dato(x)).then(function () { var m = x.media || []; return Promise.all([0, 1, 2, 3, 4, 5].map(function (i) { var r = ref.collection("media").doc("m" + i); return m[i] ? r.set({ t: m[i].t, d: m[i].d }) : i < (x.antes || 0) ? r.delete() : null; })); })
                            .then(function () { return op("readonly", function (s) { return s.get(x.id); }); }).then(function (y) { if (y && y.act === x.act) return op("readwrite", function (s) { return s.put(Object.assign(y, { sube: 0, antes: (y.media || []).length })); }); });
                    return fin;
                });
            }, Promise.resolve());
        }).then(function () { estado = ""; }, function (e) { estado = e && e.code === "permission-denied" ? "permiso" : "error"; }).then(function () { subiendo = null; avisar(); });
        return subiendo;
    }
    /* Junta lo del teléfono con lo que anotaron los demás. */
    function leer() {
        return todos().then(function (mios) {
            var h = {}; mios.forEach(function (x) { h[x.id] = 1; }); mios = mios.filter(function (x) { return !x.borrado; });
            if (!nube()) return mios;
            return Promise.race([col().orderBy("fecha", "desc").limit(300).get(), new Promise(function (_, mal) { setTimeout(function () { mal(new Error("tarda")); }, 9000); })]).then(function (r) { r.forEach(function (d) { if (!h[d.id]) mios.push(Object.assign({ id: d.id, pais: PAIS, lejos: true }, d.data())); }); return mios; }, function (e) { if (e && e.code === "permission-denied") estado = "permiso"; return mios; });
        });
    }
    function media(x) { return x.media || !x.lejos ? Promise.resolve(x.media || []) : col().doc(x.id).collection("media").get().then(function (r) { x.media = r.docs.map(function (d) { return d.data(); }); return x.media; }); }
    function borrar(x) { return op("readwrite", function (s) { return s.put(Object.assign({}, x, { media: [], borrado: 1, sube: 1, act: new Date().toISOString() })); }).then(function () { avisar(); return subir(); }); }
    window.addEventListener("online", function () { subir(); });
    window.GPS_LOCALES = { guardar: guardar, leer: leer, media: media, borrar: borrar, subir: subir, alCambiar: function (f) { oyentes.push(f); }, estado: function () { return estado; }, pendientes: function () { return todos().then(function (l) { return l.filter(function (x) { return x.sube && !x.borrado; }).length; }); } };
})();

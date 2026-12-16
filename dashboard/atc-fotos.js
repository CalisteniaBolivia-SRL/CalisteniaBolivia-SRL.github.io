/* Foto de cada lista de Atención al Cliente (sucursal + lista 1 o 2). La sube el Jefe de ATC al repartir la lista
   y la baja cada ATC desde «Mi lista» para adjuntarla al WhatsApp. Se guarda en Firebase (co_foto_lista; py_ en Paraguay),
   así la ve todo el equipo. Reglas: solo el equipo comercial del país. */
(function () {
    "use strict";
    var COL = (window.CM_PAIS === "paraguay" ? "py_" : "") + "co_foto_lista";
    var cache = {}, oyentes = [], iniciado = false;
    function clave(suc, n) { return String(suc || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toUpperCase() + "_" + Number(n || 1); }
    function avisar() { oyentes.forEach(function (f) { try { f(); } catch (e) {} }); }
    function iniciar() {
        if (iniciado || !window.CMFB || !window.firebase) return;
        iniciado = true;
        CMFB.listo.then(function () {
            firebase.firestore().collection(COL).onSnapshot(function (snap) {
                cache = {};
                snap.docs.forEach(function (d) { cache[d.id] = d.data().datos || null; });
                avisar();
            }, function () {});
        });
    }
    function comprimir(archivo) {
        return new Promise(function (ok, mal) {
            var r = new FileReader();
            r.onerror = function () { mal(new Error("No se pudo leer la foto.")); };
            r.onload = function () {
                var img = new Image();
                img.onerror = function () { mal(new Error("Ese archivo no es una imagen.")); };
                img.onload = function () {
                    var k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement("canvas");
                    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
                    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
                    var d = c.toDataURL("image/jpeg", 0.8);
                    if (d.length > 380000) d = c.toDataURL("image/jpeg", 0.6);
                    if (d.length > 380000) return mal(new Error("La foto es muy pesada: usá una más chica."));
                    ok(d);
                };
                img.src = r.result;
            };
            r.readAsDataURL(archivo);
        });
    }
    function claveG(id) { return "G_" + String(id || "").replace(/[^A-Za-z0-9_-]/g, "-"); }
    function subirClave(k, archivo) {
        return comprimir(archivo).then(function (d) {
            var yo = firebase.auth().currentUser ? firebase.auth().currentUser.email : "";
            return firebase.firestore().collection(COL).doc(k).set({ datos: d, fecha: new Date().toISOString(), por: yo }).then(function () {
                cache[k] = d; avisar();   /* se ve al instante, sin esperar al aviso de Firebase */
            });
        });
    }
    window.ATC_fotos = {
        fotoGrupo: function (id) { return cache[claveG(id)] || null; },
        subirGrupo: function (id, archivo) { return subirClave(claveG(id), archivo); },
        quitarGrupo: function (id) { return firebase.firestore().collection(COL).doc(claveG(id)).delete().then(function () { delete cache[claveG(id)]; avisar(); }); },
        iniciar: iniciar,
        fotoDe: function (suc, n) { return cache[clave(suc, n)] || null; },
        subir: function (suc, n, archivo) {
            return comprimir(archivo).then(function (d) {
                var yo = firebase.auth().currentUser ? firebase.auth().currentUser.email : "";
                return firebase.firestore().collection(COL).doc(clave(suc, n)).set({ datos: d, fecha: new Date().toISOString(), por: yo });
            });
        },
        quitar: function (suc, n) { return firebase.firestore().collection(COL).doc(clave(suc, n)).delete(); },
        alCambiar: function (f) { oyentes.push(f); }
    };
})();

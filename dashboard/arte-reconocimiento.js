/* =====================================================================================================
   Arte del «Trabajador del mes» (en el navegador, sin servicios externos): historia 1080×1920, post 1080×1350
   e impreso A4 (2480×3508, para el cuadro que se entrega en la sucursal). Paleta de la marca: negro, blanco y rojo.
   ARTE.dibujar(canvas, { formato, foto (dataURL), nombre, sucursal, mes, pais, titulo }) → Promise
   ===================================================================================================== */
(function () {
    "use strict";
    var ROJO = "#E30613", FORMATOS = { historia: [1080, 1920], post: [1080, 1350], impreso: [2480, 3508] };
    var LOGO = "../images/a7489e99-6c2f-40b8-a3c2-edafcf321451.png";
    function img(src) { return new Promise(function (ok) { if (!src) return ok(null); var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = src; }); }
    /* La foto llena el recuadro sin deformarse (recorte centrado, un poco hacia arriba para no cortar la cara). */
    function cubrir(ctx, im, x, y, w, h) {
        var r = Math.max(w / im.width, h / im.height), sw = w / r, sh = h / r, sx = (im.width - sw) / 2, sy = Math.max(0, (im.height - sh) * 0.3);
        ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h);
    }
    function ajustar(ctx, texto, peso, tam, max) { var t = tam; do { ctx.font = peso + " " + t + "px Arial, Helvetica, sans-serif"; t -= 2; } while (ctx.measureText(texto).width > max && t > 10); return t + 2; }
    function espaciado(ctx, texto, x, y, sep) { var cx = x; for (var i = 0; i < texto.length; i++) { ctx.fillText(texto[i], cx, y); cx += ctx.measureText(texto[i]).width + sep; } return cx; }

    function dibujar(canvas, o) {
        var f = FORMATOS[o.formato] || FORMATOS.historia, W = f[0], H = f[1], s = W / 1080;
        canvas.width = W; canvas.height = H;
        var ctx = canvas.getContext("2d");
        return Promise.all([img(o.foto), img(LOGO)]).then(function (a) {
            var foto = a[0], logo = a[1];
            ctx.fillStyle = "#0A0A0A"; ctx.fillRect(0, 0, W, H);
            /* Foto arriba (≈ 60 % del alto en historia), con degradé hacia el negro. */
            var fh = Math.round(H * (o.formato === "post" ? 0.56 : 0.6));
            if (foto) cubrir(ctx, foto, 0, 0, W, fh);
            else { ctx.fillStyle = "#17181B"; ctx.fillRect(0, 0, W, fh); ctx.fillStyle = "#2B2E33"; ctx.font = "700 " + Math.round(44 * s) + "px Arial, sans-serif"; ctx.textAlign = "center"; ctx.fillText("Subí tu foto en «Mi foto»", W / 2, fh / 2); ctx.textAlign = "left"; }
            var g = ctx.createLinearGradient(0, fh * 0.55, 0, fh); g.addColorStop(0, "rgba(10,10,10,0)"); g.addColorStop(1, "rgba(10,10,10,1)");
            ctx.fillStyle = g; ctx.fillRect(0, fh * 0.55, W, fh * 0.45 + 2);
            var g2 = ctx.createLinearGradient(0, 0, 0, 260 * s); g2.addColorStop(0, "rgba(10,10,10,.75)"); g2.addColorStop(1, "rgba(10,10,10,0)");
            ctx.fillStyle = g2; ctx.fillRect(0, 0, W, 260 * s);
            /* Logo arriba a la izquierda y barra roja vertical. */
            if (logo) { var lw = 380 * s, lh = lw * logo.height / logo.width; ctx.drawImage(logo, 64 * s, 60 * s, lw, lh); }
            ctx.fillStyle = ROJO; ctx.fillRect(0, fh - 40 * s, 16 * s, H - fh + 40 * s);
            /* Textos. */
            var x = 64 * s, max = W - 128 * s, y = fh + (o.formato === "post" ? 70 : 110) * s;
            ctx.fillStyle = ROJO; ctx.font = "700 " + Math.round(40 * s) + "px Arial, Helvetica, sans-serif";
            espaciado(ctx, String(o.mes || "").toUpperCase(), x, y, 6 * s);
            var t1 = o.titulo || "TRABAJADOR DEL MES", tam = ajustar(ctx, t1, "900", Math.round((o.formato === "post" ? 104 : 124) * s), max);
            ctx.fillStyle = "#FFFFFF"; y += tam * 1.05 + 14 * s; ctx.fillText(t1, x, y);
            ctx.fillStyle = ROJO; ctx.fillRect(x, y + 26 * s, 180 * s, 10 * s);
            var nom = String(o.nombre || "").toUpperCase(), tn = ajustar(ctx, nom, "800", Math.round((o.formato === "post" ? 72 : 84) * s), max);
            ctx.fillStyle = "#FFFFFF"; y += 40 * s + tn * 1.1; ctx.fillText(nom, x, y);
            ctx.fillStyle = "#A4A8AF"; ctx.font = "600 " + Math.round(40 * s) + "px Arial, Helvetica, sans-serif";
            y += 64 * s; ctx.fillText(("Sede " + (o.sucursal || "") + (o.pais ? " · " + o.pais : "")).trim(), x, y);
            if (o.formato !== "post") {
                ctx.fillStyle = "#D6D8DC"; ctx.font = "400 " + Math.round(34 * s) + "px Arial, Helvetica, sans-serif";
                y += 90 * s; ctx.fillText("Gracias por entrenar, enseñar y hacer comunidad.", x, y);
            }
            ctx.fillStyle = "#6B6F76"; ctx.font = "700 " + Math.round(30 * s) + "px Arial, Helvetica, sans-serif";
            espaciado(ctx, "#EQUIPOCALISTENIA", x, H - 70 * s, 4 * s);
            return canvas;
        });
    }
    /* Baja la imagen al equipo (en el celular, abre la opción de guardar). */
    function bajar(canvas, nombre) {
        return new Promise(function (ok) {
            canvas.toBlob(function (b) {
                var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = nombre + ".png"; document.body.appendChild(a); a.click();
                setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); ok(); }, 500);
            }, "image/png");
        });
    }
    /* Achica la foto que sube el entrenador (JPEG, lado mayor 1200 px) para guardarla en la base. */
    function achicarFoto(file) {
        return new Promise(function (ok, mal) {
            var r = new FileReader(); r.onerror = function () { mal(new Error("No se pudo leer la foto.")); };
            r.onload = function () { img(r.result).then(function (im) {
                if (!im) return mal(new Error("Ese archivo no es una foto."));
                var k = Math.min(1, 1200 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
                c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
                var q = 0.85, d = c.toDataURL("image/jpeg", q); while (d.length > 600000 && q > 0.4) { q -= 0.1; d = c.toDataURL("image/jpeg", q); }
                ok(d);
            }); };
            r.readAsDataURL(file);
        });
    }
    window.ARTE = { dibujar: dibujar, bajar: bajar, achicarFoto: achicarFoto, FORMATOS: FORMATOS };
})();

/* «Estudio creativo» · plantillas fijas de la marca (Bolivia y Paraguay).
   La IA NO escribe texto ni dibuja el logo dentro de la imagen: solo entrega la foto de fondo (o se usa una foto real
   subida por el equipo) y el copy. Acá se ensambla la pieza final con UNO de los cuatro estilos que eligió Dirección
   (06/12/2026) y que son los únicos de la marca:
     - «heroico»: foto a pantalla completa y titular condensado gigante (Anton) de borde a borde, abajo.
     - «equipo»: letras de equipo universitario (Graduate) con sombra roja y un número enorme en contorno.
     - «torre»: titular altísimo y fino (Six Caps) que ocupa toda la pieza sobre la foto.
     - «calle»: esténcil de cajón en carteles torcidos, con una frase a marcador rojo.
   En todos: foto SIEMPRE en blanco y negro de alto contraste con grano, logo real (functions/marca/logo.png), datos chicos
   en letra de máquina (Space Mono) y un solo elemento en rojo #E30613. Tipografías libres en functions/fuentes.
   El texto sale exacto (lo dibuja ffmpeg/libass), sin letras deformadas. También arma la placa de cierre del reel. */
const path = require("path");
const fs = require("fs/promises");
const { execFile } = require("child_process");

const FUENTES = path.join(__dirname, "fuentes");
const LOGO = path.join(__dirname, "marca", "logo.png");
const ROJO = "E30613";
/* Línea gráfica: toda foto o video sale en blanco y negro de alto contraste. Un solo lugar para cambiarlo. */
const BN = "hue=s=0,eq=contrast=1.22:brightness=-0.03:gamma=0.95";
const GRANO = "noise=alls=11:allf=t";

/* Formatos de salida (px) y zonas seguras: en 9:16 las redes tapan arriba y abajo con sus botones. */
const FORMATOS = {
    "4:5": { w: 1080, h: 1350, margen: 72, arriba: 72, abajo: 84 },
    "1:1": { w: 1080, h: 1080, margen: 72, arriba: 64, abajo: 72 },
    "9:16": { w: 1080, h: 1920, margen: 80, arriba: 210, abajo: 330 },
    "16:9": { w: 1920, h: 1080, margen: 96, arriba: 72, abajo: 80 }
};
function formato(aspecto) { return FORMATOS[aspecto] || FORMATOS["4:5"]; }

function ffmpegBin() { try { return require("ffmpeg-static") || "ffmpeg"; } catch (e) { return "ffmpeg"; } }
function ffmpeg(args) {
    return new Promise((ok, mal) => execFile(ffmpegBin(), ["-hide_banner", "-y"].concat(args), { maxBuffer: 64 * 1024 * 1024 },
        (e, so, se) => e ? mal(new Error("ffmpeg: " + String(se || e.message).split("\n").slice(-6).join(" | ").slice(0, 600))) : ok()));
}

const limpio = (s, max) => String(s == null ? "" : s).replace(/[{}\\]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
/* Corta en líneas por cantidad de letras (libass no mide por nosotros la altura final). */
function lineas(texto, porLinea, maxLineas) {
    const out = []; let l = "";
    texto.split(" ").forEach((w) => { if (l && (l + " " + w).length > porLinea) { out.push(l); l = w; } else l = (l + " " + w).trim(); });
    if (l) out.push(l);
    if (out.length > maxLineas) { const r = out.slice(0, maxLineas); r[maxLineas - 1] = r[maxLineas - 1].replace(/[.,;:]?$/, "") + "…"; return r; }
    return out;
}
/* Tipografías de la marca. w: ancho medio de una letra; cap: alto de la mayúscula; base: cuánto queda la línea de base
   por encima del punto de anclaje. Todo en proporción al tamaño (medido con libass, que es quien dibuja). */
const FU = {
    A: { n: "Anton", w: 0.25, cap: 0.5, base: 0.19 },
    G: { n: "Graduate", w: 0.47, cap: 0.565, base: 0.22 },
    X: { n: "Six Caps", w: 0.172, cap: 0.65, base: 0.155 },
    E: { n: "Stardos Stencil", w: 0.44, cap: 0.52, base: 0.29, negrita: true },
    K: { n: "Permanent Marker", w: 0.37, cap: 0.445, base: 0.21 },
    M: { n: "Space Mono", w: 0.403, cap: 0.485, base: 0.24, negrita: true }
};
const ESTILOS = ["heroico", "equipo", "torre", "calle"];
const BLANCO = "FFFFFF", NEGRO = "0A0A0A";
const r = Math.round;
const anchoDe = (txt, f, tam) => txt.length * FU[f].w * tam;
/* Reparte el texto en hasta «maxLineas» renglones y elige el tamaño más grande que entra en el ancho. Entre las
   opciones prefiere la de renglones parejos (evita dejar una palabra corta sola), no solo la letra más grande. */
function encajar(texto, f, ancho, tamMax, tamMin, maxLineas) {
    const pal = texto.split(" ").filter(Boolean), masLarga = pal.reduce((m, w) => Math.max(m, w.length), 1);
    let mejor = null;
    for (let n = 1; n <= maxLineas; n++) {
        let l = null;
        for (let por = masLarga; por <= texto.length; por++) { const x = lineas(texto, por, 99); if (x.length <= n) { l = x; break; } }
        if (!l) continue;
        const largo = l.reduce((m, x) => Math.max(m, x.length), 1), corto = l.reduce((m, x) => Math.min(m, x.length), 999);
        const tam = Math.min(tamMax, Math.floor(ancho / (largo * FU[f].w)));
        const puntos = tam * Math.sqrt(corto / largo);
        if (tam >= tamMin && (!mejor || puntos > mejor.puntos)) mejor = { tam, lineas: l, puntos };
    }
    return mejor || { tam: tamMin, lineas: lineas(texto, Math.max(4, Math.floor(ancho / (tamMin * FU[f].w))), maxLineas) };
}

/* Calcula la pieza según el estilo. Devuelve cajas (rectángulos) y textos ya ubicados; «arribaTexto» es dónde empieza
   el bloque de texto (para la sombra) y «oscuro» cuánto se apaga la foto entera. */
function maqueta(textos, aspecto) {
    const F = formato(aspecto), ancho = F.w - 2 * F.margen, b = F.w >= 1900 ? 1.15 : 1, x0 = F.margen, x1 = F.w - F.margen;
    const estilo = ESTILOS.indexOf(textos.estilo) >= 0 ? textos.estilo : "heroico";
    const titular = limpio(textos.titular, 90).toUpperCase(), apoyo = limpio(textos.apoyo, 140), cta = limpio(textos.cta, 46).toUpperCase();
    const numero = (String(textos.numero == null ? "" : textos.numero).replace(/\D/g, "").slice(0, 2) || "01").padStart(2, "0");
    const cajas = [], txt = [], pos = {};
    const T = (f, tam, x, y, t, o) => txt.push(Object.assign({ f, tam, x: r(x), y: r(y + FU[f].base * tam), t }, o || {}));
    const largo = titular.length;
    let y = F.h - F.abajo, tamT = 0, oscuro = 0, lt = [];
    pos.cta = { y: y };

    /* Renglón de abajo de «heroico» y «torre»: apoyo en letra de máquina a la izquierda y CTA en caja roja a la derecha. */
    const renglonRojo = () => {
        const tamC = r(56 * b), hC = r(tamC * 1.7), wC = cta ? r(anchoDe(cta, "A", tamC) * 1.1 + 72) : 0, tamA = r(30 * b);
        const la = apoyo ? lineas(apoyo.toUpperCase(), Math.max(8, Math.floor((ancho - wC - 44) / (tamA * FU.M.w))), 2) : [];
        const medio = y - hC / 2;
        if (cta) { cajas.push({ x: x1 - wC, y: y - hC, w: wC, h: hC, c: ROJO }); T("A", tamC, x1 - wC / 2, medio + FU.A.cap * tamC / 2, cta, { an: 2, esp: 2 }); }
        la.forEach((l, i) => T("M", tamA, x0, medio + FU.M.cap * tamA / 2 + (i - (la.length - 1) / 2) * tamA * 1.05, l, { c: "E6E6E6" }));
        if (cta || la.length) y -= hC + r(40 * b);
    };

    if (estilo === "heroico") {
        renglonRojo();
        const e = encajar(titular, "A", ancho, r(520 * b), r(110 * b), largo > 40 ? 4 : 3);
        tamT = e.tam; lt = e.lineas;
        while (lt.length * 0.58 * tamT > F.h * 0.44 && tamT > 110 * b) { tamT -= 10; }
        lt.forEach((l, i) => T("A", tamT, x0 - r(tamT * 0.012), y - (lt.length - 1 - i) * 0.58 * tamT, l));
        y -= r((lt.length - 1) * 0.58 * tamT + 0.5 * tamT) + 30;
    } else if (estilo === "equipo") {
        const tamM = r(32 * b), hC = r(tamM * 2.3), wC = cta ? r(anchoDe(cta, "M", tamM) + 48) : 0, medio = y - hC / 2;
        const la = apoyo ? lineas(apoyo.toUpperCase(), Math.max(8, Math.floor((ancho - wC - 40) / (tamM * FU.M.w))), 2) : [];
        if (cta) { cajas.push({ x: x1 - wC, y: y - hC, w: wC, h: hC, c: BLANCO }); T("M", tamM, x1 - wC / 2, medio + FU.M.cap * tamM / 2, cta, { an: 2, c: NEGRO }); }
        la.forEach((l, i) => T("M", tamM, x0, medio + FU.M.cap * tamM / 2 + (i - (la.length - 1) / 2) * tamM * 1.05, l));
        if (cta || la.length) { y -= hC + r(22 * b); cajas.push({ x: x0, y: y, w: ancho, h: 3, c: BLANCO }); y -= r(40 * b); }
        const e = encajar(titular, "G", ancho * 0.97, r(200 * b), r(64 * b), largo > 40 ? 4 : 3);
        tamT = e.tam; lt = e.lineas;
        lt.forEach((l, i) => T("G", tamT, x0, y - (lt.length - 1 - i) * 0.74 * tamT, l, { sombra: Math.max(4, r(tamT * 0.05)), cs: ROJO }));
        y -= r((lt.length - 1) * 0.74 * tamT + FU.G.cap * tamT) + 34;
        /* Número enorme en contorno, arriba a la derecha, si queda lugar sin pisar el titular. */
        const tamN = Math.min(F.w * 0.5 / (2 * FU.G.w), (y - F.arriba - 10) / FU.G.cap);
        if (tamN >= 170) T("G", r(tamN), F.w - r(F.margen * 0.5), F.arriba + FU.G.cap * tamN, numero, { an: 3, contorno: 4 });
    } else if (estilo === "torre") {
        renglonRojo();
        const tope = F.arriba + r(F.w * 0.3 * 0.3) + r(46 * b), alto = y - tope;
        const e = encajar(titular, "X", ancho, r(940 * b), r(150 * b), largo <= 22 ? 2 : largo <= 45 ? 3 : 4);
        tamT = e.tam; lt = e.lineas;
        const total = () => (lt.length - 1) * 0.74 * tamT + FU.X.cap * tamT;
        while (total() > alto && tamT > 150 * b) tamT -= 10;
        const baja = y - Math.max(0, (alto - total()) / 2);
        lt.forEach((l, i) => T("X", tamT, x0, baja - (lt.length - 1 - i) * 0.74 * tamT, l, { esp: r(tamT * 0.012) }));
        oscuro = 0.42;
    } else {
        const tamC = r(48 * b), hC = r(tamC * 1.9), wC = cta ? r(anchoDe(cta, "E", tamC) + 60) : 0;
        if (cta) { cajas.push({ x: x0, y: y - hC, w: wC, h: hC, c: BLANCO, t: 4 }); T("E", tamC, x0 + wC / 2, y - hC / 2 + FU.E.cap * tamC / 2, cta, { an: 2 }); y -= hC + r(56 * b); }
        if (apoyo) {
            const a = encajar(apoyo.toLowerCase(), "K", ancho * 0.86, r(64 * b), r(38 * b), 2);
            a.lineas.forEach((l, i) => T("K", a.tam, x1, y - (a.lineas.length - 1 - i) * 0.86 * a.tam, l, { an: 3, c: ROJO, rot: 4 }));
            y -= r(a.lineas.length * 0.86 * a.tam) + r(64 * b);
        }
        const e = encajar(titular, "E", ancho * 0.9, r(170 * b), r(60 * b), largo > 40 ? 4 : 3);
        tamT = e.tam; lt = e.lineas;
        const rell = r(tamT * 0.07), paso = r(tamT * 1.0 + 2 * rell + 10);
        lt.forEach((l, i) => {
            const claro = i % 2 === 0;
            txt.push({ f: "EB", tam: tamT, x: r(x0 * 0.5 + rell + i * 46 * b), y: r(y - (lt.length - 1 - i) * paso - rell), t: l, c: claro ? NEGRO : BLANCO, caja: claro ? "F2F2F0" : NEGRO, rell, rot: 3 });
        });
        y -= lt.length * paso + 30;
        oscuro = 0.3;
    }
    if (lt.length) pos.titular = { lineas: lt };
    return { F, estilo, titular, apoyo, cta, numero, tamT, pos, cajas, txt, oscuro, arribaTexto: y };
}

/* Color de libass (&HBBGGRR&) a partir de RRGGBB. */
const col = (h) => "&H" + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2) + "&";
function ass(m) {
    const F = m.F;
    const est = (id, f, cajaOpaca) => "Style: " + id + "," + FU[f].n + ",100,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000," + (FU[f].negrita ? "-1" : "0") + ",0,0,0,100,100,0,0," + (cajaOpaca ? "3,8" : "1,0") + ",0,1,0,0,0,1";
    const L = m.txt.map((o) => {
        let e = "\\an" + (o.an || 1) + "\\pos(" + o.x + "," + o.y + ")\\fs" + o.tam + "\\c" + col(o.c || BLANCO);
        if (o.esp) e += "\\fsp" + o.esp;
        if (o.rot) e += "\\frz" + o.rot;
        if (o.sombra) e += "\\shad" + o.sombra + "\\4c" + col(o.cs) + "\\4a&H00&";
        if (o.contorno) e += "\\1a&HFF&\\bord" + o.contorno + "\\3c" + col(BLANCO) + "\\3a&H59&";
        if (o.caja) e += "\\bord" + o.rell + "\\3c" + col(o.caja);
        return "Dialogue: 0,0:00:00.00,0:10:00.00," + o.f + ",,0,0,0,,{" + e + "}" + o.t;
    });
    return ["[Script Info]", "ScriptType: v4.00+", "PlayResX: " + F.w, "PlayResY: " + F.h, "WrapStyle: 2", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding"]
        .concat(Object.keys(FU).map((k) => est(k, k, false))).concat([est("EB", "E", true), "",
            "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]).concat(L).concat([""]).join("\n");
}

/* Filtros comunes: recorte al formato, blanco y negro con grano, sombra de abajo, cajas, texto y logo. */
function filtros(m, archivoAss, conLogo, entradaLogo) {
    const F = m.F, desde = Math.max(0, m.arribaTexto - 260), f = [];
    f.push("[0:v]scale=" + F.w + ":" + F.h + ":force_original_aspect_ratio=increase,crop=" + F.w + ":" + F.h + ",setsar=1," + BN + "," + GRANO +
        (m.oscuro ? ",drawbox=x=0:y=0:w=" + F.w + ":h=" + F.h + ":color=black@" + m.oscuro + ":t=fill" : "") + ",format=rgba[bg]");
    /* Degradado negro: transparente arriba del texto, casi opaco al pie (y una sombra suave arriba para el logo). */
    f.push("color=c=black:s=" + F.w + "x" + F.h + ",format=rgba,geq=r=0:g=0:b=0:a='if(gte(Y," + desde + "),min(238,255*pow((Y-" + desde + ")/" + Math.max(1, m.arribaTexto - desde + 120) + ",1.25)),max(0,150*(1-Y/" + (F.arriba + 260) + ")))'[som]");
    f.push("[bg][som]overlay=0:0[b1]");
    const pasos = m.cajas.map((c) => "drawbox=x=" + r(c.x) + ":y=" + r(c.y) + ":w=" + r(c.w) + ":h=" + r(c.h) + ":color=0x" + c.c + "@1:t=" + (c.t || "fill"));
    f.push("[b1]" + pasos.concat(["ass=" + archivoAss + ":fontsdir=" + FUENTES]).join(",") + "[b2]");
    if (conLogo) {
        const anchoLogo = Math.round(F.w * (F.w >= 1900 ? 0.17 : 0.3));
        f.push("[" + entradaLogo + ":v]scale=" + anchoLogo + ":-1[lg]");
        f.push("[b2][lg]overlay=" + F.margen + ":" + F.arriba + "[v]");
    } else f.push("[b2]null[v]");
    return f.join(";");
}

/* Pieza gráfica terminada. fondo: archivo de imagen; textos: { titular, apoyo, cta, estilo, numero }; salida: archivo .jpg */
async function componer(fondo, textos, aspecto, salida, dir) {
    const m = maqueta(textos || {}, aspecto);
    const a = path.join(dir || path.dirname(salida), "pieza-" + Date.now() + "-" + Math.round(Math.random() * 1e6) + ".ass");
    await fs.writeFile(a, ass(m));
    try {
        await ffmpeg(["-i", fondo, "-i", LOGO, "-filter_complex", filtros(m, a, true, 1), "-map", "[v]", "-frames:v", "1", "-q:v", "2", salida]);
    } finally { await fs.rm(a, { force: true }).catch(() => {}); }
    return { ancho: m.F.w, alto: m.F.h };
}

/* Placa de cierre del reel (1080×1920): fondo negro, logo al centro, llamado a la acción y dato de contacto. */
async function cierre(textos, segundos, salida, dir) {
    const cta = limpio(textos && textos.cta, 44).toUpperCase(), dato = limpio(textos && textos.dato, 60);
    const a = path.join(dir || path.dirname(salida), "cierre-" + Date.now() + ".ass");
    const lc = cta ? lineas(cta, 22, 2) : [];
    const cuerpo = ["[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "WrapStyle: 2", "",
        "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: C,Anton,104,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,80,80,0,1",
        "Style: D,Inter ExtraBold,44,&H00D0D0D0,&H00D0D0D0,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,80,80,0,1", "",
        "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"];
    if (lc.length) cuerpo.push("Dialogue: 0,0:00:00.00,0:10:00.00,C,,0,0,0,,{\\an5\\pos(540,1130)\\fad(250,0)}" + lc.join("\\N"));
    if (dato) cuerpo.push("Dialogue: 0,0:00:00.00,0:10:00.00,D,,0,0,0,,{\\an5\\pos(540,1330)\\fad(400,0)}" + dato);
    await fs.writeFile(a, cuerpo.concat([""]).join("\n"));
    const seg = Math.min(4, Math.max(1.5, Number(segundos) || 2.2));
    try {
        await ffmpeg(["-f", "lavfi", "-t", String(seg), "-i", "color=c=0x0A0A0A:s=1080x1920:r=30", "-loop", "1", "-t", String(seg), "-i", LOGO,
            "-filter_complex", "[1:v]scale=640:-1,format=rgba,fade=t=in:st=0:d=0.35:alpha=1[lg];[0:v][lg]overlay=(W-w)/2:700:shortest=1[b];[b]drawbox=x=492:y=1000:w=96:h=10:color=0x" + ROJO + "@1:t=fill,ass=" + a + ":fontsdir=" + FUENTES + "[v]",
            "-map", "[v]", "-t", String(seg), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", salida]);
    } finally { await fs.rm(a, { force: true }).catch(() => {}); }
    return seg;
}

module.exports = { componer, cierre, maqueta, lineas, formato, FORMATOS, LOGO, BN, GRANO, ESTILOS };

/* «Estudio creativo» · plantillas fijas de la marca (Bolivia y Paraguay).
   La IA NO escribe texto ni dibuja el logo dentro de la imagen: solo entrega la foto de fondo (o se usa una foto real
   subida por el equipo) y el copy. Acá se ensambla la pieza final, siempre igual:
     - foto recortada al formato, pasada SIEMPRE a blanco y negro de alto contraste con grano (línea gráfica de la
       marca: 80 % blanco y negro), oscurecida abajo para que el texto se lea;
     - logo de Calistenia Company (archivo real, functions/marca/logo.png);
     - titular en mayúsculas condensadas (Anton), línea de apoyo y CTA sobre barra roja #E30613, que es el ÚNICO rojo
       de la pieza; tipografía fija (functions/fuentes).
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
/* Cuántas letras entran por línea: Inter ExtraBold en mayúsculas ocupa ~0,68 del tamaño por letra; en minúsculas ~0,56. */
const caben = (ancho, tam, mayus) => Math.max(6, Math.floor(ancho / (tam * (mayus ? 0.68 : 0.56))));
/* El titular va en Anton (condensada): cada letra ocupa ~0,30 del tamaño, por eso entra mucho más grande. */
const cabenT = (ancho, tam) => Math.max(6, Math.floor(ancho / (tam * 0.28)));

/* Calcula tamaños y posiciones del bloque de texto (de abajo hacia arriba: CTA, apoyo, titular, acento rojo). */
function maqueta(textos, aspecto) {
    const F = formato(aspecto), ancho = F.w - 2 * F.margen;
    const titular = limpio(textos.titular, 90).toUpperCase(), apoyo = limpio(textos.apoyo, 140), cta = limpio(textos.cta, 46).toUpperCase();
    const base = F.w >= 1900 ? 1.15 : 1;
    let tamT = Math.round((titular.length <= 18 ? 280 : titular.length <= 34 ? 230 : titular.length <= 56 ? 180 : 140) * base), lt = lineas(titular, cabenT(ancho, tamT), 4);
    while (lt.length > 3 && tamT > 110) { tamT -= 10; lt = lineas(titular, cabenT(ancho, tamT), 4); }
    const tamA = Math.round(40 * base), la = apoyo ? lineas(apoyo, caben(ancho, tamA, false), 3) : [];
    const tamC = Math.round(38 * base), altoC = cta ? Math.round(tamC * 2.1) : 0;
    let y = F.h - F.abajo;
    const pos = {};
    if (cta) { pos.cta = { y: y, alto: altoC, ancho: Math.min(ancho, Math.round(cta.length * tamC * 0.64 + 72)) }; y -= altoC + 34; }
    if (la.length) { pos.apoyo = { y: y, lineas: la }; y -= Math.round(la.length * tamA * 1.28) + 22; }
    /* Anton trae mucho aire entre renglones: cada renglón del titular se ubica aparte, bien apretado (paso 0,66). */
    if (lt.length) { pos.titular = { y: y + Math.round(tamT * 0.16), lineas: lt, paso: Math.round(tamT * 0.66) }; y -= Math.round((lt.length - 1) * tamT * 0.66 + tamT * 0.58) + 30; }
    pos.acento = { y: y - 10 };
    return { F, titular, apoyo, cta, tamT, tamA, tamC, pos, arribaTexto: y - 10 };
}

function ass(m) {
    const F = m.F, x = F.margen, L = [];
    const estilo = (n, tam, color, borde) => "Style: " + n + "," + (n === "T" ? "Anton" : "Inter ExtraBold") + "," + tam + "," + color + "," + color + ",&H00000000,&H00000000,0,0,0,0,100,100,0,0,1," + borde + ",0,1,0,0,0,1";
    const d = (estiloN, px, py, txt) => "Dialogue: 0,0:00:00.00,0:10:00.00," + estiloN + ",,0,0,0,,{\\an1\\pos(" + px + "," + py + ")}" + txt;
    if (m.pos.titular) m.pos.titular.lineas.forEach((l, i, a) => L.push(d("T", x, m.pos.titular.y - (a.length - 1 - i) * m.pos.titular.paso, l)));
    if (m.pos.apoyo) L.push(d("A", x, m.pos.apoyo.y, m.pos.apoyo.lineas.join("\\N")));
    if (m.pos.cta) L.push(d("C", x + 36, m.pos.cta.y - Math.round((m.pos.cta.alto - m.tamC) / 2) + 2, m.cta));
    return ["[Script Info]", "ScriptType: v4.00+", "PlayResX: " + F.w, "PlayResY: " + F.h, "WrapStyle: 2", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        estilo("T", m.tamT, "&H00FFFFFF", 0), estilo("A", m.tamA, "&H00E6E6E6", 0), estilo("C", m.tamC, "&H00FFFFFF", 0), "",
        "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"].concat(L).concat([""]).join("\n");
}

/* Filtros comunes: recorte al formato, sombra de abajo, acento y barra roja del CTA, texto y logo. */
function filtros(m, archivoAss, conLogo, entradaLogo) {
    const F = m.F, desde = Math.max(0, m.arribaTexto - 260), f = [];
    f.push("[0:v]scale=" + F.w + ":" + F.h + ":force_original_aspect_ratio=increase,crop=" + F.w + ":" + F.h + ",setsar=1," + BN + "," + GRANO + ",format=rgba[bg]");
    /* Degradado negro: transparente arriba del texto, casi opaco al pie (y una sombra suave arriba para el logo). */
    f.push("color=c=black:s=" + F.w + "x" + F.h + ",format=rgba,geq=r=0:g=0:b=0:a='if(gte(Y," + desde + "),min(238,255*pow((Y-" + desde + ")/" + Math.max(1, m.arribaTexto - desde + 120) + ",1.25)),max(0,150*(1-Y/" + (F.arriba + 260) + ")))'[som]");
    f.push("[bg][som]overlay=0:0[b1]");
    /* Un solo elemento en rojo por pieza: la barra del CTA. La rayita de arriba del titular va en blanco. */
    let cadena = "[b1]drawbox=x=" + F.margen + ":y=" + (m.pos.acento.y - 10) + ":w=96:h=8:color=white@1:t=fill";
    if (m.pos.cta) cadena += ",drawbox=x=" + F.margen + ":y=" + (m.pos.cta.y - m.pos.cta.alto) + ":w=" + m.pos.cta.ancho + ":h=" + m.pos.cta.alto + ":color=0x" + ROJO + "@1:t=fill";
    cadena += ",ass=" + archivoAss + ":fontsdir=" + FUENTES + "[b2]";
    f.push(cadena);
    if (conLogo) {
        const anchoLogo = Math.round(F.w * (F.w >= 1900 ? 0.17 : 0.3));
        f.push("[" + entradaLogo + ":v]scale=" + anchoLogo + ":-1[lg]");
        f.push("[b2][lg]overlay=" + F.margen + ":" + F.arriba + "[v]");
    } else f.push("[b2]null[v]");
    return f.join(";");
}

/* Pieza gráfica terminada. fondo: archivo de imagen; textos: { titular, apoyo, cta }; salida: archivo .jpg */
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

module.exports = { componer, cierre, maqueta, lineas, formato, FORMATOS, LOGO, BN, GRANO };

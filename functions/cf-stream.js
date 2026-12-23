/* =====================================================================================================
   Cloudflare Stream · lo único que sabe hablar con la cuenta de video de las clases en línea (aislado a propósito:
   si mañana se cambia de proveedor, se cambia este archivo y nada más).
   - entrada(nombre): crea una entrada en vivo RTMPS que graba sola y exige enlace firmado para verla.
   - firmar(uid, segundos): token de reproducción (sirve para la entrada en vivo y para la grabación).
   - grabaciones(uidEntrada): videos que dejó una entrada en vivo.
   Credenciales: cuenta, token de la API (permiso Stream:Edit) y dominio del cliente (customer-xxxx.cloudflarestream.com).
   Sin credenciales → configurado = false y cada llamada falla con el aviso de «falta la cuenta de video».
   ===================================================================================================== */
const API = "https://api.cloudflare.com/client/v4/accounts/";
const DOMINIO_OK = /^customer-[a-z0-9]+\.cloudflarestream\.com$/;
const VACIO = /^(|-|pendiente|x)$/i;

function falla(texto, estado) { return Object.assign(new Error(texto), { estado: estado || 400, publico: texto }); }
const SIN_CUENTA = "Las clases en línea todavía no están configuradas (falta la cuenta de video).";
const NO_RESPONDE = "El servicio de video no respondió. Probá de nuevo en un momento.";

function limpio(v) { return String(v == null ? "" : v).trim(); }

/* Enlace de Larix Broadcaster (Larix Grove): abre la app con la conexión, la calidad y el nombre ya cargados. */
function larixUrl(rtmpsUrl, clave, titulo) {
    const destino = limpio(rtmpsUrl).replace(/\/?$/, "/") + limpio(clave);
    return "larix://set/v1?conn[][url]=" + encodeURIComponent(destino) +
        "&conn[][name]=" + encodeURIComponent(limpio(titulo).slice(0, 60) || "Clase en línea") +
        "&enc[vid][res]=1280x720&enc[vid][fps]=30&enc[vid][bitrate]=2500";
}

function crear(cfg) {
    cfg = cfg || {};
    const cuenta = limpio(cfg.cuenta), token = limpio(cfg.token), dominio = limpio(cfg.dominio).toLowerCase();
    const pedir = cfg.fetch || ((u, o) => fetch(u, o));
    const configurado = !VACIO.test(cuenta) && !VACIO.test(token) && /^[a-f0-9]{32}$/i.test(cuenta) && DOMINIO_OK.test(dominio);

    async function api(metodo, ruta, cuerpo) {
        if (!configurado) throw falla(SIN_CUENTA, 503);
        let r, j;
        try {
            r = await pedir(API + cuenta + "/stream" + ruta, { method: metodo, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
            j = await r.json().catch(() => ({}));
        } catch (e) { console.error("cf-stream", ruta, e.message); throw falla(NO_RESPONDE, 502); }
        if (!r.ok || !j || j.success === false) {
            console.error("cf-stream", metodo, ruta, r.status, JSON.stringify((j && j.errors) || []).slice(0, 300));
            throw falla(NO_RESPONDE, 502);
        }
        return j.result;
    }

    return {
        configurado,
        dominio,
        async entrada(nombre) {
            const r = await api("POST", "/live_inputs", {
                meta: { name: limpio(nombre).slice(0, 100) },
                recording: { mode: "automatic", requireSignedURLs: true },
                deleteRecordingAfterDays: 45,
            });
            const rt = (r && r.rtmps) || {};
            if (!r || !r.uid || !rt.url || !rt.streamKey) throw falla(NO_RESPONDE, 502);
            return { uid: r.uid, rtmps_url: rt.url, stream_key: rt.streamKey };
        },
        async firmar(uid, segundos) {
            const exp = Math.floor(Date.now() / 1000) + Math.max(60, Number(segundos) || 3 * 3600);
            const r = await api("POST", "/" + encodeURIComponent(uid) + "/token", { exp });
            if (!r || !r.token) throw falla(NO_RESPONDE, 502);
            return r.token;
        },
        async grabaciones(uidEntrada) {
            const r = await api("GET", "/live_inputs/" + encodeURIComponent(uidEntrada) + "/videos");
            return (Array.isArray(r) ? r : []).map((v) => ({ uid: v.uid, estado: (v.status && v.status.state) || "", creado: Date.parse(v.created || "") || 0 }));
        },
        hls(token) { return "https://" + dominio + "/" + token + "/manifest/video.m3u8"; },
    };
}

module.exports = { crear, larixUrl, SIN_CUENTA, falla };

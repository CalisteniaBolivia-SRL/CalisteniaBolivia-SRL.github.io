// Página de la clase (videollamada 1 a 1). Llega con un pase (#pase=…) desde la app, o pide el código de 6 números.
// El pase es una sesión de Firebase que solo sirve para esta sala; lo da la función profeVivo. No se graba nada.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { initializeAuth, inMemoryPersistence, signInWithCustomToken, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, connectFirestoreEmulator, collection, doc, setDoc, updateDoc, addDoc, deleteDoc, getDocs, onSnapshot, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const LOCAL = location.hostname === "127.0.0.1"; // prueba en la computadora, con los emuladores de Firebase
const PROYECTO = "centro-de-comando-a57cf", FUNCION = LOCAL ? `http://127.0.0.1:5001/${PROYECTO}/southamerica-east1/profeVivo` : `https://southamerica-east1-${PROYECTO}.cloudfunctions.net/profeVivo`;
const fb = initializeApp({ apiKey: "AIzaSyCfQl4yH9bGwaIqA-aK_GJ9aepmPrCBSJY", projectId: PROYECTO, appId: "1:144672542100:web:0b4545ed9d736de6219381" });
const auth = initializeAuth(fb, { persistence: inMemoryPersistence }), db = getFirestore(fb);
if (LOCAL) { connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); connectFirestoreEmulator(db, "127.0.0.1", 8085); }
const $ = (id) => document.getElementById(id);
const VISTAS = ["inicio", "antes", "sala", "final"];
const ver = (v) => VISTAS.forEach((x) => { $(x).hidden = x !== v; });
const nuevoId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0")).join("");
let id = nuevoId(); // uno por entrada: si se vuelve a entrar, la otra punta arma la conexión de cero
let pase = null, sesionDe = null, datos = null, porCodigo = false;
let vivo = false, latido = null, escuchas = [], enviados = 0, turno = Promise.resolve(), desfase = 0;
const ahora = () => Date.now() + desfase; // hora del servidor, por si el reloj del aparato está mal
let camara = false, medios = null, frente = "user", ice = null, bloqueo = null;
const puntas = new Map(); // id de la otra punta -> { pc, ofrezco, cola, borrar }
let gente = [];

const avisarApp = (tipo) => {
    const m = { origen: "profe-en-vivo", tipo };
    try { window.ReactNativeWebView?.postMessage(JSON.stringify(m)); } catch (e) { }
    if (window.parent !== window) window.parent.postMessage(m, "*");
};
async function api(accion, datos) {
    let r, d;
    try {
        const sesion = auth.currentUser && accion !== "canjear" ? await auth.currentUser.getIdToken() : undefined;
        r = await fetch(FUNCION, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion, sesion, ...datos }) }); d = await r.json();
    } catch (e) { throw new Error("Sin conexión. Revisá tu internet y probá de nuevo."); }
    if (!r.ok) throw new Error(d.error || "Algo falló. Probá de nuevo.");
    return d;
}
// Lo que dice el pase: a qué sala entra, con qué papel y el horario de la clase.
function leerPase(p) {
    const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    if (pase !== p) desfase = j.iat * 1000 - Date.now();
    if (Math.abs(desfase) < 60000) desfase = 0;
    const c = j.claims;
    return { sala: c.pv, rol: c.pv_rol, otro: c.pv_otro, ini: c.pv_ini, fin: c.pv_fin, vence: c.pv_vence };
}
const hora = (t) => new Date(t).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/La_Paz" });

function usarPase(p) {
    try { datos = leerPase(p); } catch (e) { return ver("inicio"); }
    pase = p;
    if (datos.vence < ahora()) return terminar("La clase terminó", "Volvé a la app para ver tu próxima clase.", false);
    $("antesHora").textContent = `De ${hora(datos.ini)} a ${hora(datos.fin)}, hora de Bolivia.`;
    $("antesTexto").textContent = porCodigo ? "Si esta pantalla no tiene cámara, elegí solo mirar y dejá el teléfono como cámara. La clase no se graba."
        : datos.rol === "entrenador" ? "Acomodá la cámara para que se vea bien tu demostración. La clase no se graba." : "Apoyá el teléfono a unos 2 metros, donde se te vea el cuerpo entero. La clase no se graba.";
    $("entrarVer").hidden = !porCodigo;
    ver("antes");
}

// ---------- cámara y micrófono ----------
const VIDEO = () => ({ facingMode: frente, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } });
const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
async function abrirMedios() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar la cámara. Probá con Chrome o Safari actualizados.");
    try { return await navigator.mediaDevices.getUserMedia({ video: VIDEO(), audio: AUDIO }); }
    catch (e) {
        if (e.name === "NotFoundError" || e.name === "NotReadableError") try { return await navigator.mediaDevices.getUserMedia({ audio: AUDIO }); } catch (x) { }
        throw new Error(e.name === "NotAllowedError" ? "Falta el permiso de cámara y micrófono. Habilitalo en los ajustes y volvé a tocar." : "No pudimos abrir la cámara. Cerrá otras apps que la estén usando y probá de nuevo.");
    }
}
function mostrarme() {
    $("yo").srcObject = medios; $("yo").hidden = !medios?.getVideoTracks().length;
    $("yo").classList.toggle("espejo", frente === "user");
}
async function entrar(conCamara) {
    $("errorAntes").textContent = ""; $("entrarCam").disabled = $("entrarVer").disabled = true;
    try {
        medios?.getTracks().forEach((t) => t.stop());
        medios = conCamara ? await abrirMedios() : null;
        if (!auth.currentUser || sesionDe !== pase) { try { await signInWithCustomToken(auth, pase); sesionDe = pase; } catch (e) { throw new Error("Tu acceso venció. Volvé a entrar desde la app."); } }
        ice = (await api("ice")).iceServers;
        camara = conCamara; vivo = true; id = nuevoId();
        mostrarme();
        ["bMic", "bCam", "bGirar", "bPantalla"].forEach((b) => { $(b).hidden = !conCamara; });
        if (porCodigo) $("bPantalla").hidden = true;
        if (conCamara && !medios.getVideoTracks().length) { $("bCam").hidden = $("bGirar").hidden = true; }
        $("otro").muted = !conCamara; // la pantalla que solo mira arranca muda: el sonido sigue en el teléfono y no hay eco
        $("sonar").hidden = conCamara;
        $("nombre").textContent = datos.otro;
        ver("sala"); esperar(); botones(); await conectar();
        try { bloqueo = await navigator.wakeLock?.request("screen"); } catch (e) { }
    } catch (e) { if (vivo) { terminar("", "", false); ver("antes"); } $("errorAntes").textContent = e.message; }
    finally { $("entrarCam").disabled = $("entrarVer").disabled = false; }
}
function botones() {
    const m = medios?.getAudioTracks()[0], c = medios?.getVideoTracks()[0];
    $("bMic").textContent = m?.enabled === false ? "Activar micrófono" : "Silenciar"; $("bMic").setAttribute("aria-pressed", String(m?.enabled === false));
    $("bCam").textContent = c?.enabled === false ? "Prender cámara" : "Apagar cámara"; $("bCam").setAttribute("aria-pressed", String(c?.enabled === false));
    if (vivo && latido) presente().catch(() => { });
}

// ---------- sala ----------
// Las dos puntas se encuentran por Firestore: «gente» dice quién está (con un latido) y «senal» lleva los mensajes de conexión.
const LATIDO = 15000, AUSENTE = 50000;
const gentes = () => collection(db, "pv_sala", datos.sala, "gente"), senales = () => collection(db, "pv_sala", datos.sala, "senal");
const visto = new Map(); // id -> cuándo cambió por última vez, con el reloj de este aparato
const ficha = () => ({ rol: datos.rol, cam: camara, mic: !!medios?.getAudioTracks()[0]?.enabled, video: !!medios?.getVideoTracks()[0]?.enabled, visto: serverTimestamp() });
const presente = () => updateDoc(doc(gentes(), id), ficha()); // solo actualiza: si otra pantalla borró esta ficha, no la revive
const mandar = (para, m) => addDoc(senales(), { de: id, para, n: enviados++, m: JSON.stringify(m) }).catch((e) => console.warn("señal", e.code));
async function conectar() {
    const yo = id, sigo = () => vivo && id === yo;
    // Otra pantalla mía del mismo tipo deja el lugar: al ver borrada su ficha, sabe que entré acá.
    const antes = await getDocs(gentes());
    if (!sigo()) return;
    await Promise.all(antes.docs.filter((d) => d.data().rol === datos.rol && d.data().cam === camara).map((d) => deleteDoc(d.ref)));
    escuchas.push(onSnapshot(query(senales(), where("para", "==", yo)), (q) => {
        const l = q.docChanges().filter((c) => c.type === "added").map((c) => ({ ref: c.doc.ref, ...c.doc.data() })).sort((a, b) => a.n - b.n);
        l.forEach((s) => { turno = turno.then(() => (sigo() ? recibir({ de: s.de, ...JSON.parse(s.m) }) : null)).catch((x) => console.warn("señal", x)); deleteDoc(s.ref).catch(() => { }); });
    }, corte));
    await setDoc(doc(gentes(), yo), ficha());
    if (!sigo()) return;
    latido = setInterval(() => { if (ahora() > datos.vence) return terminar("¡Buen entrenamiento!", "La clase terminó.", false); presente().catch(() => { }); revisar(); }, LATIDO);
    escuchas.push(onSnapshot(gentes(), (q) => {
        if (!sigo()) return;
        q.docChanges().forEach((c) => { if (c.type === "removed") visto.delete(c.doc.id); else visto.set(c.doc.id, Date.now()); });
        if (!q.metadata.fromCache && !q.docs.some((d) => d.id === yo)) return terminar("Tu clase sigue en otra pantalla", "Entraste desde otro dispositivo. Si querés, podés volver a esta.", true);
        todos = q.docs.map((d) => ({ id: d.id, ...d.data() })); revisar();
    }, corte));
}
let todos = [];
function revisar() { // quien no da señales hace rato, ya no está
    gente = todos.filter((p) => p.id === id || Date.now() - (visto.get(p.id) ?? 0) < AUSENTE || puntas.get(p.id)?.pc.connectionState === "connected");
    const o = gente.find((p) => p.rol !== datos.rol && p.cam);
    $("aviso").textContent = !o ? "" : !o.video && !o.mic ? `${datos.otro} apagó su cámara y su micrófono` : !o.video ? `${datos.otro} apagó su cámara` : !o.mic ? `${datos.otro} está en silencio` : "";
    acomodar();
}
function corte(e) { console.warn("sala", e.code); if (vivo) terminar(ahora() > datos.vence ? "¡Buen entrenamiento!" : "Se cortó la clase", ahora() > datos.vence ? "La clase terminó." : "Volvé a entrar para seguir.", ahora() <= datos.vence); }
// Con quién se conecta esta pantalla: solo la otra persona, y solo si al menos una de las dos puntas tiene cámara.
function acomodar() {
    const quiero = gente.filter((p) => p.rol !== datos.rol && (p.cam || camara));
    quiero.forEach((p) => { const x = puntas.get(p.id); if (x) { clearTimeout(x.borrar); x.borrar = null; } else abrir(p); });
    puntas.forEach((x, k) => { if (!quiero.some((p) => p.id === k) && !x.borrar) x.borrar = setTimeout(() => cerrar(k), quiero.some((p) => p.cam) ? 0 : 6000); }); // puede ser un corte corto
    esperar();
}
function abrir(p) {
    const pc = new RTCPeerConnection({ iceServers: ice }), x = { pc, cam: p.cam, ofrezco: id > p.id, cola: [], borrar: null };
    puntas.set(p.id, x);
    pc.onicecandidate = (e) => { if (e.candidate) mandar(p.id, { ice: e.candidate }); };
    pc.ontrack = (e) => { if (!p.cam) return; x.flujo = e.streams[0] ?? x.flujo; if ($("otro").srcObject !== x.flujo) { $("otro").srcObject = x.flujo; reproducir(); } };
    pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") { afinar(pc); x.fallas = 0; }
        if (pc.connectionState === "failed" && x.ofrezco) { x.fallas = (x.fallas || 0) + 1; setTimeout(() => { if (puntas.get(p.id) === x) ofrecer(p.id, x, true); }, Math.min(8000, 1000 * x.fallas)); }
        esperar();
    };
    if (x.ofrezco) { ponerMedios(x); ofrecer(p.id, x); }
}
function ponerMedios(x) {
    if (medios) medios.getTracks().forEach((t) => x.pc.addTrack(t, medios));
    if (x.ofrezco && x.cam) ["audio", "video"].forEach((k) => { if (!medios?.getTracks().some((t) => t.kind === k)) x.pc.addTransceiver(k, { direction: "recvonly" }); });
}
async function ofrecer(para, x, reiniciar) {
    try { await x.pc.setLocalDescription(await x.pc.createOffer({ iceRestart: !!reiniciar })); mandar(para, { sdp: x.pc.localDescription }); }
    catch (e) { console.warn("oferta", e); }
}
async function recibir({ de, sdp, ice: cand }) {
    let x = puntas.get(de);
    if (!x) { const p = gente.find((g) => g.id === de && g.rol !== datos.rol); if (!p) return; abrir(p); x = puntas.get(de); }
    if (sdp) {
        await x.pc.setRemoteDescription(sdp);
        if (sdp.type === "offer") {
            if (!x.puse) { x.puse = true; ponerMedios(x); }
            await x.pc.setLocalDescription(await x.pc.createAnswer());
            mandar(de, { sdp: x.pc.localDescription });
        }
        for (const c of x.cola.splice(0)) await x.pc.addIceCandidate(c);
    } else if (cand) { if (x.pc.remoteDescription) await x.pc.addIceCandidate(cand); else x.cola.push(cand); }
}
function cerrar(k) { const x = puntas.get(k); if (!x) return; puntas.delete(k); clearTimeout(x.borrar); x.pc.close(); if (x.flujo && $("otro").srcObject === x.flujo) { $("otro").srcObject = null; const y = [...puntas.values()].find((z) => z.flujo); if (y) { $("otro").srcObject = y.flujo; reproducir(); } } esperar(); }
// Tope de datos: buena imagen sin comerse el plan de internet ni trabarse con señal floja.
function afinar(pc) {
    pc.getSenders().forEach((s) => { if (s.track?.kind !== "video") return; const p = s.getParameters(); if (!p.encodings?.length) return; p.encodings[0].maxBitrate = 1200000; s.setParameters(p).catch(() => { }); });
}
function reproducir() { $("otro").play().catch(() => { $("otro").muted = true; $("otro").play().catch(() => { }); $("sonar").hidden = false; }); }
function esperar() {
    const l = [...puntas.entries()].filter(([, x]) => x.cam), conectado = l.some(([, x]) => x.pc.connectionState === "connected");
    const esta = gente.some((p) => p.rol !== datos.rol && p.cam);
    $("espera").hidden = conectado;
    $("esperaTexto").textContent = esta ? "Conectando la imagen…" : datos.rol === "entrenador" ? `Esperando a ${datos.otro}. Entra solo cuando se conecte.` : "Tu profe todavía no entró. Quedate acá: la clase arranca sola.";
}
const irme = () => { if (vivo) deleteDoc(doc(gentes(), id)).catch(() => { }); };
function terminar(titulo, texto, volver) {
    irme();
    vivo = false; clearInterval(latido); latido = null; escuchas.splice(0).forEach((f) => f()); todos = []; visto.clear();
    [...puntas.keys()].forEach(cerrar); gente = [];
    medios?.getTracks().forEach((t) => t.stop()); medios = null; $("yo").srcObject = null;
    try { bloqueo?.release(); } catch (e) { }
    $("aviso").textContent = ""; $("hojaCodigo").hidden = true;
    $("finalTitulo").textContent = titulo; $("finalTexto").textContent = texto; $("volver").hidden = !volver; ver("final");
}

// ---------- botones ----------
$("formCodigo").onsubmit = async (e) => {
    e.preventDefault(); $("errorCodigo").textContent = "";
    const b = e.submitter ?? $("formCodigo").querySelector("button"); b.disabled = true;
    try { const r = await api("canjear", { codigo: $("codigo").value }); porCodigo = true; usarPase(r.pase); }
    catch (x) { $("errorCodigo").textContent = x.message; } finally { b.disabled = false; }
};
$("entrarCam").onclick = () => entrar(true);
$("entrarVer").onclick = () => entrar(false);
$("sonar").onclick = () => { $("otro").muted = false; $("otro").play().catch(() => { }); $("sonar").hidden = true; };
$("bMic").onclick = () => { const t = medios.getAudioTracks()[0]; if (t) t.enabled = !t.enabled; botones(); };
$("bCam").onclick = () => { const t = medios.getVideoTracks()[0]; if (t) t.enabled = !t.enabled; botones(); };
$("bGirar").onclick = async () => {
    const viejo = medios.getVideoTracks()[0]; if (!viejo) return;
    $("bGirar").disabled = true; frente = frente === "user" ? "environment" : "user";
    const encendida = viejo.enabled; viejo.stop(); // Android no abre las dos cámaras a la vez
    try {
        let t; try { t = (await navigator.mediaDevices.getUserMedia({ video: VIDEO() })).getVideoTracks()[0]; }
        catch (e) { frente = frente === "user" ? "environment" : "user"; t = (await navigator.mediaDevices.getUserMedia({ video: VIDEO() })).getVideoTracks()[0]; }
        t.enabled = encendida; medios.removeTrack(viejo); medios.addTrack(t);
        for (const x of puntas.values()) await x.pc.getSenders().find((s) => s.track === viejo || s.track?.kind === "video")?.replaceTrack(t);
        mostrarme();
    } catch (e) { $("aviso").textContent = "No pudimos cambiar de cámara."; }
    $("bGirar").disabled = false;
};
$("bPantalla").onclick = async () => {
    $("bPantalla").disabled = true;
    try { const r = await api("codigo"); $("hojaDir").textContent = (location.host + location.pathname).replace(/\/(index\.html)?$/, ""); $("hojaNum").textContent = `${r.codigo.slice(0, 3)} ${r.codigo.slice(3)}`; $("hojaCodigo").hidden = false; $("hojaCerrar").focus(); }
    catch (e) { $("aviso").textContent = e.message; } finally { $("bPantalla").disabled = false; }
};
$("hojaCerrar").onclick = () => { $("hojaCodigo").hidden = true; };
$("bSalir").onclick = () => { terminar("Saliste de la clase", "Si fue sin querer, podés volver a entrar.", true); avisarApp("salir"); };
$("volver").onclick = () => usarPase(pase);
setInterval(() => { if (!vivo) return; const s = Math.round((datos.fin - ahora()) / 1000); $("reloj").textContent = s > 0 ? `Quedan ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "Hora cumplida"; }, 1000);
document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && vivo) try { bloqueo = await navigator.wakeLock?.request("screen"); } catch (e) { } });

window.addEventListener("pagehide", irme);

const p = new URLSearchParams(location.hash.slice(1)).get("pase");
history.replaceState(null, "", location.pathname); // el pase no queda a la vista ni en el historial
if (p) usarPase(p); else ver("inicio");

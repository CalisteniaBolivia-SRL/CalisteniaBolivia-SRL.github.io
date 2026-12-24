import Foundation
import CoreLocation
import UIKit

/* Ubicación de la app (una sola para la página y para la jornada).
   Jornada: igual que la app de Android y la web. Supervisores cada 10 s si se mueven y cada 30 s quietos (más el recorrido
   del día en ub_rec), el resto cada 2 minutos. Sigue con el celular bloqueado (modo de fondo «location», con la marca azul de
   iOS arriba). Se corta al terminar la jornada en la página, a las 14 horas, al cambiar el día o al vencer la sesión.
   Escribe ub_vivo / py_ub_vivo por la API REST de Firestore con la sesión de Firebase de la persona (la misma de la web). */
class Ubicacion: NSObject, CLLocationManagerDelegate {
    static let compartida = Ubicacion()
    static let horasMax: TimeInterval = 14 * 3600
    static let referer = "https://calisteniabolivia-srl.github.io/"

    let lm = CLLocationManager()
    weak var pantalla: Pantalla?
    var cfg: [String: Any] = [:]
    var jornadaActiva = false
    var paginaSigue = false, paginaUna = false
    var ultPos: CLLocation?, ultEnviada: CLLocation?
    var ultEnvio: Date?
    var latido: Timer?
    var idToken: String?, idVence = Date.distantPast
    let cola = DispatchQueue(label: "envio")

    override init() {
        super.init()
        lm.delegate = self
        lm.desiredAccuracy = kCLLocationAccuracyBest
        lm.distanceFilter = kCLDistanceFilterNone
        lm.pausesLocationUpdatesAutomatically = false
        lm.activityType = .otherNavigation
    }

    /* ---------- permiso ---------- */
    func estadoPermiso() -> String {
        let s: CLAuthorizationStatus = lm.authorizationStatus
        switch s {
        case .authorizedAlways, .authorizedWhenInUse: return "granted"
        case .denied, .restricted: return "denied"
        default: return "prompt"
        }
    }
    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        pantalla?.js("window.__cmPermiso && window.__cmPermiso('\(estadoPermiso())');")
        if estadoPermiso() == "denied" { pantalla?.js("window.__cmPosError && window.__cmPosError(1);"); return }
        if jornadaActiva && m.authorizationStatus == .authorizedWhenInUse { m.requestAlwaysAuthorization() }
        actualizarEscucha()
    }

    /* ---------- pedidos de la página ---------- */
    func pedirUna() {
        if estadoPermiso() == "denied" { pantalla?.js("window.__cmPosError && window.__cmPosError(1);"); return }
        if let p = ultPos, Date().timeIntervalSince(p.timestamp) < 60 { aPagina(p) }
        paginaUna = true
        if lm.authorizationStatus == .notDetermined { lm.requestWhenInUseAuthorization() }
        actualizarEscucha()
    }
    func seguirParaPagina(_ si: Bool) {
        paginaSigue = si
        if si && lm.authorizationStatus == .notDetermined { lm.requestWhenInUseAuthorization() }
        actualizarEscucha()
    }
    func aPagina(_ p: CLLocation) {
        let vel = p.speed >= 0 ? String(p.speed) : "null"
        pantalla?.js("window.__cmPos && window.__cmPos({lat:\(p.coordinate.latitude),lon:\(p.coordinate.longitude),prec:\(max(0, p.horizontalAccuracy)),vel:\(vel),t:\(Int64(p.timestamp.timeIntervalSince1970 * 1000))});")
    }

    func actualizarEscucha() {
        let permiso = estadoPermiso() == "granted"
        lm.allowsBackgroundLocationUpdates = jornadaActiva && permiso
        lm.showsBackgroundLocationIndicator = jornadaActiva
        if permiso && (jornadaActiva || paginaSigue || paginaUna) { lm.startUpdatingLocation() } else { lm.stopUpdatingLocation() }
        // Si iOS cierra la app en plena jornada, un cambio de lugar grande la vuelve a abrir (necesita «Siempre»).
        if jornadaActiva && lm.authorizationStatus == .authorizedAlways { lm.startMonitoringSignificantLocationChanges() } else { lm.stopMonitoringSignificantLocationChanges() }
    }

    func locationManager(_ m: CLLocationManager, didUpdateLocations ls: [CLLocation]) {
        guard let l = ls.last, l.horizontalAccuracy >= 0 else { return }
        ultPos = l
        if paginaSigue || paginaUna { aPagina(l); paginaUna = false; if !paginaSigue && !jornadaActiva { actualizarEscucha() } }
        if jornadaActiva { revisar() }
    }
    func locationManager(_ m: CLLocationManager, didFailWithError e: Error) {
        if (e as? CLError)?.code == .denied { pantalla?.js("window.__cmPosError && window.__cmPosError(1);") }
    }

    /* ---------- jornada ---------- */
    func empezarJornada(configJSON: String) {
        guard let d = configJSON.data(using: .utf8), let c = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              (c["uid"] as? String ?? "") != "", (c["refresh"] as? String ?? "") != "" else { return }
        cfg = c
        UserDefaults.standard.set(configJSON, forKey: "jornada")
        if vencida() { terminarJornada(); return }
        let nueva = !jornadaActiva
        jornadaActiva = true
        if lm.authorizationStatus == .notDetermined { lm.requestWhenInUseAuthorization() }
        else if lm.authorizationStatus == .authorizedWhenInUse { lm.requestAlwaysAuthorization() }
        actualizarEscucha()
        if nueva {
            latido?.invalidate()
            latido = Timer.scheduledTimer(withTimeInterval: 10, repeats: true) { [weak self] _ in self?.revisar() }
        }
    }

    func retomarSiHabia() {
        guard let j = UserDefaults.standard.string(forKey: "jornada") else { return }
        empezarJornada(configJSON: j)
    }

    func terminarJornada() {
        if jornadaActiva, let p = ultPos { let c = cfg; cola.async { self.enviar(p, Date(), activo: false, cfg: c) } }
        jornadaActiva = false
        latido?.invalidate(); latido = nil
        UserDefaults.standard.removeObject(forKey: "jornada")
        actualizarEscucha()
        pantalla?.js("window.__cmActiva=false;")
    }

    var vivo: Bool { return (cfg["rol"] as? String) == "supervision" }
    var py: Bool { return (cfg["py"] as? Bool) == true }

    func vencida() -> Bool {
        let ahora = Date()
        guard let ini = Ubicacion.isoFecha(cfg["inicio"] as? String ?? "") else { return true }
        if ahora.timeIntervalSince(ini) > Ubicacion.horasMax { return true }
        if dia(ini) != dia(ahora) { return true }
        let vence = (cfg["vence"] as? NSNumber)?.doubleValue ?? 0
        return vence > 0 && ahora.timeIntervalSince1970 * 1000 > vence
    }

    func revisar() {
        guard jornadaActiva else { return }
        if vencida() { terminarJornada(); return }
        guard let p = ultPos else { return }
        let ahora = Date()
        var toca = false
        if ultEnviada == nil || ultEnvio == nil { toca = true }
        else {
            let pasado = ahora.timeIntervalSince(ultEnvio!)
            let cada: TimeInterval = vivo ? 30 : 120, minimo: TimeInterval = vivo ? 10 : 30, movio: CLLocationDistance = vivo ? 12 : 150
            if pasado >= cada { toca = true } else if pasado >= minimo && p.distance(from: ultEnviada!) >= movio { toca = true }
        }
        if !toca { return }
        ultEnviada = p; ultEnvio = ahora
        let c = cfg
        // Pide unos segundos extra a iOS para terminar el envío aunque el celular esté bloqueado.
        var tarea: UIBackgroundTaskIdentifier = .invalid
        tarea = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(tarea); tarea = .invalid }
        cola.async {
            self.enviar(p, ahora, activo: true, cfg: c)
            DispatchQueue.main.async { if tarea != .invalid { UIApplication.shared.endBackgroundTask(tarea); tarea = .invalid } }
        }
    }

    /* ---------- base de datos (corre en la cola de envío) ---------- */
    func token(_ c: [String: Any]) -> String? {
        if let t = idToken, Date() < idVence.addingTimeInterval(-60) { return t }
        let refresh = c["refresh"] as? String ?? "", key = c["apiKey"] as? String ?? ""
        let cuerpo = "grant_type=refresh_token&refresh_token=" + (refresh.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")
        guard let r = Ubicacion.http("POST", "https://securetoken.googleapis.com/v1/token?key=" + key, "application/x-www-form-urlencoded", cuerpo.data(using: .utf8), nil),
              let j = try? JSONSerialization.jsonObject(with: r) as? [String: Any], let t = j["id_token"] as? String else { return nil }
        idToken = t
        idVence = Date().addingTimeInterval(Double(j["expires_in"] as? String ?? "3600") ?? 3600)
        if let nuevo = j["refresh_token"] as? String, nuevo != refresh {
            DispatchQueue.main.async {
                self.cfg["refresh"] = nuevo
                if UserDefaults.standard.string(forKey: "jornada") != nil, let d = try? JSONSerialization.data(withJSONObject: self.cfg), let s = String(data: d, encoding: .utf8) {
                    UserDefaults.standard.set(s, forKey: "jornada")
                }
            }
        }
        return t
    }

    func base(_ c: [String: Any]) -> String { return "projects/" + (c["proyecto"] as? String ?? "centro-de-comando-a57cf") + "/databases/(default)/documents" }
    func col(_ n: String, _ c: [String: Any]) -> String { return ((c["py"] as? Bool) == true ? "py_" : "") + n }
    static func s(_ v: String) -> [String: Any] { return ["stringValue": v] }
    static func n(_ v: Double) -> [String: Any] { return ["doubleValue": v] }
    static func corto(_ v: Any?, _ max: Int) -> String { let t = v as? String ?? ""; return String(t.prefix(max)) }

    func enviar(_ l: CLLocation, _ t: Date, activo: Bool, cfg c: [String: Any]) {
        guard let tk = token(c) else { return }
        let uid = c["uid"] as? String ?? ""
        var f: [String: Any] = [
            "key_usuario": Ubicacion.s(uid),
            "nombre": Ubicacion.s(Ubicacion.corto(c["nombre"], 80)),
            "rol": Ubicacion.s(Ubicacion.corto(c["rol"] ?? "equipo", 30)),
            "rol_nombre": Ubicacion.s(Ubicacion.corto(c["rol_nombre"] ?? "Equipo", 40)),
            "lat": Ubicacion.n((l.coordinate.latitude * 100000).rounded() / 100000),
            "lon": Ubicacion.n((l.coordinate.longitude * 100000).rounded() / 100000),
            "fecha": Ubicacion.s(Ubicacion.iso(t)),
            "activo": ["booleanValue": activo],
            "inicio": Ubicacion.s(c["inicio"] as? String ?? ""),
            "acepto": Ubicacion.s(c["acepto"] as? String ?? ""),
            "modulo": Ubicacion.s("App Capitalcorp Equipo (iPhone)"),
            "modulo_fecha": Ubicacion.s(Ubicacion.iso(t))
        ]
        if l.horizontalAccuracy >= 0 { f["prec"] = ["integerValue": String(Int(l.horizontalAccuracy.rounded()))] }
        guard let cuerpo = try? JSONSerialization.data(withJSONObject: ["fields": f]) else { return }
        _ = Ubicacion.http("PATCH", "https://firestore.googleapis.com/v1/" + base(c) + "/" + col("ub_vivo", c) + "/" + uid, "application/json", cuerpo, tk)
        if activo && (c["rol"] as? String) == "supervision" { recorrido(l, t, tk, uid, c) }
    }

    /* Un punto más del recorrido del día (si la regla todavía no está publicada, falla sin cortar nada). */
    func recorrido(_ l: CLLocation, _ t: Date, _ tk: String, _ uid: String, _ c: [String: Any]) {
        let hoy = dia(t)
        var p: [String: Any] = [
            "a": Ubicacion.n((l.coordinate.latitude * 100000).rounded() / 100000),
            "o": Ubicacion.n((l.coordinate.longitude * 100000).rounded() / 100000),
            "t": ["integerValue": String(Int64(t.timeIntervalSince1970))]
        ]
        p["v"] = l.speed >= 0 ? ["integerValue": String(Int((l.speed * 3.6).rounded()))] : ["nullValue": NSNull()]
        let w: [String: Any] = [
            "update": ["name": base(c) + "/" + col("ub_rec", c) + "/" + uid + "_" + hoy,
                       "fields": ["key_usuario": Ubicacion.s(uid), "nombre": Ubicacion.s(Ubicacion.corto(c["nombre"], 80)), "dia": Ubicacion.s(hoy)]],
            "updateMask": ["fieldPaths": ["key_usuario", "nombre", "dia"]],
            "updateTransforms": [["fieldPath": "p", "appendMissingElements": ["values": [["mapValue": ["fields": p]]]]]]
        ]
        guard let cuerpo = try? JSONSerialization.data(withJSONObject: ["writes": [w]]) else { return }
        _ = Ubicacion.http("POST", "https://firestore.googleapis.com/v1/" + base(c) + ":commit", "application/json", cuerpo, tk)
    }

    /* ---------- fechas ---------- */
    func dia(_ d: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"
        f.timeZone = TimeZone(identifier: py ? "America/Asuncion" : "America/La_Paz"); return f.string(from: d)
    }
    static func iso(_ d: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"
        f.timeZone = TimeZone(identifier: "UTC"); return f.string(from: d)
    }
    static func isoFecha(_ v: String) -> Date? {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"
        f.timeZone = TimeZone(identifier: "UTC"); return f.date(from: v)
    }

    /* HTTP sincrónico (solo se llama desde la cola de envío). */
    static func http(_ metodo: String, _ url: String, _ tipo: String, _ cuerpo: Data?, _ token: String?) -> Data? {
        guard let u = URL(string: url) else { return nil }
        var r = URLRequest(url: u, timeoutInterval: 20)
        r.httpMethod = metodo
        r.setValue(tipo, forHTTPHeaderField: "Content-Type")
        r.setValue(referer, forHTTPHeaderField: "Referer")
        if let t = token { r.setValue("Bearer " + t, forHTTPHeaderField: "Authorization") }
        r.httpBody = cuerpo
        let sem = DispatchSemaphore(value: 0)
        var salida: Data?
        URLSession.shared.dataTask(with: r) { d, resp, _ in
            if let h = resp as? HTTPURLResponse, h.statusCode < 400 { salida = d ?? Data() }
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + 25)
        return salida
    }
}

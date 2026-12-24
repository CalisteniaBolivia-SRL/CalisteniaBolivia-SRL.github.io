import UIKit
import WebKit

/* El centro de mando en un WKWebView. Le agrega a la página:
   - window.CMApp (empezar/terminar/activa/version), igual que la app de Android, para la jornada con el celular bloqueado.
   - navigator.geolocation y navigator.permissions (ubicación) servidos por la app, así no pregunta dos veces. */
class Pantalla: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    static let inicio = URL(string: "https://calisteniabolivia-srl.github.io/dashboard/?app=equipo")!
    var web: WKWebView!

    static let puenteJS = """
    (function () {
      if (window.CMApp) return;
      var enviar = function (m) { try { window.webkit.messageHandlers.cmapp.postMessage(m); } catch (e) {} };
      window.__cmActiva = false;
      window.CMApp = {
        empezar: function (cfg) { enviar({ accion: "empezar", config: String(cfg || "") }); window.__cmActiva = true; return true; },
        terminar: function () { enviar({ accion: "terminar" }); window.__cmActiva = false; },
        activa: function () { return !!window.__cmActiva; },
        version: function () { return window.__cmVersion || "1"; }
      };
      /* Ubicación desde la app. */
      var oyentes = {}, prox = 1, unaVez = [], permiso = "prompt";
      window.__cmPermiso = function (p) { permiso = p; if (window.__cmPermObj) { window.__cmPermObj.state = p; if (window.__cmPermObj.onchange) try { window.__cmPermObj.onchange(); } catch (e) {} } };
      window.__cmPos = function (p) {
        var pos = { coords: { latitude: p.lat, longitude: p.lon, accuracy: p.prec, speed: p.vel, altitude: null, altitudeAccuracy: null, heading: null }, timestamp: p.t };
        var u = unaVez; unaVez = []; u.forEach(function (x) { clearTimeout(x.reloj); try { x.ok(pos); } catch (e) {} });
        Object.keys(oyentes).forEach(function (k) { try { oyentes[k].ok(pos); } catch (e) {} });
      };
      window.__cmPosError = function (codigo) {
        var err = { code: codigo, message: codigo === 1 ? "Permiso denegado" : "Sin ubicación", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
        var u = unaVez; unaVez = []; u.forEach(function (x) { clearTimeout(x.reloj); if (x.err) try { x.err(err); } catch (e) {} });
        Object.keys(oyentes).forEach(function (k) { if (oyentes[k].err) try { oyentes[k].err(err); } catch (e) {} });
      };
      var geo = {
        getCurrentPosition: function (ok, err, op) {
          var x = { ok: ok, err: err };
          var t = op && op.timeout > 0 && op.timeout < 600000 ? op.timeout : 30000;
          x.reloj = setTimeout(function () { unaVez = unaVez.filter(function (y) { return y !== x; }); if (err) err({ code: 3, message: "Tardó de más", TIMEOUT: 3 }); }, t);
          unaVez.push(x); enviar({ accion: "ubicar" });
        },
        watchPosition: function (ok, err) { var id = prox++; oyentes[id] = { ok: ok, err: err }; enviar({ accion: "seguir" }); return id; },
        clearWatch: function (id) { delete oyentes[id]; if (!Object.keys(oyentes).length) enviar({ accion: "dejar" }); }
      };
      try { Object.defineProperty(navigator, "geolocation", { value: geo, configurable: true }); } catch (e) {}
      var perms = navigator.permissions || {};
      var consultaOrig = perms.query ? perms.query.bind(perms) : null;
      var consulta = function (q) {
        if (q && q.name === "geolocation") { window.__cmPermObj = window.__cmPermObj || { state: permiso, onchange: null }; window.__cmPermObj.state = permiso; return Promise.resolve(window.__cmPermObj); }
        return consultaOrig ? consultaOrig(q) : Promise.reject(new Error("sin permisos"));
      };
      try { Object.defineProperty(navigator, "permissions", { value: { query: consulta }, configurable: true }); } catch (e) {}
    })();
    """

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let conf = WKWebViewConfiguration()
        conf.allowsInlineMediaPlayback = true
        conf.mediaTypesRequiringUserActionForPlayback = []
        conf.applicationNameForUserAgent = "CapitalcorpEquipo/" + Pantalla.version() + " Mobile/15E148"
        let uc = WKUserContentController()
        uc.addUserScript(WKUserScript(source: Pantalla.puenteJS, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        uc.add(DebilHandler(self), name: "cmapp")
        conf.userContentController = uc
        web = WKWebView(frame: view.bounds, configuration: conf)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.allowsBackForwardNavigationGestures = true
        web.navigationDelegate = self
        web.uiDelegate = self
        view.addSubview(web)
        Ubicacion.compartida.pantalla = self
        web.load(URLRequest(url: Pantalla.inicio))
    }

    static func version() -> String { return (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "1" }

    override var preferredStatusBarStyle: UIStatusBarStyle { return .lightContent }

    /* Mensajes de la página. */
    func userContentController(_ uc: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any], let accion = d["accion"] as? String else { return }
        let u = Ubicacion.compartida
        switch accion {
        case "empezar": u.empezarJornada(configJSON: d["config"] as? String ?? "")
        case "terminar": u.terminarJornada()
        case "ubicar": u.pedirUna()
        case "seguir": u.seguirParaPagina(true)
        case "dejar": u.seguirParaPagina(false)
        default: break
        }
    }

    func js(_ codigo: String) { DispatchQueue.main.async { self.web?.evaluateJavaScript(codigo, completionHandler: nil) } }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        js("window.__cmVersion='\(Pantalla.version())';window.__cmActiva=\(Ubicacion.compartida.jornadaActiva ? "true" : "false");")
        js("window.__cmPermiso && window.__cmPermiso('\(Ubicacion.compartida.estadoPermiso())');")
    }

    /* Navega adentro solo por el centro de mando; WhatsApp, Maps y otros sitios se abren en su app. */
    static func propio(_ u: URL?) -> Bool {
        guard let u = u, let h = u.host else { return u?.scheme == "about" || u?.scheme == "blob" || u?.scheme == "data" }
        return u.scheme == "https" && (h == "calisteniabolivia-srl.github.io" || h.hasSuffix(".firebaseapp.com") || h.hasSuffix(".web.app"))
    }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if Pantalla.propio(a.request.url) || a.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }
        if let u = a.request.url { UIApplication.shared.open(u) }
        decisionHandler(.cancel)
    }
    /* Ventanas nuevas (target=_blank): afuera si es otro sitio, adentro si es el centro de mando. */
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { if Pantalla.propio(u) { w.load(a.request) } else { UIApplication.shared.open(u) } }
        return nil
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: p, preferredStyle: .alert)
        a.addTextField { $0.text = d }
        a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
        present(a, animated: true)
    }
    @available(iOS 15.0, *)
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(o.host == "calisteniabolivia-srl.github.io" ? .grant : .deny)
    }
}

/* Evita que el WKUserContentController retenga la pantalla para siempre. */
class DebilHandler: NSObject, WKScriptMessageHandler {
    weak var destino: WKScriptMessageHandler?
    init(_ d: WKScriptMessageHandler) { destino = d }
    func userContentController(_ uc: WKUserContentController, didReceive m: WKScriptMessage) { destino?.userContentController(uc, didReceive: m) }
}

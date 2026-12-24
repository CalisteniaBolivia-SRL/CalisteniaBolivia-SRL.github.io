import UIKit

/* App «Capitalcorp Equipo» para iPhone: gemela de la de Android (app-equipo/). El centro de mando dentro de la app y la
   ubicación de la jornada con el celular bloqueado (Ubicacion.swift). */
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions opciones: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Si iOS reabrió la app por un cambio de lugar (o se cerró en plena jornada), la jornada sigue sola.
        Ubicacion.compartida.retomarSiHabia()
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = Pantalla()
        window?.backgroundColor = .black
        window?.makeKeyAndVisible()
        return true
    }
}

import SwiftUI
import Capacitor
import AuthenticationServices
import CryptoKit
import WebKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The TrancheSync web view, with the app's own native pieces added.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TrancheSyncPlugin())
    }
}

/// Native help for the TrancheSync site inside the app:
/// - Sign-in and linking (Apple, Google, Microsoft, QuickBooks, Xero) open in Apple's secure sign-in sheet,
///   because those services refuse to sign in inside an app's web view.
/// - Saving a file opens the share sheet (Save to Files, Mail, AirDrop and so on).
@objc(TrancheSyncPlugin)
public class TrancheSyncPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "TrancheSyncPlugin"
    public let jsName = "TrancheSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]
    private var authSession: ASWebAuthenticationSession?

    /// The sign-in sheet ends at this scheme (see APP_SCHEME on the server and "scheme" in apps/site.json).
    private var scheme: String {
        (Bundle.main.object(forInfoDictionaryKey: "TSSignInScheme") as? String) ?? "tranchesync"
    }

    // MARK: sign-in

    /// A link to /auth/<service>/start on the TrancheSync site opens the sign-in sheet instead of the web view.
    override public func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url,
              let server = bridge?.config.serverURL,
              url.scheme == "https", url.host == server.host,
              url.path.hasPrefix("/auth/"), url.path.hasSuffix("/start") else { return nil }
        DispatchQueue.main.async { self.signIn(start: url) }
        return true
    }

    private func signIn(start: URL) {
        guard authSession == nil else { return }
        // a secret that stays in the app: the server only sees its hash until the app finishes the sign-in
        let verifier = Self.randomToken()
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64URL
        guard var parts = URLComponents(url: start, resolvingAgainstBaseURL: false) else { return }
        parts.queryItems = (parts.queryItems ?? []).filter { $0.name != "app" && $0.name != "ch" }
            + [URLQueryItem(name: "app", value: "ios"), URLQueryItem(name: "ch", value: challenge)]
        guard let url = parts.url else { return }
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callback, error in
            DispatchQueue.main.async { self?.finish(callback: callback, error: error, verifier: verifier) }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = false
        authSession = session
        if !session.start() { authSession = nil }
    }

    private func finish(callback: URL?, error: Error?, verifier: String) {
        authSession = nil
        // closed by the person: leave the page as it is
        if let e = error as? ASWebAuthenticationSessionError, e.code == .canceledLogin { return }
        guard let server = bridge?.config.serverURL, let webView = bridge?.webView,
              var parts = URLComponents(url: server, resolvingAgainstBaseURL: false) else { return }
        let answer = callback.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
        parts.path = "/auth/app/finish"
        if let code = answer.first(where: { $0.name == "code" })?.value {
            parts.queryItems = [URLQueryItem(name: "code", value: code), URLQueryItem(name: "v", value: verifier)]
        } else {
            parts.queryItems = [URLQueryItem(name: "error", value: answer.first(where: { $0.name == "error" })?.value ?? "failed")]
        }
        guard let url = parts.url else { return }
        var request = URLRequest(url: url)
        // no web page can add this header to a link, so only the app can finish a sign-in
        request.setValue("1", forHTTPHeaderField: "X-TS-App")
        webView.load(request)
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    private static func randomToken() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return Data(bytes).base64URL
    }

    // MARK: saving files

    @objc func share(_ call: CAPPluginCall) {
        guard let base64 = call.getString("data"), let data = Data(base64Encoded: base64) else {
            call.reject("There is nothing to save.")
            return
        }
        let raw = call.getString("name") ?? "TrancheSync.txt"
        let name = raw.components(separatedBy: CharacterSet(charactersIn: "/\\:")).joined(separator: "-")
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let file = folder.appendingPathComponent(name.isEmpty ? "TrancheSync.txt" : name)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            call.reject("The file could not be saved.")
            return
        }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("The app is not ready."); return }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                try? FileManager.default.removeItem(at: folder)
                call.resolve(["status": completed ? "saved" : "cancelled"])
            }
            vc.present(sheet, animated: true)
        }
    }
}

private extension Data {
    var base64URL: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

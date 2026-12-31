// Shows a page the way the app does: same engine, same fonts, in a window off the screen that never takes the user's keyboard. Never part of the app.
// One look: build/snap <url> <out.png> [width height] [javascript to run first] ; prints page errors and whether the page scrolls.
// To drive: build/snap drive [width height] ; one JSON order a line comes in, one JSON answer a line goes out. tests/e2e/hand.mjs speaks it. The window ends when its input does.
// With BRIDGE=tests/bridge.js the page believes it is inside the app, and that file answers for it. With MAC=dark or light the Mac wears that, for a program that goes by it.
import AppKit
import WebKit

final class Window: NSWindow {
    override var isKeyWindow: Bool { true }  // the page then believes it is in front, so the keyboard works
    override func noResponder(for selector: Selector) {}  // these two and App: macOS beeps out loud at a key the page has no use for
    override func doCommand(by selector: Selector) {}
}
/// WebKit hands a key the page didn't use back to the app, which would look for a window in front, find none and beep. Our keys go straight to the page.
final class App: NSApplication {
    override func sendEvent(_ event: NSEvent) { if event.type != .keyDown && event.type != .keyUp { super.sendEvent(event) } }
}

/// WebKit asks macOS which mouse buttons are down, and that is the user's real mouse. While they pressed it, a release from here came without a `pointerup`, and the page waited for one for good (`handsOff()`).
extension NSEvent { @objc class var noButtons: Int { 0 } }

final class Snap: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
    let args = CommandLine.arguments, driven = CommandLine.arguments.dropFirst().first == "drive"
    var web: WKWebView!, window: NSWindow!, said: [String] = [], loaded: CheckedContinuation<Void, Error>?

    func run() {
        let at = driven ? 2 : 3, size = args.count > at + 1 ? NSSize(width: Double(args[at])!, height: Double(args[at + 1])!) : NSSize(width: 1280, height: 800)
        let setup = WKWebViewConfiguration()
        setup.preferences.tabFocusesLinks = true  // as in the app: Tab reaches buttons, whatever the Mac's keyboard settings say
        setup.websiteDataStore = .nonPersistent()  // nothing left over from the last look
        setup.userContentController.add(self, name: "say")
        first(setup.userContentController, """
            addEventListener('error', e => webkit.messageHandlers.say.postMessage('error: ' + (e.message || e.target?.src || e.target?.href)), true);
            addEventListener('unhandledrejection', e => webkit.messageHandlers.say.postMessage('rejected: ' + e.reason));
            for (const k of ['error', 'warn']) { const was = console[k]; console[k] = (...a) => { webkit.messageHandlers.say.postMessage(k + ': ' + a.join(' ')); was(...a); }; }
            """, everywhere: true)
        if let path = ProcessInfo.processInfo.environment["BRIDGE"], let fake = try? String(contentsOfFile: path, encoding: .utf8) {
            setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "homebase")
            if !driven { first(setup.userContentController, fake) }  // a driver sends it itself, after the clock it sets
        }
        web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: setup)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = (driven ? Window.self : NSWindow.self).init(contentRect: NSRect(origin: NSPoint(x: -4000, y: 0), size: size), styleMask: .borderless, backing: .buffered, defer: false)
        window.contentView = web
        if let mac = ProcessInfo.processInfo.environment["MAC"] { window.appearance = NSAppearance(named: mac == "dark" ? .darkAqua : .aqua) }
        window.orderBack(nil)
        window.makeFirstResponder(web)
        web.perform(NSSelectorFromString("_setWindowOcclusionDetectionEnabled:"), with: nil)  // off screen, but keep animating
        if driven { return listen() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 40) { print("timed out"); exit(1) }
        Task { @MainActor in
            do { try await look() } catch { print("no page:", error.localizedDescription); exit(1) }
        }
    }

    func first(_ page: WKUserContentController, _ script: String, everywhere: Bool = false) {
        page.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: !everywhere))
    }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) { said.append("\(message.body)") }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        if let ask = message.body as? [String: Any], ask["op"] as? String == "echo" { return (whole(["got": ask]), nil) }  // for a test: what the app gets of what the page sends
        let got = try? await web.callAsyncJavaScript("return window.fakeBridge(ask)", arguments: ["ask": message.body], in: nil, contentWorld: .page) as? [String: Any]
        return (whole(got ?? [:]), got?["error"] as? String)
    }
    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) { loaded?.resume(); loaded = nil }
    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { loaded?.resume(throwing: error); loaded = nil }

    @MainActor func open(_ url: String) async throws {
        try await withCheckedThrowingContinuation { loaded = $0; web.load(URLRequest(url: URL(string: url)!)) }
    }
    @MainActor func picture(_ path: String) async throws {
        let image = try await web.takeSnapshot(configuration: nil)
        try NSBitmapImageRep(data: image.tiffRepresentation!)!.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
    }

    /// What colour the page is at each of these places, as red, green and blue from 0 to 255.
    @MainActor func colours(_ places: [[Double]]) async throws -> [[Double]] {
        let image = NSBitmapImageRep(data: try await web.takeSnapshot(configuration: nil).tiffRepresentation!)!, scale = Double(image.pixelsWide) / web.frame.width
        return places.map { at in
            let c = image.colorAt(x: min(image.pixelsWide - 1, max(0, Int(at[0] * scale))), y: min(image.pixelsHigh - 1, max(0, Int(at[1] * scale))))!  // as the page names it: turned into another colour space it is another colour
            return [c.redComponent, c.greenComponent, c.blueComponent].map { $0 * 255 }
        }
    }

    @MainActor func look() async throws {
        try await open(args[1])
        try await Task.sleep(for: .seconds(1.6))
        if args.count > 5 {
            do { if let got = try await web.callAsyncJavaScript(args[5], arguments: [:], in: nil, contentWorld: .page) { print("js:", got) } } catch { said.append("error: the script failed: \(error)") }
            try await Task.sleep(for: .seconds(1.2))
        }
        let scrolls = try await web.evaluateJavaScript("(e => [e.scrollWidth > e.clientWidth, e.scrollHeight > e.clientHeight, e.scrollHeight].join())(document.querySelector('#page') ?? document.documentElement)")
        print("scrolls x,y,height:", scrolls)
        said.forEach { print($0) }
        try await picture(args[2])
        exit(said.contains { $0.hasPrefix("error") || $0.hasPrefix("rejected") } ? 2 : 0)
    }

    // ---------- driven ----------
    func listen() {
        Thread.detachNewThread {
            while let line = readLine() {
                guard let order = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else { continue }
                Task { @MainActor in
                    var answer: [String: Any] = ["id": order["id"]!]
                    do { answer["ok"] = try await self.obey(order) ?? NSNull() } catch { answer["error"] = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error.localizedDescription }
                    if !JSONSerialization.isValidJSONObject(answer) { answer = ["id": order["id"]!, "error": "that can’t be sent back"] }
                    FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: answer) + Data("\n".utf8))
                }
            }
            exit(0)
        }
    }

    @MainActor func obey(_ order: [String: Any]) async throws -> Any? {
        let text = order["text"] as? String ?? "", x = order["x"] as? Double ?? 0, y = order["y"] as? Double ?? 0, with = NSEvent.ModifierFlags(rawValue: UInt(order["with"] as? Int ?? 0))
        switch order["do"] as? String {
        case "first": first(web.configuration.userContentController, text)
        case "open": try await open(text)
        case "run": return try await web.callAsyncJavaScript(text, arguments: order["args"] as? [String: Any] ?? [:], in: nil, contentWorld: .page)
        case "move": mouse(.mouseMoved, x, y)
        case "click": mouse(.mouseMoved, x, y); for n in 1...(order["times"] as? Int ?? 1) { mouse(.leftMouseDown, x, y, n, with); mouse(.leftMouseUp, x, y, n, with) }  // twice is a double click, counted as macOS counts it
        case "down": mouse(.mouseMoved, x, y); mouse(.leftMouseDown, x, y, 1, with)
        case "drag": mouse(.leftMouseDragged, x, y, 1, with)
        case "up": mouse(.leftMouseUp, x, y, 1, with)
        case "right": mouse(.mouseMoved, x, y); mouse(.rightMouseDown, x, y); mouse(.rightMouseUp, x, y)
        case "type": for c in text { key(String(c), 0, []) }
        case "key": key(text, UInt16(order["code"] as? Int ?? 0), with)
        case "undo": window.perform(Selector(("undo:")), with: nil)  // what the app's Edit menu does with a ⌘Z that the page has no use for
        case "size": web.pageZoom = order["zoom"] as? Double ?? 1; window.setContentSize(NSSize(width: x, height: y))
        case "colours": return try await colours(order["at"] as? [[Double]] ?? [])
        case "picture": try await picture(text)
        case "said": defer { said = [] }; return said
        case "pids": return ["_webProcessIdentifier", "_gpuProcessIdentifier"].map { web.value(forKey: $0) ?? 0 }
        default: throw NSError(domain: "snap", code: 1, userInfo: [NSLocalizedDescriptionKey: "no such order"])
        }
        return nil
    }

    func mouse(_ type: NSEvent.EventType, _ x: Double, _ y: Double, _ nth: Int = 1, _ with: NSEvent.ModifierFlags = []) {
        let e = NSEvent.mouseEvent(with: type, location: NSPoint(x: x, y: web.frame.height - y), modifierFlags: with, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                   context: nil, eventNumber: 0, clickCount: type == .mouseMoved ? 0 : nth, pressure: 1)!
        switch type {
        case .leftMouseDown: web.mouseDown(with: e)
        case .leftMouseUp: web.mouseUp(with: e)
        case .rightMouseDown: web.rightMouseDown(with: e)
        case .rightMouseUp: web.rightMouseUp(with: e)
        default: web.perform(NSSelectorFromString("_simulateMouseMove:"), with: e)  // WebKit's own way for tests: a plain mouseMoved is ignored while the real pointer is elsewhere
        }
    }

    func key(_ text: String, _ code: UInt16, _ with: NSEvent.ModifierFlags) {
        NSApp.postEvent(NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, subtype: 0, data1: 0, data2: 0)!, atStart: false)  // these keys never pass through the app's own queue, and only an event there ends a step of undo: without one a single ⌘Z takes back everything ever typed
        let event = { (type: NSEvent.EventType) in
            NSEvent.keyEvent(with: type, location: .zero, modifierFlags: with, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: self.window.windowNumber, context: nil,
                             characters: text, charactersIgnoringModifiers: text, isARepeat: false, keyCode: code)!
        }
        if with == .command, text == "a" { web.perform(#selector(NSResponder.selectAll(_:)), with: nil) }  // the app's Edit menu does this
        else if with.contains(.command) { _ = web.performKeyEquivalent(with: event(.keyDown)) } else { web.keyDown(with: event(.keyDown)) }
        web.keyUp(with: event(.keyUp))
    }
}

@main struct Main {
    static let snap = Snap()
    static func main() {
        UserDefaults.standard.register(defaults: ["AppleShowScrollBars": "WhenScrolling"])  // as in the app: a page is as wide with a mouse plugged in as without one
        method_exchangeImplementations(class_getClassMethod(NSEvent.self, #selector(getter: NSEvent.pressedMouseButtons))!, class_getClassMethod(NSEvent.self, #selector(getter: NSEvent.noButtons))!)
        let app = App.shared
        app.setActivationPolicy(.accessory)
        DispatchQueue.main.async { snap.run() }
        app.run()
    }
}

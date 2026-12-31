// Fails when words on a page would look blurred. The Mac keeps some parts of a page as pictures of their own (layers) and lays them on the
// screen; one that lies between two pixels, or is stretched, smears its words. build/snap can't show that, because it paints the page flat.
// build/sharp <address of the demo> <1|2: pixels to a point> <how large everything is drawn, 1 to 1.75> <page …> ; opens each page, points at what is on its picture, and reads the layers.
import AppKit
import WebKit

final class Window: NSWindow { override var isKeyWindow: Bool { true } }  // the page then answers the pointer

final class Sharp: NSObject, WKNavigationDelegate {
    let args = CommandLine.arguments, scale = Double(CommandLine.arguments[2])!, zoom = Double(CommandLine.arguments[3])!, size = NSSize(width: 1320 * Double(CommandLine.arguments[3])!, height: 860 * Double(CommandLine.arguments[3])!)
    var web: WKWebView!, window: Window!, told: Set<String> = [], read = 0

    func run() {
        let setup = WKWebViewConfiguration()
        setup.websiteDataStore = .nonPersistent()
        web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: setup)
        web.navigationDelegate = self
        web.pageZoom = zoom
        window = Window(contentRect: NSRect(origin: NSPoint(x: -4000, y: 0), size: size), styleMask: .borderless, backing: .buffered, defer: false)
        window.contentView = web
        window.orderBack(nil)
        window.makeFirstResponder(web)
        NotificationCenter.default.post(name: NSWindow.didBecomeKeyNotification, object: window)
        web.perform(NSSelectorFromString("_setWindowOcclusionDetectionEnabled:"), with: nil)  // off screen, but keep animating
        let set = NSSelectorFromString("_setOverrideDeviceScaleFactor:")  // as on a laptop (2) or on a plain monitor (1), whatever is plugged in
        unsafeBitCast(web.method(for: set), to: (@convention(c) (AnyObject, Selector, CGFloat) -> Void).self)(web, set, scale)
        web.load(URLRequest(url: URL(string: args[1])!))
    }

    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { print("no page:", error.localizedDescription); exit(1) }
    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            do { try await all() } catch { print("✗ the check stopped: \(error)"); exit(1) }
            if read == 0 { print("✗ no layer with words was found, so this proved nothing"); exit(1) }
            exit(told.isEmpty ? 0 : 1)
        }
    }

    @MainActor private func js(_ script: String, _ arguments: [String: Any] = [:]) async throws -> Any? { try await web.callAsyncJavaScript(script, arguments: arguments, in: nil, contentWorld: .page) }

    @MainActor private func all() async throws {
        _ = try await js("const a = await import('/js/app.js'); while (!a.state.settings || !document.querySelector('.tile')) await new Promise(r => setTimeout(r, 50))")
        for page in args[4...] {
            let parts = page.split(separator: " ").map(String.init), before = told.count
            _ = try await js("const a = await import('/js/app.js'); Object.assign(a.state.settings, {scene, light: 'night', list}); a.dress(); await a.go(id); await new Promise(r => setTimeout(r, 700))", ["id": parts[0], "scene": parts.count > 1 ? parts[1] : "lake", "list": parts.count > 2 ? parts[2] : "beside"])
            try await look(page)
            // Pointing at something can move it, and then whatever lies over it gets a layer of its own.
            let spots = try await js("""
                return [...document.querySelectorAll('.picture button, .sky button, .board button, .tag')].map(b => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })
                  .filter(([x, y]) => x > 0 && y > 0 && x < innerWidth && y < innerHeight).slice(0, 24);
                """) as! [[Double]]
            for spot in spots {
                let move = NSEvent.mouseEvent(with: .mouseMoved, location: NSPoint(x: spot[0] * zoom, y: size.height - spot[1] * zoom), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 0, pressure: 0)!
                web.perform(NSSelectorFromString("_simulateMouseMove:"), with: move)
                try await Task.sleep(for: .seconds(0.15))
                try await look(page)
            }
            print("\(told.count == before ? "✓" : "✗") sharp: \(page), \(args[2])x, drawn at \(zoom)")
        }
    }

    /// Every layer that holds words must have a picture as fine as the screen, and lie on whole pixels.
    @MainActor private func look(_ page: String) async throws {
        var found: [(name: String, at: CGRect, why: String?)] = []
        func walk(_ layer: CALayer) {
            if layer.isHidden { return }
            if layer.contents != nil, let name = layer.name {
                let now = layer.presentation() ?? layer, at = now.convert(now.bounds, to: web.layer!)
                let off = [at.minX * scale, at.minY * scale].map { abs($0 - $0.rounded()) }.max()!
                let stretched = [at.width / now.bounds.width, at.height / now.bounds.height].contains { abs($0 * scale - now.contentsScale) > 0.01 }
                let blurred = (layer.filters as? [NSObject] ?? []).contains { "\($0)".lowercased().contains("blur") }
                found.append((name, at, blurred ? "blurred" : stretched ? "stretched" : off > 0.02 ? String(format: "%.2f of a pixel off", off) : nil))
            }
            layer.sublayers?.forEach(walk)
        }
        walk(web.layer!)
        // A layer is named after its element, by tag and class. Of several alike, it is the one that stands there.
        let words = try await js("""
            return layers.map(([name, x, y]) => {
              const [, tag, cls] = name.match(/ ([A-Za-z0-9]+) 0x[0-9a-f]+(?:.*? class='([^']*)')?/) ?? [];
              if (!tag) return '';
              const far = e => { const r = e.getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y); };
              const [e] = [...document.querySelectorAll(tag)].filter(e => (e.getAttribute('class') ?? '').trim() === (cls ?? '').trim()).sort((a, b) => far(a) - far(b));
              return (e?.innerText?.trim() || e?.dataset.tip || '').split('\\n')[0];
            });
            """, ["layers": found.map { [$0.name, $0.at.midX / zoom, $0.at.midY / zoom] }]) as! [String]
        for ((_, _, why), word) in zip(found, words) where !word.isEmpty {
            read += 1
            if let why, told.insert("\(page) \(word)").inserted { print("  \(page), \(args[2])x: “\(word)” is \(why)") }
        }
    }
}

UserDefaults.standard.register(defaults: ["AppleShowScrollBars": "WhenScrolling"])  // as in the app: a page is as wide with a mouse plugged in as without one
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let sharp = Sharp()
DispatchQueue.main.async { sharp.run() }
DispatchQueue.main.asyncAfter(deadline: .now() + 100) { print("✗ the check timed out"); exit(1) }
app.run()

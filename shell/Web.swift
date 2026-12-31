// What pages may do: talk to the app, open links, pop up, download, pick files.
import AppKit
import WebKit

extension Shell: WKScriptMessageHandlerWithReply {
    /// Every request answers with an object. A failure is {error: "<sentence>"}; the promise in the page never rejects.
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        // Only Homebase's own page, never a frame inside it or another program's page.
        let from = message.frameInfo.securityOrigin
        guard message.webView === home, message.frameInfo.isMainFrame, "\(from.`protocol`)://\(from.host):\(from.port)" == Server.origin,
              let ask = message.body as? [String: Any], let op = ask["op"] as? String else { return (whole(["error": "Homebase doesn’t answer that page"]), nil) }
        do { return (whole(try await answer(op, ask)), nil) } catch { return (whole(["error": error.localizedDescription]), nil) }
    }

    private func answer(_ op: String, _ ask: [String: Any]) async throws -> [String: Any] {
        func text(_ key: String) throws -> String { try ask[key] as? String ?? { throw Refusal("The page left out \(key)") }() }
        if Server.demo, op.hasPrefix("event.") || op.hasPrefix("calendar.") {
            guard op.hasSuffix(".status") else { throw Refusal("The demo leaves your calendar alone") }
            return ["access": "ask", "calendars": []]
        }
        switch op {
        case "rail": list(ask["names"] as? [String] ?? [])
        case "title":
            window.title = try text("text") + (Server.demo ? " (demo)" : "")  // in the Window menu and Mission Control
            moves = false  // another page comes, and only Home says `list` after this
        case "list": (moves, mover.title) = (true, try text("text"))
        case "look":
            dress(ask["dark"] as? Bool == true, try text("bg"))
            return ["mac": NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? "dark" : "light"]
        case "window.grab": grab(clicks: ask["clicks"] as? Int ?? 1)
        case "app.reopen": try reopen()
        case "chord":
            if let to = ask["to"] as? String { try quick.listen(to: Chord(rawValue: to) ?? { throw Refusal("Homebase doesn’t know that shortcut") }()) }
            return ["chord": quick.chord.rawValue]
        case "tab.show":
            guard let url = URL(string: try text("url")), url.scheme == "http", url.host == "127.0.0.1", url.port != Server.port else { throw Refusal("Homebase only opens pages on this Mac") }
            guard await show(try text("id"), url, link: ask["link"] as? Bool == true) else { throw Refusal("not running") }
        case "tab.hide": hide()
        case "tab.over": over(ask["on"] as? Bool == true)
        case "calendar.status": return try await calendar.status()
        case "calendar.ask": return try await calendar.ask()
        case "calendar.events": return try await calendar.events(from: try text("from"), to: try text("to"))
        case "event.add": return try await calendar.add(title: try text("title"), start: try text("start"), end: try text("end"), repeats: ask["repeat"] as? String, calendar: ask["calendar"] as? String)
        case "event.undo": return try await calendar.undo(ids: ask["ids"] as? [String] ?? [])
        case "event.shift": return try await calendar.shift(ids: ask["ids"] as? [String] ?? [], minutes: ask["minutes"] as? Int ?? 0)
        default: throw Refusal("This Homebase app doesn’t know “\(op)”. Rebuild it.")
        }
        return [:]
    }
}

extension Shell: WKNavigationDelegate {
    func origin(_ url: URL?) -> String { "\(url?.scheme ?? "")://\(url?.host ?? ""):\(url?.port ?? 0)" }
    /// The address a web view belongs to. Its main frame never leaves it.
    private func base(_ web: WKWebView) -> String { web === home ? Server.origin : popups[web]?.base ?? origin(tab(web)?.url) }
    private func tab(_ web: WKWebView) -> Tab? { tabs.values.first { $0.web === web } }

    /// Links that leave the app: the web and mail.
    private func outside(_ url: URL) {
        if ["http", "https", "mailto"].contains(url.scheme) { NSWorkspace.shared.open(url) }
    }

    func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if action.shouldPerformDownload { return .download }
        if ["about", "blob", "data"].contains(url.scheme) { return .allow }
        if origin(url) == base(web) { return .allow }
        if let frame = action.targetFrame, !frame.isMainFrame { return .cancel }  // a frame from elsewhere
        if web.url == nil, let tab = tab(web), url == tab.url { return .allow }
        if action.navigationType == .linkActivated { outside(url) }
        return .cancel
    }

    func webView(_ web: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let kept = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.hasPrefix("attachment") ?? false
        return kept || !response.canShowMIMEType ? .download : .allow
    }

    func webView(_ web: WKWebView, didCommit navigation: WKNavigation!) { tab(web)?.loaded(true) }  // its words are coming. The last picture on it can take seconds more
    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
        tab(web)?.web.setValue(true, forKey: "drawsBackground")
        popups[web]?.window.title = web.title ?? ""
    }
    /// Only when nothing came. A page that breaks off midway stays as far as it got: put away and asked for again, it would come and go without end.
    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { gone(web, error) }
    private func gone(_ web: WKWebView, _ error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled, let (id, tab) = tabs.first(where: { $0.value.web === web }) else { return }
        let asked = !tab.waiting.isEmpty
        guard asked || (error as NSError).domain == NSURLErrorDomain else { return }  // whoever waits for it hears of every end, such as a port that WebKit won't open
        tab.loaded(false)
        web.isHidden = true
        if !asked, front == id { tell("homebase:go", id) }  // it went away on a reload: our page says so and offers Try again
    }

    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { web.reload() }
    func webView(_ web: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ web: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
}

extension Shell: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename name: String) async -> URL? {
        let folder = FileManager.default.homeDirectoryForCurrentUser.appending(path: "Downloads"), plain = (name as NSString).lastPathComponent as NSString
        var to = folder.appending(path: plain as String), n = 2
        while FileManager.default.fileExists(atPath: to.path) {  // WebKit refuses a name that is taken
            to = folder.appending(path: "\(plain.deletingPathExtension) \(n)" + (plain.pathExtension.isEmpty ? "" : ".\(plain.pathExtension)"))
            n += 1
        }
        return to
    }
}

extension Shell: WKUIDelegate {
    /// A pop-up to a page's own address opens as a small window. Anything else goes to the browser.
    func webView(_ web: WKWebView, createWebViewWith setup: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        guard origin(url) == base(web), web !== home else { outside(url); return nil }
        let size = NSSize(width: (windowFeatures.width?.doubleValue ?? 480) * web.pageZoom, height: (windowFeatures.height?.doubleValue ?? 640) * web.pageZoom)
        let small = Quiet(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        let page = self.web(setup, frame: NSRect(origin: .zero, size: size))
        small.isReleasedWhenClosed = false
        small.delegate = self
        small.appearance = window.appearance
        small.contentView = page
        small.setFrameOrigin(NSPoint(x: window.frame.midX - size.width / 2, y: window.frame.midY - size.height / 2))
        small.makeKeyAndOrderFront(nil)
        popups[page] = (small, base(web))
        return page
    }

    func webViewDidClose(_ web: WKWebView) { popups[web]?.window.close() }

    func webView(_ web: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        return await panel.beginSheetModal(for: web.window ?? window) == .OK ? panel.urls : nil
    }

    private func ask(_ web: WKWebView, _ text: String, _ buttons: [String]) async -> Bool {
        let alert = NSAlert()
        alert.messageText = text
        buttons.forEach { alert.addButton(withTitle: $0) }
        return await alert.beginSheetModal(for: web.window ?? window) == .alertFirstButtonReturn
    }
    func webView(_ web: WKWebView, runJavaScriptAlertPanelWithMessage text: String, initiatedByFrame frame: WKFrameInfo) async { _ = await ask(web, text, ["OK"]) }
    func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage text: String, initiatedByFrame frame: WKFrameInfo) async -> Bool { await ask(web, text, ["OK", "Cancel"]) }
}

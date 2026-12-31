// The window: Homebase's own page, and over it one web view for each of the user's other local pages.
import AppKit
import WebKit

/// The page of another program on this Mac. It stays alive once opened, so its state survives switching.
final class Tab {
    let web: Page, url: URL
    var ready = false
    var own: URL?  // where page.json says it opens. None while only a link has opened it, as one ticket on the board
    var start: WKBackForwardListItem?  // where it was first opened. None while that is still on its way
    var waiting: [CheckedContinuation<Bool, Never>] = []
    init(_ web: Page, _ url: URL) { (self.web, self.url) = (web, url) }

    func loaded(_ ok: Bool) {
        if ok { start = start ?? web.backForwardList.currentItem }
        ready = ok
        waiting.forEach { $0.resume(returning: ok) }
        waiting = []
    }
}

final class Page: WKWebView {
    /// A click counts while another app is in front too, as on a Mac app's own buttons. True for Homebase's own page. Other programs' pages leave that click out: the board drags cards.
    var first = false
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { first }
}

/// Every window of the app. macOS beeps at a key that nothing takes, and in a page that is most of them.
class Quiet: NSWindow {
    override func noResponder(for selector: Selector) {}
    override func doCommand(by selector: Selector) {}
}

/// The top strip. A web view under the title bar takes every press there, so macOS finds no title bar to move the window by. This lies over it.
final class Strip: NSView {
    let press: (NSEvent) -> Void
    init(_ press: @escaping (NSEvent) -> Void) { self.press = press; super.init(frame: .zero) }
    required init?(coder: NSCoder) { nil }
    override var mouseDownCanMoveWindow: Bool { false }  // mouseDown does it, so a double-click counts too
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { press(event) }
}

@MainActor final class Shell: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation {
    static let rail: CGFloat = 80, top: CGFloat = 28  // as --rail in tokens.css; the strip that always moves the window
    let window = Quiet(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    let server = Server(), calendar = Calendar()
    var home: Page!, quick: Quick!
    var tabs: [String: Tab] = [:], front: String?
    private lazy var strip = Strip { [weak self] in self?.grab(clicks: $0.clickCount) }
    private let born = Date()
    private var press: NSEvent?  // the button that is held down now
    private var test: SelfTest?, dark: NSKeyValueObservation?
    private var empty = true  // Homebase itself is not on the page yet
    private var covering = false  // quick add stands over an outside page
    var popups: [WKWebView: (window: NSWindow, base: String)] = [:]  // a pop-up may go where the page that opened it may
    /// View's line for the list on Home. Home names it, by what it does now, and it is grey on every other page.
    var mover = NSMenuItem(), moves = false
    private let pages = NSMenu(title: "View"), trouble = NSTextField(wrappingLabelWithString: ""), again = NSButton(title: "Try again", target: nil, action: nil)

    func applicationDidFinishLaunching(_ note: Notification) {
        // The same app at the same place, so a demo from build/ doesn't count.
        if !Server.demo, let other = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "").first(where: { $0 != .current && $0.bundleURL?.path == Bundle.main.bundlePath && kill($0.processIdentifier, 0) == 0 }) {
            other.activate()
            exit(0)
        }
        server.start(answered)  // before the window is made: Python needs a fifth of a second
        window.title = Server.demo ? "Homebase demo" : "Homebase"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = Server.demo ? .visible : .hidden
        window.contentMinSize = NSSize(width: 1280, height: 800)
        window.isReleasedWhenClosed = false
        window.center()
        dress(UserDefaults.standard.bool(forKey: "dark"), UserDefaults.standard.string(forKey: "bg") ?? "#e9edef")  // as it was left, so nothing flashes
        place(window.title)

        let setup = WKWebViewConfiguration()
        setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "homebase")
        home = web(setup)
        home.first = true
        home.loadHTMLString("", baseURL: URL(string: Server.origin))  // so WebKit starts its page process while Python starts
        home.setValue(false, forKey: "drawsBackground")  // so quick add can float over an outside page
        window.contentView!.addSubview(strip)
        window.delegate = self
        fill(home, all: true)
        fit()
        strip.frame = NSRect(x: 0, y: home.frame.height - Shell.top, width: home.frame.width, height: Shell.top)
        strip.autoresizingMask = [.width, .minYMargin]
        strip.nextResponder = home  // scrolling and a right-click there still reach the page
        NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .leftMouseUp]) { [weak self] event in
            self?.press = event.type == .leftMouseDown ? event : nil
            return event
        }
        quick = Quick(home)
        message()
        menus()
        if SelfTest.on { test = SelfTest(self) } else { window.makeKeyAndOrderFront(nil) }
        window.makeFirstResponder(home)  // so the page knows from the start that somebody is there
        if test == nil { NSApp.activate() }

        calendar.onChange = { [weak self] in self?.tell("homebase:events") }
        dark = NSApp.observe(\.effectiveAppearance) { _, _ in DispatchQueue.main.async { self.tell("homebase:look") } }  // the Mac's, because only the window wears Homebase's
        // A sleeping Mac hears of no change, and a new day is none, so both ask again.
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(ask(_:)), name: NSWorkspace.didWakeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(ask(_:)), name: .NSCalendarDayChanged, object: nil)
    }

    @objc func serve() {
        trouble.superview?.isHidden = true
        server.start(answered)
    }
    private func answered(_ why: String?) {
        home.isHidden = why != nil
        trouble.superview?.isHidden = why == nil
        trouble.stringValue = why ?? ""
        if why == nil, empty { empty = false; home.load(URLRequest(url: URL(string: Server.origin)!)) }  // a restart after a crash changes nothing on the screen
    }

    // MARK: updates

    /// Loads our page again, with a new server first when that has changed, or a tab that is new would not come. What stands in front of it loads again too.
    @objc func reload() {
        if facing !== home { facing.reload() }
        guard server.changed() else { afresh(); return }
        var due = true
        server.renew { [self] why in
            answered(why)
            if why == nil, due { due = false; afresh() }  // only now, not after a crash some day
        }
    }
    /// It cuts off the answers our page still waits for, so the page hears of it first.
    private func afresh() {
        tell("homebase:leaving")
        home.reload()
    }

    /// Ends the app and opens the one on the disk.
    func reopen() throws {
        let with = CommandLine.arguments.dropFirst()
        try Shell.after(getpid(), run: ["/usr/bin/open", "-n", Bundle.main.bundlePath] + (with.isEmpty ? [] : ["--args"] + with))
        NSApp.terminate(nil)
    }
    /// Runs a command once a program is gone.
    static func after(_ pid: pid_t, run command: [String]) throws {
        let shell = Process()
        shell.executableURL = URL(fileURLWithPath: "/bin/sh")
        shell.arguments = ["-c", "while kill -0 $0 2> /dev/null; do sleep .1; done; exec \"$@\"", "\(pid)"] + command
        try shell.run()
    }

    /// Puts the window where the user left it, and from now on remembers where they leave it. macOS alone would open it on the display that has the
    /// keyboard, so while the display it was left on is there, the window goes back by hand. Else it stays as macOS made it fit.
    func place(_ name: String) {
        let left = (UserDefaults.standard.string(forKey: "NSWindow Frame \(name)") ?? "").split(separator: " ").compactMap { Double($0) }  // read first: the next line can write it anew
        window.setFrameAutosaveName(name)
        guard left.count >= 8 else { return }  // the window, then the part of that display that was free for windows
        let was = NSRect(x: left[0], y: left[1], width: left[2], height: left[3]), room = NSRect(x: left[4], y: left[5], width: left[6], height: left[7])
        if NSScreen.screens.contains(where: { $0.visibleFrame == room || $0.frame.contains(was) }) { window.setFrame(was, display: false) }
    }

    /// The page's light or dark and its background, for the window around it and for the user's other pages.
    func dress(_ dark: Bool, _ bg: String) {
        window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        if let board = tabs["board"] {  // the others ask the Mac; the board only does when it loads
            board.web.callAsyncJavaScript("document.documentElement.classList.toggle('dark', dark)", arguments: ["dark": dark], in: nil, in: .page)
        }
        guard let colour = NSColor(hex: bg) else { return }
        window.backgroundColor = colour
        UserDefaults.standard.set(dark, forKey: "dark")
        UserDefaults.standard.set(bg, forKey: "bg")
    }

    func applicationWillTerminate(_ note: Notification) { server.stop() }
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool { come(); return true }
    /// A command needs the window, also after it was put away.
    private func come() {
        if !SelfTest.on { NSApp.activate() }  // from the Dock's menu another app is in front
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
    }
    func applicationDidBecomeActive(_ note: Notification) {
        if home != nil, !window.isVisible, !window.isMiniaturized, popups.isEmpty { come() }  // after ⌘Tab, as after a click in the Dock
        if home != nil, let mine = Bundle.main.executablePath, Server.written(mine) > born { tell("homebase:updated") }  // the page offers to open the new one
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard sender == window else { return true }
        for page in [home!] + tabs.values.map(\.web) { page.pauseAllMediaPlayback() }
        window.orderOut(nil)  // it is meant to stay open all day: closing puts it away, Quit ends it
        return false
    }

    func windowWillClose(_ note: Notification) {
        popups = popups.filter { $0.value.window != note.object as? NSWindow }
    }

    // MARK: web views

    func web(_ setup: WKWebViewConfiguration = WKWebViewConfiguration(), frame: NSRect = .zero) -> Page {
        setup.preferences.isElementFullscreenEnabled = true
        setup.preferences.javaScriptCanOpenWindowsAutomatically = false  // links leave the app only on a click
        setup.preferences.tabFocusesLinks = true  // or Tab skips every button, unless Keyboard navigation is on in System Settings
        let web = Page(frame: frame, configuration: setup)
        web.pageZoom = home?.pageZoom ?? 1
        web.navigationDelegate = self
        web.uiDelegate = self
        if Server.demo { web.perform(NSSelectorFromString("_setWindowOcclusionDetectionEnabled:"), with: nil) }  // keep drawing while covered, for screenshots
        return web
    }

    private func fill(_ view: NSView, all: Bool) {
        let content = window.contentView!
        view.frame = all ? content.bounds : beside
        view.autoresizingMask = [.width, .height]
        content.addSubview(view, positioned: .below, relativeTo: strip)
    }

    /// Where the user's other pages lie: beside the rail, which our page draws, and under the strip.
    private var beside: NSRect {
        let all = window.contentView!.bounds, rail = Shell.rail * home.pageZoom
        return NSRect(x: rail, y: 0, width: all.width - rail, height: all.height - Shell.top)
    }

    /// How much larger everything can be drawn here. A page never gets less than 1280 × 800, because Home stops fitting below that.
    private var sizes: [Double] {
        let room = window.contentView!.bounds
        return [1, 1.1, 1.25, 1.5, 1.75].filter { $0 == 1 || room.width >= 1280 * $0 && room.height >= 800 * $0 }
    }
    /// Draws every page at the size the user picked, or the nearest below it that fits this window. Until then it is 1.25.
    private func fit() {
        let wanted = UserDefaults.standard.object(forKey: "zoom") as? Double ?? 1.25, zoom = sizes.last { $0 <= wanted } ?? 1
        guard zoom != home.pageZoom else { return }
        home.pageZoom = zoom
        for tab in tabs.values { (tab.web.pageZoom, tab.web.frame) = (zoom, beside) }
    }
    func windowDidResize(_ note: Notification) { if note.object as? NSWindow == window { fit() } }
    private var larger: Double? { sizes.first { $0 > home.pageZoom } }
    private func pick(_ zoom: Double) {
        guard zoom != home.pageZoom else { return }  // or ⌘0 in a small window would take away what was picked for a large one
        UserDefaults.standard.set(zoom, forKey: "zoom")
        fit()
    }
    @objc func actualSize() { pick(1) }
    @objc func zoomIn() { if let larger { pick(larger) } }
    @objc func zoomOut() { pick(sizes.last { $0 < home.pageZoom } ?? 1) }

    /// A press on the strip, or on an empty place our page names: a drag moves the window, a double-click does what System Settings says for title bars.
    func grab(clicks: Int) {
        guard clicks == 2 else { if let press { window.performDrag(with: press) }; return }
        switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
        case "None": break
        case "Minimize": window.performMiniaturize(nil)
        default: window.performZoom(nil)  // "Fill" too: this window has no largest size, so zoomed it fills the screen
        }
    }

    /// Puts one of the user's own programs over the page area. One that is open stays as it was left, unless a `link` names a place in it. Answers false when nothing answers there, and then shows nothing.
    func show(_ id: String, _ url: URL, link: Bool) async -> Bool {
        let there = front == id  // chosen again while it is in front, it stays as it is, and so does what ⌘[ goes back through
        if let old = tabs[id], origin(old.url) != origin(url) || !link && old.own != nil && old.own != url { old.web.removeFromSuperview(); tabs[id] = nil }  // page.json names another program now, or another place in it
        front = id
        let setup = WKWebViewConfiguration()
        if id == "board" {  // it keeps the first theme it ever saw; here it follows Homebase
            let follow = """
                localStorage.removeItem('backlog-theme');
                document.documentElement.append(Object.assign(document.createElement('style'), {textContent: ':root.dark { color-scheme: dark; }'}));
                """
            setup.userContentController.addUserScript(WKUserScript(source: follow, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let tab = tabs[id] ?? Tab(web(setup), url)
        if tabs[id] == nil {
            tabs[id] = tab
            tab.web.isHidden = true
            tab.web.setValue(false, forKey: "drawsBackground")  // until it has loaded, or it is a white sheet at night before it draws itself
            fill(tab.web, all: false)
        }
        if !link { tab.own = url }
        if !tab.ready || link { tab.start = nil } else if !there { tab.start = tab.web.backForwardList.currentItem }
        if !tab.ready {
            let ok = await withCheckedContinuation { done in
                tab.waiting.append(done)
                if tab.waiting.count == 1 { tab.web.load(URLRequest(url: url, timeoutInterval: 10)) }
            }
            guard ok else { return false }
        } else if link {  // one ticket, on a board that is open already
            tab.web.load(URLRequest(url: url))
        }
        guard front == id else { return true }  // the user has gone somewhere else meanwhile
        for (other, tab) in tabs where other != id { away(tab) }
        tab.web.isHidden = false
        if !covering { window.makeFirstResponder(tab.web) }  // not while somebody types in quick add over it
        return true
    }

    func hide() {
        front = nil
        tabs.values.forEach(away)
        window.makeFirstResponder(home)
    }

    private func away(_ tab: Tab) {
        guard !tab.web.isHidden else { return }
        tab.web.isHidden = true
        tab.web.pauseAllMediaPlayback()  // nothing plays on where nobody sees it
    }

    /// Quick add opened over an outside page: Homebase's own page, see-through there, comes to the top until it closes.
    func over(_ on: Bool) {
        covering = on
        window.contentView!.addSubview(home, positioned: .below, relativeTo: on ? strip : nil)
        window.makeFirstResponder(on ? home : front.flatMap { tabs[$0]?.web } ?? home)
    }

    @objc nonisolated private func ask(_ note: Notification) { DispatchQueue.main.async { self.tell("homebase:events") } }  // the new day comes on a thread of its own
    func tell(_ event: String, _ detail: String = "") {
        home.callAsyncJavaScript("dispatchEvent(new CustomEvent(event, {detail}))", arguments: ["event": event, "detail": detail], in: nil, in: .page)
    }

    // MARK: menus and the trouble message

    private func message() {
        again.target = self
        again.action = #selector(serve)
        trouble.alignment = .center
        trouble.preferredMaxLayoutWidth = 420
        let box = NSStackView(views: [trouble, again])
        box.orientation = .vertical
        box.spacing = 16
        box.isHidden = true
        box.translatesAutoresizingMaskIntoConstraints = false
        window.contentView!.addSubview(box)
        NSLayoutConstraint.activate([box.centerXAnchor.constraint(equalTo: window.contentView!.centerXAnchor), box.centerYAnchor.constraint(equalTo: window.contentView!.centerYAnchor)])
    }

    private func menus() {
        /// Its key goes with ⌘, unless `with` says something else. tests/js/shortcuts.test.mjs reads the three-part ones.
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ with: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = with
            if let action, responds(to: action) { item.target = self }  // or the view that has the keyboard comes first, and a web view has a `reload` of its own
            return item
        }
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let menu = NSMenu(title: title)
            menu.items = items
            return menu
        }
        let services = item("Services", nil), chords = item("Quick Add from Any App", nil), plus = item("Zoom In", #selector(zoomIn), "=", .command)
        (services.submenu, plus.isHidden, plus.allowsKeyEquivalentWhenHidden) = (NSMenu(), true, true)  // ⌘+ without Shift
        chords.submenu = menu("", Chord.allCases.map { chord in
            let item = item(chord.name, #selector(choose(_:)))
            item.representedObject = chord.rawValue
            return item
        })
        mover = item("Put List Below Picture", #selector(moveList), "s", [.control, .command])
        pages.items = [item("Back", #selector(back), "["), item("Forward", #selector(forward), "]"), item("Reload", #selector(reload), "r"), .separator(),
                       item("Actual Size", #selector(actualSize), "0"), item("Zoom In", #selector(zoomIn), "+"), plus, item("Zoom Out", #selector(zoomOut), "-"), .separator(), mover, .separator(),
                       .separator(), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.control, .command])]  // the rail's pages come between the last two lines
        let day = [("Running Late…", "late"), ("Plant Habit…", "plant")].map { name, word in
            let item = item(name, #selector(page(_:)))
            item.representedObject = word  // our page opens the right one of its own and presses the button there
            return item
        }
        let bar = [
            menu("Homebase", [item("About Homebase", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(), item("Settings…", #selector(settings), ","), .separator(), services, .separator(),
                              item("Hide Homebase", #selector(NSApplication.hide(_:)), "h"), item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.option, .command]),
                              item("Show All", #selector(NSApplication.unhideAllApplications(_:))), .separator(), item("Quit Homebase", #selector(NSApplication.terminate(_:)), "q")]),
            menu("File", [item("Quick Add…", #selector(add), "k"), chords, .separator(), item("Close Window", #selector(NSWindow.performClose(_:)), "w")]),
            menu("Edit", [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "Z"), .separator(), item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"),
                          item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")]),
            pages,
            menu("Day", day),
            menu("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:))), .separator(), item("Bring All to Front", #selector(NSApplication.arrangeInFront(_:)))]),
            menu("Help", [item("Homebase Guide", #selector(guide), "?"), item("Keyboard Shortcuts", #selector(keys))]),
        ]
        NSApp.mainMenu = menu("", bar.map { let item = NSMenuItem(); item.submenu = $0; return item })
        (NSApp.servicesMenu, NSApp.windowsMenu, NSApp.helpMenu) = (services.submenu, bar[5], bar[6])
    }

    /// The page keeps the list of pages; the menu copies it, so ⌘1 to ⌘9 also work while an outside page has the keyboard.
    func list(_ names: [String]) {
        pages.items.filter { $0.tag > 0 }.forEach(pages.removeItem)
        for (i, name) in names.enumerated() {
            let item = NSMenuItem(title: name, action: #selector(page(_:)), keyEquivalent: i < 9 ? "\(i + 1)" : "")
            (item.tag, item.target) = (i + 1, self)
            pages.insertItem(item, at: pages.indexOfItem(withTarget: nil, andAction: #selector(NSWindow.toggleFullScreen(_:))) - 1)
        }
    }

    func applicationDockMenu(_ app: NSApplication) -> NSMenu? {
        let menu = NSMenu()
        menu.addItem(withTitle: "Quick Add…", action: #selector(Quick.toggle), keyEquivalent: "").target = quick
        for name in ["Home", "Week", "Board"] where pages.item(withTitle: name) != nil {  // the board only where there is one
            let item = menu.addItem(withTitle: name, action: #selector(page(_:)), keyEquivalent: "")
            (item.target, item.representedObject) = (self, name.lowercased())
        }
        return menu
    }

    /// The page in front: a pop-up's, one of the user's others, or ours.
    private var facing: WKWebView { popups.first { $0.value.window == NSApp.keyWindow }?.key ?? front.flatMap { tabs[$0]?.web } ?? home }
    private func go(_ to: String) { come(); tell("homebase:go", to) }
    @objc func page(_ item: NSMenuItem) { go(item.representedObject as? String ?? "\(item.tag)") }
    @objc func settings() { go("settings") }
    @objc func guide() { go("guide") }
    @objc func keys() { go("keys") }
    @objc func add() { go("add") }
    @objc func moveList() { if moves { come(); tell("homebase:list") } }
    /// The chord that opens the panel from any app.
    @objc private func choose(_ item: NSMenuItem) {
        guard let chord = (item.representedObject as? String).flatMap(Chord.init) else { return }
        do { try quick.listen(to: chord) } catch { come(); NSAlert(error: error).beginSheetModal(for: window) }
    }
    /// The one of the user's others that is in front. Back leaves it where it was first opened, for the page of ours before it. Forward goes on in ours once it has nothing ahead.
    private var other: Tab? { front.flatMap { tabs[$0] }.flatMap { $0.web === facing ? $0 : nil } }
    private var behind: WKWebView { other.map { $0.start != nil && $0.start !== $0.web.backForwardList.currentItem && $0.web.canGoBack ? $0.web : home } ?? facing }
    private var ahead: WKWebView { other != nil && !facing.canGoForward ? home : facing }
    @objc func back() { behind.goBack() }
    @objc func forward() { ahead.goForward() }
    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        switch item.action {
        case #selector(choose(_:)): item.state = item.representedObject as? String == quick.chord.rawValue ? .on : .off; return true
        case #selector(page(_:)) where item.tag > 0: item.state = window.title == item.title + (Server.demo ? " (demo)" : "") ? .on : .off; return true
        case _ where NSApp.currentEvent?.type == .keyDown: return true  // macOS beeps at the key of a grey item. This way it does nothing, in silence
        case #selector(moveList): return moves
        case #selector(back): return behind.canGoBack
        case #selector(forward): return ahead.canGoForward
        case #selector(zoomIn): return larger != nil
        case #selector(zoomOut), #selector(actualSize): return home.pageZoom > 1
        default: return true
        }
    }
}

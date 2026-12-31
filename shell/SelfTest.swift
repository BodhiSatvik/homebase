// `Homebase --demo --selftest`, only ever run by tests/shell.sh: presses, drags and clicks in the real window with invented data, and says what came of it.
// The window lies under the desktop picture and never takes the keyboard. The events are real NSEvents, sent the way AppKit sends real ones.
import AppKit
import Carbon.HIToolbox
import EventKit
import WebKit

/// The window under test. macOS itself moves a window, following the real mouse, from performDrag until the button is let go, and the app hears
/// nothing of it. The real mouse is the user's, so this class does that one part with the test's events. What a double-click does is only written down.
final class TestWindow: Quiet {
    static var grip: NSPoint?, did: [String] = []
    override var isKeyWindow: Bool { true }
    override func constrainFrameRect(_ frame: NSRect, to screen: NSScreen?) -> NSRect { frame }  // any size, whatever display is plugged in
    override func performDrag(with event: NSEvent) { TestWindow.grip = event.locationInWindow }
    override func performZoom(_ sender: Any?) { TestWindow.did.append("Maximize") }
    override func performMiniaturize(_ sender: Any?) { TestWindow.did.append("Minimize") }
    override func sendEvent(_ event: NSEvent) {
        guard let grip = TestWindow.grip, [.leftMouseDragged, .leftMouseUp].contains(event.type) else { return super.sendEvent(event) }
        if event.type == .leftMouseUp { TestWindow.grip = nil; return }
        setFrameOrigin(NSPoint(x: frame.minX + event.locationInWindow.x - grip.x, y: frame.minY + event.locationInWindow.y - grip.y))
    }
}

/// The panel under test. The real one takes the keyboard from whatever app is in front, so this one never can, and lies under the desktop picture.
final class TestPanel: QuickPanel {
    override var canBecomeKey: Bool { false }
    var wouldBecomeKey: Bool { super.canBecomeKey }
    override func makeKeyAndOrderFront(_ sender: Any?) { orderFrontRegardless() }
    override func orderFrontRegardless() { level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.minimumWindow)) + 5); orderBack(nil) }
}

/// The app under test. It is never in front, so macOS would say that no window has the keyboard and hand every menu command to the app itself.
/// In real use they go first to the page that has the keyboard, and a web view takes any it knows by name.
final class TestApp: NSApplication {
    static var small: NSWindow?  // a pop-up, which no test shows
    override var keyWindow: NSWindow? { TestApp.small ?? ((shell.quick.panel as? TestPanel)?.wouldBecomeKey == true && shell.quick.panel.isVisible ? shell.quick.panel : mainWindow) }
    override var mainWindow: NSWindow? { shell.window.isVisible ? shell.window : nil }
    /// WebKit hands a key its page has no use for back to the app. No window is in front here, so macOS would beep at it, out loud.
    override func sendEvent(_ event: NSEvent) {
        if event.type == .keyDown, event.modifierFlags.isDisjoint(with: [.command, .control]) { event.window?.sendEvent(event) } else { super.sendEvent(event) }
    }
}

@MainActor final class SelfTest {
    nonisolated static let on = asked(CommandLine.arguments)
    nonisolated static func asked(_ with: [String]) -> Bool { with.contains("--demo") && with.contains("--selftest") }  // never on the user's real data
    private let shell: Shell, outside = ProcessInfo.processInfo.environment["OUTSIDE"] ?? ""
    private let only = ProcessInfo.processInfo.environment["ONLY"]?.split(separator: " ").map(String.init) ?? []  // tests/shell.sh menu keys: these parts alone
    private let early: (python: Bool, webkit: Bool)
    private var failed = 0, number = 0
    private var window: NSWindow { shell.window }

    init(_ shell: Shell) {
        self.shell = shell
        early = (shell.server.process?.isRunning == true, shell.home.url != nil)
        setvbuf(stdout, nil, _IOLBF, 0)  // each line at once, so a crash doesn't take the ones before it along
        for crash in [SIGTRAP, SIGILL, SIGABRT, SIGSEGV, SIGBUS] { signal(crash) { _ in puts("✗ the app crashed after the line above"); fflush(stdout); _exit(1) } }  // and macOS shows no dialog about it
        object_setClass(NSApp, TestApp.self)
        object_setClass(shell.window, TestWindow.self)
        object_setClass(shell.quick.panel, TestPanel.self)
        window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.minimumWindow)) + 5)
        window.titleVisibility = .hidden  // as in the real window; the demo's name would lie over the strip
        window.orderBack(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 480) { print("✗ the self-test timed out"); exit(1) }
        Task {
            do { try await run() } catch { check(false, "the self-test stopped: \(error)") }
            exit(failed == 0 ? 0 : 1)
        }
    }

    private func check(_ ok: Bool, _ what: String) {
        if !ok { failed += 1 }
        print(ok ? "✓ \(what)" : "✗ \(what)")
    }
    private func rest(_ seconds: Double = 0.05) async throws { try await Task.sleep(for: .seconds(seconds)) }

    /// Runs in Homebase's own page. `app` is its app.js.
    @discardableResult private func js(_ script: String, _ arguments: [String: Any] = [:]) async throws -> Any? {
        try await shell.home.callAsyncJavaScript("const app = await import('/js/app.js'), rail = await import('/js/rail.js'), $ = s => document.querySelector(s), wait = ms => new Promise(r => setTimeout(r, ms)); " + script, arguments: arguments, in: nil, contentWorld: .page)
    }
    /// Whether this comes true in the page. On a busy Mac a new server and its page can take ten seconds and more, so it asks for thirty.
    private func holds(_ script: String) async throws -> Bool {
        for _ in 0..<300 { if try await js(script) as? Bool == true { return true }; try await rest(0.1) }
        return false
    }
    private func go(_ page: String) async throws { try await js("await app.go(page); await wait(500)", ["page": page]) }

    // MARK: the pointer. Points count from the window's top left, as in the page.

    private func send(_ type: NSEvent.EventType, _ at: NSPoint, clicks: Int = 1) async throws {
        let event = NSEvent.mouseEvent(with: type, location: NSPoint(x: at.x, y: window.frame.height - at.y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: number, clickCount: clicks, pressure: type == .leftMouseUp ? 0 : 1)!
        NSApp.postEvent(event, atStart: false)
        try await rest()
    }
    private func click(_ at: NSPoint, clicks: Int = 1) async throws {
        number += 1
        try await send(.leftMouseDown, at, clicks: clicks)
        try await send(.leftMouseUp, at, clicks: clicks)
    }
    private func drag(_ from: NSPoint, by: NSSize) async throws {
        number += 1
        try await send(.leftMouseDown, from)
        for part in [0.3, 0.6, 1.0] { try await send(.leftMouseDragged, NSPoint(x: from.x + by.width * part, y: from.y + by.height * part)) }
        try await send(.leftMouseUp, NSPoint(x: from.x + by.width, y: from.y + by.height))
    }
    /// Drags from a point and says whether the window came along. Then puts it back.
    private func moves(_ from: NSPoint) async throws -> Bool {
        let was = window.frame.origin
        try await drag(from, by: NSSize(width: 60, height: 40))
        let moved = window.frame.origin != was
        window.setFrameOrigin(was)
        return moved
    }
    /// The middle of the first element that matches, or a place in it.
    private func spot(_ selector: String, _ across: Double = 0.5, _ down: Double = 0.5) async throws -> NSPoint {
        let at = try await js("const r = $(selector)?.getBoundingClientRect(); return r ? [r.x + r.width * across, r.y + r.height * down] : null", ["selector": selector, "across": across, "down": down]) as? [Double]
        guard let at else { throw Refusal("there’s no \(selector) on the page") }
        return NSPoint(x: at[0] * shell.home.pageZoom, y: at[1] * shell.home.pageZoom)
    }

    // MARK: what must hold

    private func run() async throws {
        let parts: [(name: String, test: () async throws -> Void)] = [
            ("start", start), ("strip", strip), ("others", others), ("clicks", stillWorks), ("double", doubleClicks), ("menu", menu), ("zoom", zoom),
            ("back", comesBack), ("keys", keys), ("quick", quick), ("tab", tab), ("update", update), ("events", events), ("look", look),
        ]
        let unknown = only.filter { name in !parts.contains { $0.name == name } }
        guard unknown.isEmpty else { return check(false, "no part is called \(unknown.joined(separator: " or ")). There are \(parts.map(\.name).joined(separator: ", "))") }
        while (try? await js("return !!app.state.home && !!$('#page .home')")) as? Bool != true { try await rest(0.3) }
        let these = parts.filter { only.isEmpty || only.contains($0.name) }
        for part in these { try await part.test() }
        print("\(these.count) of \(parts.count) parts ran")
    }

    /// What holds before anything is done.
    private func start() async throws {
        check(early == (true, true), "Python and WebKit both start before the window is there, so neither waits for the other: \(early)")
        let back = shell.home.backForwardList.backList.map(\.url.absoluteString)
        check(back == [Server.origin + "/"], "and Back has no empty page to go to: \(back)")
        check(!SelfTest.asked(["Homebase", "--selftest"]) && SelfTest.asked(["Homebase", "--demo", "--selftest"]), "this test never starts on the user's real data")
        // No test can plug in a mouse. macOS then draws wide bars that take their room from the page, unless a setting says otherwise.
        let own = UserDefaults.standard.persistentDomain(forName: UserDefaults.globalDomain)?["AppleShowScrollBars"], bars = UserDefaults.standard.string(forKey: "AppleShowScrollBars") ?? "as the mouse has it"
        let took = try await js("const box = Object.assign(document.createElement('div'), {style: 'width: 99px; height: 99px; overflow: scroll'}); document.body.append(box); const took = box.offsetWidth - box.clientWidth; box.remove(); return took") as? Int
        if let own { print("– the user chose \(own) for scroll bars, and that wins") } else { check(took == 0 && bars == "WhenScrolling", "scroll bars lie over the page, with a mouse plugged in too: \(took ?? -1) px, \(bars)") }
    }

    /// The places that move the window.
    private func strip() async throws {
        let width = window.frame.width, headed = try await js("return rail.OURS.map(p => p.id)") as! [String]
        for page in headed {
            try await go(page)
            var stuck: [String] = []
            for at in [NSPoint(x: 90, y: 26), NSPoint(x: 400, y: 14), NSPoint(x: 700, y: 3), NSPoint(x: width - 40, y: 26)] where try await !moves(at) { stuck.append("\(Int(at.x)),\(Int(at.y))") }
            check(stuck.isEmpty, "\(page): the top strip moves the window" + (stuck.isEmpty ? "" : ", but not from \(stuck.joined(separator: " "))"))
            let title = try await spot("#page h1", 0.2), beside = NSPoint(x: 700, y: title.y)
            let both = [try await moves(title), try await moves(beside)]
            check(both == [true, true], "\(page): the heading and the empty space next to it move the window \(both)")
        }
        try await go("home")
        let above = NSPoint(x: 40, y: 36), side = try await spot(".rail hr", -0.3)
        check(try await moves(above), "the sidebar moves the window from above its first button")
        check(try await moves(side), "the sidebar moves the window from between its buttons")

        let lights = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].compactMap { window.standardWindowButton($0) }
        check(lights.count == 3 && lights.allSatisfy { window.contentView!.superview!.hitTest($0.convert(NSPoint(x: $0.bounds.midX, y: $0.bounds.midY), to: nil)) === $0 }, "the close, minimize and zoom buttons lie over the strip")
    }

    /// Another program covers the page area, and then quick add stands over it. Which ones there are, tests/shell.sh says.
    private func others() async throws {
        func shows(_ id: String) async throws -> Page {
            try await js("app.go(id)", ["id": id])
            for _ in 0..<150 where shell.tabs[id]?.web.isHidden != false { try await rest(0.1) }
            return shell.tabs[id]!.web
        }
        // The last picture on it takes half a minute (tests/shell.sh).
        let board = try await shows("board"), state = try await board.evaluateJavaScript("document.readyState") as? String ?? ""
        check(shell.front == "board" && !board.isHidden && state != "complete", "an outside page shows before the last thing on it has loaded (\(state))")
        check(try await moves(NSPoint(x: 700, y: 14)), "outside page: the top strip moves the window")
        check(try await moves(NSPoint(x: 40, y: 36)), "outside page: the sidebar moves the window")
        shell.tabs["board"]?.web.first = true  // it is in front when somebody presses there; this app never is
        try await click(NSPoint(x: 300, y: 200))
        let heard = try await shell.tabs["board"]?.web.evaluateJavaScript("document.title") as? String
        check(heard == "clicked" && board.url?.path == "/board", "outside page: a click still reaches it, and it opens where its page.json says (\(board.url?.path ?? "nothing"))")
        try await js("await app.go('home'); await app.go('board', {path: 'one/ticket'}); await wait(600)")
        check(shell.tabs["board"]?.web.url?.path == "/one/ticket", "a board that is already open goes to the ticket that was clicked")
        try await js("await app.go('home'); await app.go('board'); await wait(400)")
        check(shell.tabs["board"]?.web.url?.path == "/one/ticket", "and its button in the sidebar leaves it on that ticket")
        let graphs = try await shows("graphs"), first = graphs.url?.path
        _ = try await graphs.evaluateJavaScript("history.pushState(null, '', '/all/else'); 1")
        try await js("await app.go('home'); await app.go('graphs'); await wait(400)")
        check(first == "/all/graphs.html" && graphs.url?.path == "/all/else", "a program that opens at a place of its own stays where the user went from there: \(first ?? "nothing"), then \(graphs.url?.path ?? "nothing")")
        try await js("await app.quickAdd(); await wait(400)")
        check(try await moves(NSPoint(x: 700, y: 14)), "outside page under quick add: the top strip moves the window")
        try await js("$('#quick').close(); await wait(200)")

        let light = try await js("const was = app.state.settings.light; app.state.settings.light = 'night'; app.dress(); return was") as? String ?? ""
        _ = try await board.evaluateJavaScript("localStorage['backlog-theme'] = 'light'")
        board.removeFromSuperview()
        shell.tabs["board"] = nil
        let theme = try await shows("board").evaluateJavaScript("document.documentElement.className") as? String
        check(theme == "dark", "at night the board opens dark, no matter what it was before (\(theme ?? "nothing"))")
        let late = try await shows("slow")  // its first word takes two seconds, and its styles half a minute
        try await rest(1)
        func white(_ layer: CALayer) -> Bool { layer.bounds.width > 500 && layer.backgroundColor?.components?.allSatisfy { $0 == 1 } == true || (layer.sublayers ?? []).contains(where: white) }
        check(!late.isHidden && !white(late.layer!), "and a page that hasn't drawn anything yet isn't a white sheet")
        try await js("app.state.settings.light = light; app.dress(); await app.go('home')", ["light": light])
    }

    private func stillWorks() async throws {
        let was = window.frame
        try await click(try await spot(".rail [data-go=garden]"))
        check(try await holds("return !!$('#page.at-garden .garden .pick [data-more]')"), "a click on a sidebar button opens its page")

        // A menu that is open: a press beside it only closes it, as on a toolbar.
        try await click(try await spot(".pick [data-more]"))
        check(try await holds("return !!$('.pop')"), "a menu opens on a click")
        let stayed = try await !moves(NSPoint(x: 700, y: try await spot("#page h1").y))
        check(try await holds("return !$('.pop')") && stayed, "a press next to an open menu closes it and moves nothing")

        try await go("home")
        let lit = "return [...document.querySelectorAll('.habit-light')].filter(b => b.ariaPressed === 'true').length", before = try await js(lit) as? Int ?? 0
        try await click(try await spot(".habit-light[aria-pressed=false] svg"))
        check(try await holds("\(lit) === \(before + 1)"), "a click lights a lantern")
        try await click(try await spot(".tools [data-add]"))
        check(try await holds("return $('#quick').open"), "a click on a button next to the heading works")
        try await js("$('#quick').close()")

        // The app never hears the button go up after it moved a window, and the page must not wait for it.
        _ = try await moves(NSPoint(x: 40, y: 36))
        check(try await js("return await Promise.race([(await import('/js/ui.js')).handsOff().then(() => true), wait(500).then(() => false)])") as? Bool == true, "after a drag the page doesn't think the button is still down")

        try await go("scout")
        let line = try await spot(".prose p", 0.05, 0.3)
        try await drag(line, by: NSSize(width: 160, height: 0))
        check(((try await js("return getSelection().toString()")) as? String ?? "").count > 3, "a drag over a note selects its words")
        try await js("getSelection().empty()")

        try await go("home")
        let row = try await spot(".today [data-row] b"), second = "return document.querySelectorAll('.today [data-row] b')[1].innerText", first = try await js("return $('.today [data-row] b').innerText") as? String
        try await drag(row, by: NSSize(width: 0, height: 40))
        check(try await holds("\(second) === '\(first ?? "")'"), "a drag on a row of Today moves the row")
        check(window.frame == was, "and none of that moved the window")
    }

    /// What the user set in System Settings for a double-click on a title bar holds for every place that moves the window.
    private func doubleClicks() async throws {
        try await go("week")
        let places = [("strip", NSPoint(x: 700, y: 14)), ("rail", NSPoint(x: 40, y: 36)), ("heading", NSPoint(x: 700, y: try await spot("#page h1").y))]
        for wish in ["Maximize", "Minimize", "None"] {
            UserDefaults.standard.setVolatileDomain(["AppleActionOnDoubleClick": wish], forName: UserDefaults.argumentDomain)
            for (name, at) in places {
                TestWindow.did = []
                try await click(at)
                try await click(at, clicks: 2)
                try await rest(0.2)
                check(TestWindow.did == (wish == "None" ? [] : [wish]), "\(name): with the setting on \(wish), a double-click did \(TestWindow.did)")
            }
        }
        TestWindow.did = []
        try await click(try await spot(".rail [data-go=week]"))
        try await click(try await spot(".rail [data-go=week]"), clicks: 2)
        check(TestWindow.did.isEmpty, "a double-click on a sidebar button leaves the window alone")
    }

    private var view: NSMenu? { NSApp.mainMenu?.items.first { $0.submenu?.title == "View" }?.submenu }

    /// The View menu lists the rail's pages in the order on the screen, and ⌘1 to ⌘9 open them.
    private func menu() async throws {
        let seen = try await js("return [...document.querySelectorAll('.rail [data-go]:not([data-go=settings])')].map(b => b.innerText.trim())") as? [String] ?? []
        let items = view?.items.filter { $0.tag > 0 } ?? []
        check(items.map(\.title) == seen && !seen.isEmpty, "the View menu follows the sidebar: \(items.map(\.title).joined(separator: ", "))")
        check(items.map(\.keyEquivalent) == items.indices.map { $0 < 9 ? "\($0 + 1)" : "" }, "its first nine have ⌘1 to ⌘9")
        func keys(_ item: NSMenuItem) -> String {
            let with = item.keyEquivalentModifierMask, signs: [(NSEvent.ModifierFlags, String)] = [(.function, "fn "), (.control, "⌃"), (.option, "⌥"), (.command, "⌘")]
            return item.keyEquivalent.isEmpty ? "" : " " + signs.filter { with.contains($0.0) }.map { $0.1 }.joined() + item.keyEquivalent.uppercased()
        }
        let bar = NSApp.mainMenu?.items.compactMap(\.submenu) ?? []
        let whole: [(String, [String])] = [("Homebase", ["About Homebase", "Settings… ⌘,", "Services", "Hide Homebase ⌘H", "Hide Others ⌥⌘H", "Show All", "Quit Homebase ⌘Q"]), ("File", ["Quick Add… ⌘K", "Close Window ⌘W"]), ("Edit", ["Undo ⌘Z", "Paste ⌘V"]),
                              ("View", ["Back ⌘[", "Forward ⌘]", "Reload ⌘R", "Actual Size ⌘0", "Zoom In ⌘+", "Zoom Out ⌘-", "Put List Below Picture ⌃⌘S", "Enter Full Screen fn F"]), ("Window", ["Minimize ⌘M", "Zoom", "Bring All to Front"]), ("Help", ["Homebase Guide ⌘?", "Keyboard Shortcuts"])]
        for (name, wants) in whole + [("Day", ["Running Late…", "Plant Habit…"])] {
            var has: [String] = []
            for one in bar.first(where: { $0.title == name })?.items ?? [] where !one.isHidden && !one.isSeparatorItem { has.append(one.title + keys(one)) }
            // macOS shows its own newer key for full screen, fn F, in place of ⌃⌘F.
            let lacks = wants.filter { !has.contains($0) }
            check(lacks.isEmpty, "the \(name) menu is whole: \(lacks.isEmpty ? has.joined(separator: ", ") : "it lacks \(lacks.joined(separator: ", ")) in \(has)")")
        }
        check(bar.map(\.title) == ["Homebase", "File", "Edit", "View", "Day", "Window", "Help"] && NSApp.windowsMenu === bar[5] && NSApp.helpMenu === bar.last, "the menus are in the Mac's usual order, and Help can search them")
        let astray = bar.flatMap(\.items).filter { item in item.action.map { shell.responds(to: $0) && NSApp.target(forAction: $0, to: item.target, from: item) as? Shell !== shell } ?? false }
        check(astray.isEmpty, "Homebase's own commands reach it while a page has the keyboard: \(astray.isEmpty ? "each one" : "not " + astray.map(\.title).joined(separator: ", "))")
        let dock = shell.applicationDockMenu(NSApp)?.items ?? []
        check(dock.map(\.title) == ["Quick Add…", "Home", "Week", "Board"] && dock.allSatisfy { $0.target != nil && $0.action != nil }, "the Dock's menu has \(dock.map(\.title))")
        if let board = dock.last { _ = board.target?.perform(board.action, with: board) }
        check(try await holds("return $('#page').className === 'at-board'"), "and Board there opens the board")
        try await js("await app.change({hidden: ['board']})")
        var without: [String] = []
        for _ in 0..<100 {  // the page tells the app a moment later, and on a busy Mac much later
            without = shell.applicationDockMenu(NSApp)?.items.map(\.title) ?? []
            if !without.contains("Board") { break }
            try await rest(0.1)
        }
        try await js("await app.change({hidden: []})")
        check(without == ["Quick Add…", "Home", "Week"], "without a board in the sidebar, it doesn't have one either: \(without)")

        let line = view!.items.first { $0.action == #selector(Shell.moveList) }!
        check(!shell.validateMenuItem(line), "away from Home, its line for the list is grayed out")
        try await go("home")
        check(shell.validateMenuItem(line) && line.title == "Put List Below Picture", "on Home it says what it does: \(line.title)")
        try await js("window.moved = 0; new MutationObserver(all => { moved += all.length; }).observe($('.home'), {attributeFilter: ['data-list']})")
        func stands(_ times: Int, _ place: String, _ title: String) async throws -> Bool { try await rest(1); return try await holds("return moved === \(times) && $('.home').dataset.list === '\(place)'") && line.title == title }
        func pick() { _ = NSApp.sendAction(line.action!, to: line.target, from: line) }
        for type in [NSEvent.EventType.keyDown, .keyUp] { NSApp.sendEvent(NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [.control, .command], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, characters: "\u{13}", charactersIgnoringModifiers: "s", isARepeat: false, keyCode: 1)!) }
        check(try await stands(1, "below", "Put List Beside Picture"), "⌃⌘S reaches the page and the menu, but moves the list only once, and then the line says \(line.title)")
        try await js("$('.tile').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', altKey: true, bubbles: true}))")
        check(try await holds("return !!$('.pop')"), "a menu on the page is open")
        pick()
        check(try await holds("return !$('.pop')"), "a click on the line closes it")
        check(try await stands(2, "beside", "Put List Below Picture"), "and brings the list back: \(line.title)")
        shell.add()
        check(try await holds("return $('#quick').open"), "quick add is open")
        pick()
        check(try await stands(2, "beside", "Put List Below Picture"), "and while it's open, the line does nothing")
        try await js("$('#quick').close()")

        shell.page(items[5])
        check(try await holds("return $('.rail [aria-current]').innerText.trim() === '\(seen[5])'"), "⌘6 opens the sixth, \(seen[5])")
        view?.update()
        let ticked = view?.items.filter { $0.state == .on }.map(\.title) ?? []
        check(ticked == [seen[5]], "and View has its check mark at that page only: \(ticked)")

        try await js("window.sent = []; window.hear = e => { sent.push(e.detail); e.stopImmediatePropagation(); }; addEventListener('homebase:go', hear, true)")
        window.orderOut(nil)
        for item in bar.first(where: { $0.title == "Day" })?.items ?? [] { _ = NSApp.sendAction(item.action!, to: item.target, from: item) }
        try await rest(0.5)
        let sent = try await js("removeEventListener('homebase:go', hear, true); return sent") as? [String] ?? []
        check(sent == ["late", "plant"] && window.isVisible, "each line of Day asks the page for its own thing and brings the window back: \(sent)")
    }

    /// A key of the menu bar, as macOS hands it over. False when no menu item takes it.
    private func command(_ key: String, _ with: NSEvent.ModifierFlags = []) -> Bool {
        let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: with.union(.command), timestamp: 0, windowNumber: window.windowNumber, context: nil, characters: key, charactersIgnoringModifiers: key, isARepeat: false, keyCode: 0)!
        return NSApp.mainMenu!.performKeyEquivalent(with: event)
    }

    /// Everything larger in a larger window, never so large that a page gets less than 1280 × 800, and the user's choice kept.
    private func zoom() async throws {
        let was = window.frame, laptop = NSSize(width: 1512, height: 949), large = NSSize(width: 2560, height: 1410)
        func size(_ to: NSSize) async throws { window.setFrame(NSRect(origin: was.origin, size: to), display: true); try await rest(0.3) }
        func sees() async throws -> [Double] { try await js("return [innerWidth, innerHeight, $('.rail').getBoundingClientRect().right]") as? [Double] ?? [] }
        func holds(_ zoom: Double, _ what: String) async throws {
            let page = try await sees(), room = window.contentView!.bounds, tab = shell.tabs["board"]!.web
            let fits = page.count == 3 && abs(page[0] - room.width / zoom) <= 1 && abs(page[1] - room.height / zoom) <= 1 && page[0] >= 1280 && page[1] >= 800
            let beside = page.count == 3 && abs(tab.frame.minX - page[2] * zoom) < 1 && tab.frame.maxX == room.width && tab.frame.maxY == room.height - Shell.top && tab.pageZoom == zoom
            check(fits && beside, "\(what): the page sees \(page.prefix(2).map { "\(Int($0))" }.joined(separator: " × ")) at \(zoom), and the user's other pages start at the sidebar")
        }
        /// What stands grey in the View menu while macOS handles such an event. At the key of a grey one it beeps.
        func grey(_ type: NSEvent.EventType) async throws -> [String] {
            NSApp.postEvent(type == .keyDown ? NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, characters: "\u{f704}", charactersIgnoringModifiers: "\u{f704}", isARepeat: false, keyCode: 122)!
                : NSEvent.mouseEvent(with: type, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, eventNumber: 0, clickCount: 0, pressure: 0)!, atStart: false)
            for _ in 0..<40 where NSApp.currentEvent?.type != type { try await rest() }
            view?.update()
            return view?.items.filter { !$0.isEnabled && !$0.isSeparatorItem && !$0.isHidden && $0.title != "Enter Full Screen" }.map(\.title) ?? []  // that one asks the window in front, which this never is
        }
        try await js("await app.go('board'); await wait(300)")
        UserDefaults.standard.removeObject(forKey: "zoom")
        try await size(large); try await holds(1.25, "a large window, before anyone picks a size")
        try await js("await app.go('home'); await wait(1000)")
        try picture(try await shell.home.takeSnapshot(configuration: nil), "zoom-1.25")
        try await size(laptop); try await holds(1.1, "a laptop, before anyone picks a size")
        try await size(was.size); try await holds(1, "a small window")
        let seen = try await grey(.mouseMoved), beeps = try await grey(.keyDown)
        check(Set(seen).isSuperset(of: ["Actual Size", "Zoom In", "Zoom Out"]), "where nothing larger fits, the sizes are grayed out in the menu: \(seen)")
        check(beeps.isEmpty, "and their keys make no sound: \(beeps)")
        if beeps.isEmpty { for key in ["0", "-", "+"] { _ = command(key) } }
        check(UserDefaults.standard.object(forKey: "zoom") == nil, "and they don't pick a size for a larger window either")
        try await size(large)
        for step in [1.5, 1.75] { check(command("+"), "⌘+ is taken"); try await rest(0.3); try await holds(step, "⌘+") }
        check(try await grey(.mouseMoved).contains("Zoom In"), "and it stops there")
        check(command("-"), "⌘− is taken"); try await rest(0.3); try await holds(1.5, "⌘−")
        try await size(laptop); try await holds(1.1, "1.5 on a laptop")
        try await size(large); try await holds(1.5, "and back in the large window")

        try await go("home")
        try await rest(1)
        try picture(try await shell.home.takeSnapshot(configuration: nil), "zoom-1.5")
        check(try await moves(NSPoint(x: 700, y: 14)), "drawn larger, the top strip still moves the window")
        check(try await moves(NSPoint(x: 700, y: 36)), "and so does the empty place under it")
        let lit = "return [...document.querySelectorAll('.habit-light')].filter(b => b.ariaPressed === 'true').length", before = try await js(lit) as? Int ?? 0
        try await click(try await spot(".habit-light[aria-pressed=false] svg"))
        check(try await self.holds("\(lit) === \(before + 1)"), "and a click lands where the lantern is drawn")

        check(command("0"), "⌘0 is taken"); try await rest(0.3); try await holds(1, "⌘0")
        check(command("="), "⌘= is taken too"); try await rest(0.3); try await holds(1.1, "⌘=")
        UserDefaults.standard.removeObject(forKey: "zoom")
        try await size(was.size)
    }

    /// It opens where the user left it, on whichever display that was, a command brings back a window that was put away, and ⌘[ leads back from the user's other pages.
    private func comesBack() async throws {
        let was = window.frame, name = window.frameAutosaveName, key = "NSWindow Frame Test"
        func left(at: NSRect, on screen: NSRect) -> NSRect {
            window.setFrameAutosaveName("")
            UserDefaults.standard.set([at.minX, at.minY, at.width, at.height, screen.minX, screen.minY, screen.width, screen.height].map { "\(Int($0))" }.joined(separator: " ") + " ", forKey: key)
            shell.place("Test")
            return window.frame
        }
        if NSScreen.screens.count == 1 { print("– only one display is connected, so this can't test whether the window opens on the one it was left on") }
        for (n, screen) in NSScreen.screens.enumerated() {
            let place = NSRect(x: screen.frame.minX + 100, y: screen.frame.minY + 40, width: 1300, height: 840), got = left(at: place, on: screen.visibleFrame)
            check(got == place, "left on display \(n + 1) of \(NSScreen.screens.count), it opens there: \(got)")
        }
        let got = left(at: NSRect(x: 30000, y: 30000, width: 1300, height: 840), on: NSRect(x: 29900, y: 29900, width: 1920, height: 1080))
        check(NSScreen.screens.contains { $0.frame.contains(NSPoint(x: got.midX, y: got.midY)) }, "left on a display that's gone, it opens on one that's there: \(got)")
        let wide = (NSScreen.screens.map(\.frame.maxX).max() ?? 0) + 1000
        let low = left(at: NSRect(x: 0, y: 0, width: wide, height: 900), on: NSRect(x: 0, y: 0, width: wide, height: 1415))
        check(NSScreen.screens.contains { $0.frame.contains(low) }, "a wide window left low on a display like that still opens whole: \(low)")
        window.setFrameAutosaveName(name)
        UserDefaults.standard.removeObject(forKey: key)
        window.setFrame(was, display: true)

        for (name, key, shows) in [("Quick Add", "k", "$('#quick').open"), ("Settings", ",", "$('#page').className === 'at-settings'"), ("a page", "2", "$('#page').className === 'at-week'")] {
            window.orderOut(nil)
            let taken = command(key), came = try await holds("return \(shows)")
            check(taken && came && window.isVisible, "with the window put away, ⌘\(key) (\(name)) brings it back: \(taken) \(came) \(window.isVisible)")
            try await js("$('#quick').close()")
        }
        window.orderOut(nil)
        shell.applicationDidBecomeActive(Notification(name: NSApplication.didBecomeActiveNotification))
        check(window.isVisible, "and so does ⌘Tab")

        // From one of the user's other pages ⌘[ leads back to the page they came from, once it has gone back through what they opened there.
        func at() async throws -> String { "\(try await js("return $('#page').className") as? String ?? "")\(shell.front.flatMap { shell.tabs[$0]?.web.backForwardList.currentItem?.url.path }.map { " " + $0 } ?? "")" }  // not its `url`, which names a page before it is there
        func comes(_ to: String) async throws -> Bool { for _ in 0..<100 { if try await at() == to { return true }; try await rest(0.1) }; return false }
        func says(_ name: String) -> Bool { view?.items.first { $0.title == name }.map(shell.validateMenuItem) == true }
        try await js("await app.go('board'); await wait(300)")
        try await click(try await spot(".rail [data-go=home]"))
        for line in ["[data-row^=HB] [data-open]", "[data-row^=HB] [data-path]"] where try await holds("return !!$('\(line)')") { try await click(try await spot(line)) }
        for _ in 0..<100 where try await !at().hasPrefix("at-board /board/HB-") { try await rest(0.1) }
        let ticket = try await at(), offers = says("Back")
        check(ticket.hasPrefix("at-board /board/HB-") && offers, "a click on a ticket on Home opens it on a board that is already open: \(ticket)")
        _ = command("[")
        let home = try await comes("at-home"), on = says("Forward")
        check(home && on, "⌘[ is Home, and not an older page of the board: \(try await at())")
        _ = command("]")
        check(try await comes(ticket), "⌘] is the same ticket: \(try await at())")
        _ = try await shell.tabs["board"]!.web.evaluateJavaScript("history.pushState(null, '', '/two'); 1")
        _ = command("[")
        let there = try await comes(ticket)
        _ = command("[")
        let left = try await comes("at-home")
        check(there && left, "⌘[ goes back through the board first: \(there), then Home: \(left)")
        for key in ["]", "]"] { _ = command(key); try await rest(0.6) }
        check(try await comes("at-board /two"), "and ⌘] twice brings both back: \(try await at())")
        try await js("await app.go('board')")
        _ = command("[")
        check(try await comes(ticket), "choosing Board while it's open moves nothing, so ⌘[ still goes back there first: \(try await at())")

        try await js("await app.go('home'); await app.go('other'); await wait(300)")
        let first = says("Back")
        _ = command("[")
        check(try await comes("at-home") && first, "⌘[ leads back from a page that was just opened for the first time, too")
        let small = Quiet(contentRect: .zero, styleMask: [.titled], backing: .buffered, defer: true), page = shell.web()
        small.isReleasedWhenClosed = false
        (shell.popups[page], TestApp.small) = ((small, ""), small)
        let ahead = says("Forward")
        (shell.popups[page], TestApp.small) = (nil, nil)
        check(!ahead && says("Forward"), "and in a pop-up Forward never moves the page behind it")
    }

    /// No key makes macOS beep, whatever is pressed and wherever. What would have beeped is counted here and stays silent.
    private func keys() async throws {
        let alarm: @convention(block) (NSResponder, Selector) -> Void = { _, _ in SelfTest.beeps += 1 }
        method_setImplementation(class_getInstanceMethod(NSWindow.self, #selector(NSResponder.noResponder(for:)))!, imp_implementationWithBlock(alarm))
        let command = class_getInstanceMethod(NSResponder.self, #selector(NSResponder.doCommand(by:)))!, was = method_getImplementation(command)
        let deaf: @convention(block) (NSResponder, Selector) -> Void = { one, what in
            if one is NSWindow { SelfTest.beeps += 1 } else { unsafeBitCast(was, to: (@convention(c) (NSResponder, Selector, Selector) -> Void).self)(one, #selector(NSResponder.doCommand(by:)), what) }
        }
        method_setImplementation(command, imp_implementationWithBlock(deaf))
        for page in ["home", "garden", "board"] {
            try await go(page)
            SelfTest.beeps = 0
            for (key, code) in [("x", 7), ("5", 23), (" ", 49), ("\u{1b}", 53), ("\u{f700}", 126), ("\u{f702}", 123), ("\u{f72c}", 116), ("\u{f704}", 122), ("\u{7f}", 51)] { try await press(key, UInt16(code)) }
            for key in ["f", "p", "j"] { try await press(key, 0, .command) }
            try await rest(0.5)
            check(SelfTest.beeps == 0, "\(page): no key beeps (\(SelfTest.beeps) of 12 would)")
            try await js("$('#quick').close()")
        }
    }
    private static var beeps = 0

    private func press(_ key: String, _ code: UInt16, _ with: NSEvent.ModifierFlags = [], in window: NSWindow? = nil) async throws {
        let window = window ?? self.window
        for type in [NSEvent.EventType.keyDown, .keyUp] {
            window.sendEvent(NSEvent.keyEvent(with: type, location: .zero, modifierFlags: with, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, characters: key, charactersIgnoringModifiers: key, isARepeat: false, keyCode: code)!)
        }
        try await rest()
    }

    /// Quick add from any app: the chord, what the panel shows for the words, and where they go.
    private func quick() async throws {
        let quick = shell.quick!, panel = quick.panel
        var shown: [String] { func words(_ view: NSView) -> [String] { view.isHidden ? [] : (view as? NSTextField).map { [$0.stringValue] } ?? view.subviews.flatMap(words) }; return words(panel.contentView!) }
        func shows(_ text: String) async throws -> Bool { for _ in 0..<80 { if panel.isVisible, shown.contains(where: { $0.contains(text) }) { return true }; try await rest(0.1) }; return false }
        func type(_ text: String) async throws { for c in text { try await press(String(c), 0, in: panel) } }
        func enter() async throws { try await press("\r", 36, in: panel) }
        /// A key with ⌘, which macOS hands to the window before the field.
        func command(_ key: String, _ code: UInt16) { _ = panel.performKeyEquivalent(with: NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: 0, windowNumber: panel.windowNumber, context: nil, characters: key, charactersIgnoringModifiers: key, isARepeat: false, keyCode: code)!) }
        func chord() { var event: EventRef?; CreateEvent(nil, OSType(kEventClassKeyboard), UInt32(kEventHotKeyPressed), 0, 0, &event); SendEventToEventTarget(event, GetApplicationEventTarget()) }

        // Beside another Homebase it starts without its keys. An app that is no Homebase, or this one itself, doesn't count.
        let found = try [Server.id, "com.example.other", "local.homebase-app.other"].map { id in
            let folder = URL(fileURLWithPath: "build/beside/\(id)"), app = folder.appending(path: "One.app/Contents")
            try? FileManager.default.removeItem(at: folder)
            try FileManager.default.createDirectory(at: app, withIntermediateDirectories: true)
            try PropertyListSerialization.data(fromPropertyList: ["CFBundleIdentifier": id], format: .xml, options: 0).write(to: app.appending(path: "Info.plist"))
            return Quick.beside(in: folder)
        }
        check(found == [false, false, true] && !Quick.beside(in: URL(fileURLWithPath: "build/nowhere")), "it knows another Homebase next to it by its id: \(found)")

        for one in Chord.allCases { do { try quick.listen(to: one); check(true, "macOS gives the app \(one.name)") } catch { check(false, "\(error)") } }  // each for a moment, and it ends on none
        // Settings asks and sets it through the page.
        func ask(_ to: String?) async throws -> String { try await js("return await (await import('/js/bridge.js')).call('chord', to ? {to} : {}).then(got => got.chord, e => 'no: ' + e.message)", ["to": to ?? NSNull()]) as? String ?? "" }
        let first = try await ask(nil), second = try await ask("option-command-k")
        check([first, second] == ["off", "option-command-k"], "the page reads the shortcut and sets it: \(first), \(second)")
        var taken: EventHotKeyRef?
        RegisterEventHotKey(UInt32(kVK_Space), UInt32(controlKey), EventHotKeyID(signature: 1, id: 2), GetApplicationEventTarget(), 0, &taken)
        let refused = try await ask("control-space"), after = try await ask(nil)
        if let taken { UnregisterEventHotKey(taken) }
        check(refused.hasPrefix("no: macOS") && after == "option-command-k" && quick.listening, "if macOS refuses one, it says why, and the old one still works: \(refused)")
        let unknown = try await ask("command-q"), last = try await ask("off")
        check(unknown.hasPrefix("no: ") && last == "off" && !quick.listening, "one that Homebase doesn't know is refused too, and off means off: \(unknown)")

        window.orderOut(nil)
        chord()
        check(panel.isVisible && (panel as? TestPanel)?.wouldBecomeKey == true && !window.isVisible && !NSApp.isActive, "the shortcut opens only the panel, with Homebase's window closed")
        try await type("stretch 10 min")
        let read = try await shows("Done today, 10 min")
        check(read && shown.contains("Stretch"), "it reads the words while they are typed: \(shown)")
        try picture(panel.contentView!, "panel")
        for (key, code) in [(",", 43), ("w", 13), ("q", 12), ("j", 38), ("\r", 36)] { command(key, UInt16(code)) }
        check(!window.isVisible && panel.isVisible && quick.field.stringValue == "stretch 10 min", "a key of Homebase's own menus does nothing there")
        try await press("\u{1b}", 53, in: panel)
        check(!panel.isVisible, "Esc closes it")
        chord()
        let kept = try await shows("Done today, 10 min")
        check(kept && quick.field.stringValue == "stretch 10 min", "and the words are still there next time")
        command("\u{f703}", 124)
        try await type("0")
        try await press("\t", 48, in: panel)
        try await type("5")
        check(quick.field.stringValue == "stretch 10 min05", "⌘→ goes to the end of the line, and Tab leaves the words alone: \(quick.field.stringValue)")
        command("\u{f702}", 123)
        try await type("2 ")
        check(quick.field.stringValue == "2 stretch 10 min05", "⌘← goes to its start: \(quick.field.stringValue)")
        command("\u{f703}", 124)
        command("\u{7f}", 51)
        check(quick.field.stringValue.isEmpty, "⌘⌫ clears it: \(quick.field.stringValue)")
        quick.field.stringValue = "stretch, climb 40 steps, knit, bake bread, walk the shore, check the wind, a very long thought about the open house in spring that goes on and on and does not stop at the edge"
        quick.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification))
        check(try await shows("and 2 more"), "a long list shows as five and a count")
        check(panel.frame.width == 620, "and a long one doesn't stretch it: \(panel.frame.size)")
        for light in ["night", "day"] {
            try await js("app.state.settings.light = light; app.dress()", ["light": light])
            quick.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification))
            try await rest(0.3)
            try picture(panel.contentView!, "panel-\(light)")
        }
        quick.field.stringValue = "black tea tomorrow"  // a line, which an answer of the server has. Without its last word it would be a ticket
        quick.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification))
        chord()
        check(!panel.isVisible, "the shortcut closes it again")

        chord()
        try await enter()
        try await enter()
        try await rest(0.1)
        check(!panel.isVisible && quick.field.stringValue.isEmpty, "Enter closes it at once and empties it")
        check(try await holds("return (await (await fetch('/api/home')).json()).plans.tomorrow.rows.filter(row => row.title === 'black tea').length === 1"), "the words are saved, once")
        chord()
        try await type("tea")
        _ = try await shows("A ticket in To do")
        try await press("\r", 36, .option, in: panel)
        for _ in 0..<50 where panel.isVisible { try await rest(0.1) }
        chord()
        check(shown == [""], "⌥Enter saves too, and after a save it opens empty at once: \(shown)")
        chord()

        try await js("const real = window.fetch; window.fetch = (at, ...rest) => (at === '/api/add' ? Promise.resolve(new Response(JSON.stringify({error: 'the disk is full'}), {status: 409})) : real(at, ...rest)); window.mend = () => { window.fetch = real; }")
        chord()
        try await type("call the dentist")
        _ = try await shows("call the dentist")
        try await enter()
        check(try await shows("the disk is full") && quick.field.isHidden, "it says what wasn't saved, and why: \(shown)")
        check((panel as? TestPanel)?.wouldBecomeKey == false, "and a click on that doesn't take the keyboard")
        try picture(panel.contentView!, "panel-not-saved")
        for _ in 0..<100 where panel.isVisible { try await rest(0.1) }
        check(!panel.isVisible, "and the message goes by itself")
        try await js("window.mend()")

        // ⌘R cuts off the answer to a save, not the save. First the box in the page, with so many thoughts that they take a while, then the panel.
        window.orderBack(nil)
        try await go("home")  // over an outside page ⌘R loads that one again
        func nothingWaits() async throws -> Bool {
            let back = try await holds("return !window.old && !!app.state.home")
            return try await js("return JSON.parse(localStorage.getItem('quick') ?? '{}').unsaved?.length ?? 0") as? Int == 0 && back
        }
        try await js("""
            window.old = true;
            localStorage.removeItem('quick');
            await app.quickAdd(); await wait(300);
            const box = $('#quick textarea');
            box.value = Array.from({length: 20}, (_, n) => `ask Maren about shelf ${n}`).join('\\n');
            box.dispatchEvent(new Event('input'));
            $('#quick form').requestSubmit();
            await wait(100);
            """)
        _ = self.command("r")
        check(try await nothingWaits(), "after ⌘R in the middle of a save, the page doesn't call saved words unsaved")
        try await js("const real = window.fetch; window.fetch = async (at, ...rest) => { const got = await real(at, ...rest); if (at === '/api/add') { window.answered = true; await wait(9e4); } return got; }; window.old = true")
        chord()
        try await type("bread")
        _ = try await shows("A ticket in To do")
        try await enter()
        let saved = try await holds("return !!window.answered")
        _ = self.command("r")
        for _ in 0..<40 where !panel.isVisible { try await rest(0.1) }  // WebKit says that the page is gone when it next tidies up
        let clean = try await nothingWaits()
        check(saved && clean && !panel.isVisible && quick.field.stringValue.isEmpty, "and neither does the panel: \(shown)")
    }

    /// Tab goes from button to button, whatever "Keyboard navigation" says in System Settings, and ⌘[ and ⌘] go back and forward.
    private func tab() async throws {
        try await go("home")
        try await js("document.activeElement.blur(); window.reached = []; addEventListener('focusin', e => reached.push(e.target))")
        for _ in 0..<12 { try await press("\t", 48) }
        let count = try await js("return new Set(reached.filter(e => e.matches('button, a, input'))).size") as? Int ?? 0
        check(count >= 10, "12 presses of Tab reach \(count) controls on Home")
        try await go("week")
        try await go("garden")
        for (key, page) in [("[", "week"), ("]", "garden")] {
            let taken = command(key), came = try await holds("return $('#page').className === 'at-\(page)'")
            check(taken && came, "⌘\(key) goes to \(page)")
        }
        check(try await holds("return $('#page h1')?.innerText === 'Garden'") && window.title == "Garden (demo)" && window.frameAutosaveName == "Homebase demo", "the window has its page's name, and its place is saved under the app's name: \(window.title)")
    }

    /// An update takes one step: ⌘R brings a changed server along, and a changed app says so and opens itself again.
    private func update() async throws {
        try await go("home")
        let folder = "build/changed", running = shell.server.process?.processIdentifier, files = ["/server.py", "/hb/app.py", "/local/config.json", "/local/pages/books/server.py", "/local/pages/books/page.json"]
        try? FileManager.default.removeItem(atPath: folder)
        func age(_ file: String, _ seconds: Double) throws { try FileManager.default.setAttributes([.modificationDate: Date() + seconds], ofItemAtPath: folder + file) }
        let built = Server.port(in: folder)
        for file in files {
            try FileManager.default.createDirectory(atPath: folder + (file as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
            FileManager.default.createFile(atPath: folder + file, contents: nil)
            try age(file, -86400)
        }
        check(!shell.server.changed(in: folder), "code from yesterday isn't new")
        var newer: [String] = []
        for file in files { try age(file, 5); if shell.server.changed(in: folder) { newer.append(file) }; try age(file, -86400) }
        check(newer == files, "a file that changed after the server started is new, whether it's ours, setup's, or one of the user's own pages: \(newer)")

        FileManager.default.createFile(atPath: folder + "/local/config.json", contents: Data(#"{"name": "Homebase", "port": 8795}"#.utf8))
        check(built == Bundle.main.object(forInfoDictionaryKey: "HomebasePort") as? Int && Server.port(in: folder) == 8795, "the real app uses the port that setup saved, or else the port it was built with: \(Server.port(in: folder)), \(built)")
        let gone = Server.gone("/nowhere/homebase") ?? ""
        check(gone.contains("/nowhere/homebase anymore") && Server.gone(Server.folder) == nil, "when the folder is gone, the message names it: \(gone)")
        check(Server.logName == Server.id + ".demo.log" && Server.id.hasPrefix("local.homebase-app."), "with made-up data, an app writes next to its own log and not into it: \(Server.logName)")

        let dead = Server(FileManager.default.currentDirectoryPath + "/" + folder)  // its server.py is an empty file, so Python ends before it says anything
        let why = await withCheckedContinuation { done in dead.start { done.resume(returning: $0 ?? "nothing") } }
        check(why.hasPrefix("Homebase’s server didn’t start. Type ") && why.hasSuffix("/homebase demo in the terminal, and it’ll tell you why."), "when a server stops before it's ready, the message says how to find out why: \(why)")

        func reload() async throws -> Bool { try await js("window.old = true"); _ = command("r"); return try await holds("return !window.old && !!app.state.home && !!$('#page .home')") }
        let plain = try await reload()
        check(plain && shell.server.process?.processIdentifier == running, "⌘R with the same code keeps the server")
        // Each demo server has data of its own, so a colour picked on one is unknown to the next. While the old one still saves, it lives on for a second and more.
        for round in 1...3 {
            let was = shell.server.process?.processIdentifier
            try await js("""
                const {api} = await import('/js/ui.js');
                await app.change({accent: '#8a4b2a'});
                api('slow/save', {}).catch(() => {});
                await wait(100);
                """)
            shell.server.started = .distantPast  // as if its code were newer
            let fresh = try await reload(), now = shell.server.process, accent = try await js("return app.state.settings?.accent") as? String ?? "nothing"
            check(fresh && now?.isRunning == true && now?.processIdentifier != was && accent != "#8a4b2a", "⌘R after a change, \(round): a new server runs, and the page shows what comes from it (it came back: \(fresh), its color: \(accent))")
        }

        // Over another program ⌘R brings what is new in the rail, and leaves that program as it was.
        let own = (ProcessInfo.processInfo.environment["HOMEBASE_LOCAL"] ?? "") + "/pages/fresh", said = { (url: String) in Data(#"{"name": "Fresh", "says": "A program that came later", "url": "\#(url)"}"#.utf8) }
        try await go("graphs")
        let graphs = shell.tabs["graphs"]!.web
        _ = try await graphs.evaluateJavaScript("history.pushState(null, '', '/all/else'); 1")
        try FileManager.default.createDirectory(atPath: own, withIntermediateDirectories: true)
        FileManager.default.createFile(atPath: own + "/page.json", contents: said("http://127.0.0.1:1/"))
        try await js("window.old = true")
        _ = command("r")
        let came = try await holds("return !window.old && !!$('.rail [data-go=fresh]') && $('#page').className === 'at-graphs'")
        try await rest(0.5)
        check(came && shell.front == "graphs" && !graphs.isHidden && graphs.url?.path == "/all/else", "⌘R over another program brings in a new tab, and that program stays in front, right where it was: \(came), \(shell.front ?? "nothing"), \(graphs.url?.path ?? "nothing")")
        try await js("app.go('fresh')")
        let away = try await holds("return $('.lost p')?.innerText === 'Fresh isn’t running'")
        FileManager.default.createFile(atPath: own + "/page.json", contents: said(outside))
        try await js("window.old = true")
        _ = command("r")
        let there = try await holds("return !window.old && $('#page').className === 'at-fresh'")
        for _ in 0..<50 where shell.tabs["fresh"]?.web.isHidden != false { try await rest(0.1) }
        check(away && there && shell.tabs["fresh"]?.web.isHidden == false && shell.tabs["fresh"]?.web.url?.absoluteString == outside, "and one whose address was wrong opens at the right one after ⌘R: \(away), \(there), \(shell.tabs["fresh"]?.web.url?.absoluteString ?? "nothing")")
        FileManager.default.createFile(atPath: own + "/page.json", contents: said(outside + "all/graphs.html"))
        try await js("window.old = true")
        _ = command("r")
        _ = try await holds("return !window.old && $('#page').className === 'at-fresh'")
        for _ in 0..<50 where shell.tabs["fresh"]?.web.url?.path != "/all/graphs.html" { try await rest(0.1) }
        check(shell.tabs["fresh"]?.web.url?.path == "/all/graphs.html", "and at another place in the same program, once its page.json says so: \(shell.tabs["fresh"]?.web.url?.path ?? "nothing")")
        try FileManager.default.removeItem(atPath: own)
        try await go("home")

        // Another program can open a small window of its own.
        let small = Quiet(contentRect: NSRect(x: 0, y: 0, width: 480, height: 640), styleMask: [.titled], backing: .buffered, defer: true), page = shell.web()
        (small.isReleasedWhenClosed, small.contentView) = (false, page)
        small.makeFirstResponder(page)
        shell.popups[page] = (small, String(outside.dropLast()))
        page.load(URLRequest(url: URL(string: outside)!))
        func loaded() async throws -> Bool { for _ in 0..<100 { if (try? await page.evaluateJavaScript("!window.old && document.title === 'waiting'")) as? Bool == true { return true }; try await rest(0.1) }; return false }
        let opened = try await loaded()
        try await page.evaluateJavaScript("window.old = true")
        try await js("window.old = true")
        TestApp.small = small
        _ = command("r")
        let again = try await loaded(), ours = try await holds("return !window.old && !!app.state.home")
        (TestApp.small, shell.popups[page]) = (nil, nil)
        check(opened && again && ours, "⌘R in a pop-up reloads it, and our page behind it: \(opened) \(again) \(ours)")

        try await js("window.told = 0; addEventListener('homebase:updated', () => told++)")
        func front() { shell.applicationDidBecomeActive(Notification(name: NSApplication.didBecomeActiveNotification)) }
        front()
        try await rest(0.3)
        check(try await js("return told") as? Int == 0, "an app that hasn't changed says nothing")
        try FileManager.default.setAttributes([.modificationDate: Date() + 5], ofItemAtPath: Bundle.main.executablePath!)
        front()
        check(try await holds("return told === 1"), "the page hears about a newer app on the disk when the user comes back to it")

        // Opening again waits for this app to be gone. A stand-in dies here, and a stand-in opens.
        let dying = Process(), sign = "\(folder)/opened"
        (dying.executableURL, dying.arguments) = (URL(fileURLWithPath: "/bin/sleep"), ["1.5"])
        try dying.run()
        try Shell.after(dying.processIdentifier, run: ["/usr/bin/touch", sign])
        try await rest(0.7)
        let early = FileManager.default.fileExists(atPath: sign)
        for _ in 0..<60 where !FileManager.default.fileExists(atPath: sign) { try await rest(0.1) }
        check(!early && !dying.isRunning && FileManager.default.fileExists(atPath: sign), "it only opens again once the old one is gone")
    }

    /// After the Mac wakes, and when the day turns, the page asks for the events again.
    private func events() async throws {
        try await js("window.asked = 0; addEventListener('homebase:events', () => asked++)")
        NSWorkspace.shared.notificationCenter.post(name: NSWorkspace.didWakeNotification, object: nil)
        check(try await holds("return asked === 1"), "waking up asks for the events again")
        NotificationCenter.default.post(name: .NSCalendarDayChanged, object: nil)
        check(try await holds("return asked === 2"), "and so does a new day")
        try await go("home")
        let kept = try await js("const {saved} = await (await import('/js/quick.js')).add('haircut tomorrow 3pm'), {later} = await (await fetch('/api/home')).json(); return [saved, later.items.some(e => e.title === 'Haircut'), !!$('[data-connect]')]") as? [Bool]
        check(kept == [true, true, false], "the demo keeps events in its own calendar, and doesn't ask for anyone's: \(kept ?? [])")
        let event = EKEvent(eventStore: EKEventStore()), noon = Date(timeIntervalSince1970: 1_797_000_000)  // made here and never saved, so no calendar is touched
        (event.startDate, event.endDate) = (noon, noon + 3600)
        Calendar.move(event, by: 30)
        check(event.startDate == noon + 1800 && event.endDate == noon + 5400, "30 min later moves an event 30 minutes later, and it stays as long")
    }

    /// The page hears when the Mac turns dark or light, and what it is now, whatever Homebase wears itself.
    private func look() async throws {
        let was = NSApp.appearance
        try await js("window.looked = 0; addEventListener('homebase:look', () => looked++)")
        for (name, says) in [(NSAppearance.Name.darkAqua, "dark"), (.aqua, "light")] {
            let heard = try await js("return looked") as? Int ?? 0
            NSApp.appearance = NSAppearance(named: name)  // as if it had been changed in System Settings
            let told = try await holds("return looked > \(heard)")
            var got: [String] = []
            for dark in [true, false] { got.append(try await js("return (await (await import('/js/bridge.js')).call('look', {dark, bg: '#121924'})).mac", ["dark": dark]) as? String ?? "nothing") }
            check(told && got == [says, says], "the Mac turns \(says): the page hears about it (\(told)) and reads \(got)")
        }
        NSApp.appearance = was
        try await js("app.dress()")
    }

    /// Leaves a picture to look at in build/shots.
    private func picture(_ image: NSImage, _ name: String) throws {
        try FileManager.default.createDirectory(atPath: "build/shots", withIntermediateDirectories: true)
        try NSBitmapImageRep(data: image.tiffRepresentation!)!.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "build/shots/\(name).png"))
    }
    private func picture(_ view: NSView, _ name: String) throws {
        let image = view.bitmapImageRepForCachingDisplay(in: view.bounds)!, all = NSImage(size: view.bounds.size)
        view.cacheDisplay(in: view.bounds, to: image)
        all.addRepresentation(image)
        try picture(all, name)
    }
}

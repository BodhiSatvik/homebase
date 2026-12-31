// Quick add over whatever app is in front: a chord that works anywhere, and a small panel that leaves that app in front.
// What the typed words become, and saving them, is asked of Homebase's own page (web/js/quick.js), so those rules stand in one place.
import AppKit
import Carbon.HIToolbox
import WebKit

/// What opens it. macOS can't say whether another app listens to the same keys, so the user can pick.
enum Chord: String, CaseIterable {
    case optionCommandK = "option-command-k", controlSpace = "control-space", off
    var name: String { switch self { case .optionCommandK: "⌥⌘K"; case .controlSpace: "⌃Space"; case .off: "Off" } }
    var keys: (code: Int, with: Int)? { switch self { case .optionCommandK: (kVK_ANSI_K, optionKey | cmdKey); case .controlSpace: (kVK_Space, controlKey); case .off: nil } }
}

/// It has the keyboard while the app that was open stays in front, and gives it back by closing. While it only says something, a click on it takes nothing.
class QuickPanel: NSPanel {
    override var canBecomeKey: Bool { initialFirstResponder?.isHidden == false }
    override func noResponder(for selector: Selector) {}  // as in Quiet
    override func doCommand(by selector: Selector) {}
    /// The menu bar on the screen is another app's, so only the editing keys count here, and those a text field knows by itself, as ⌘⌫ and ⌘←. Else ⌘Q would quit Homebase.
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        guard event.modifierFlags.contains(.command) else { return super.performKeyEquivalent(with: event) }
        let edit = NSApp.mainMenu?.items.first { $0.submenu?.title == "Edit" }?.submenu
        if edit?.performKeyEquivalent(with: event) != true { (firstResponder as? NSTextView)?.interpretKeyEvents([event]) }
        return true
    }
}

@MainActor final class Quick: NSObject, NSTextFieldDelegate, NSWindowDelegate {
    let panel = QuickPanel(contentRect: NSRect(x: 0, y: 0, width: 620, height: 60), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
    let field = NSTextField(), list = NSStackView(), note = NSTextField(wrappingLabelWithString: "")
    private let page: WKWebView
    private var rows: [[String: Any]] = [], seen: String?  // what the typed words become, and the words that was read from
    private var colours: [String: NSColor] = [:]
    private var hot: EventHotKeyRef?, hush: DispatchWorkItem?

    init(_ page: WKWebView) {
        self.page = page
        super.init()
        build()
        var pressed = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, me in
            MainActor.assumeIsolated { Unmanaged<Quick>.fromOpaque(me!).takeUnretainedValue().toggle() }
            return noErr
        }, 1, &pressed, Unmanaged.passUnretained(self).toOpaque(), nil)
        try? listen(to: chord)
    }

    // MARK: the chord

    /// The demo starts without one, or it would answer keys meant for the real one. So does the app beside another Homebase, because macOS hands the same keys to both. From the first start on it is written down.
    var chord: Chord { UserDefaults.standard.string(forKey: "chord").flatMap(Chord.init) ?? (Server.demo || Quick.beside() ? .off : .optionCommandK) }

    /// Whether another Homebase is installed, by the ids of the apps in that folder.
    static func beside(in folder: URL = FileManager.default.homeDirectoryForCurrentUser.appending(path: "Applications")) -> Bool {
        let ids = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil))?.compactMap { Bundle(url: $0)?.bundleIdentifier } ?? []
        return ids.contains { $0.contains("homebase") && $0 != Server.id }
    }

    var listening: Bool { hot != nil }

    /// The old chord goes only once macOS has given the new one.
    func listen(to chord: Chord) throws {
        guard chord != self.chord || hot == nil else { return }
        var fresh: EventHotKeyRef?
        if let (code, with) = chord.keys, RegisterEventHotKey(UInt32(code), UInt32(with), EventHotKeyID(signature: 0x484d4253, id: 1), GetApplicationEventTarget(), 0, &fresh) != noErr {
            throw Refusal("macOS wouldn’t give Homebase \(chord.name). Pick another one")
        }
        if let hot { UnregisterEventHotKey(hot) }
        hot = fresh
        UserDefaults.standard.set(chord.rawValue, forKey: "chord")
    }

    // MARK: opening and closing

    @objc func toggle() { if panel.isVisible, !field.isHidden { panel.orderOut(nil) } else { open() } }

    private func open() {
        hush?.cancel()
        (field.isHidden, note.isHidden) = (false, true)
        field.stringValue = UserDefaults.standard.string(forKey: "words") ?? ""  // words from another time: typing replaces them
        show()
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(field)
        Task { await read() }
    }

    /// Says what went wrong for a few seconds, and leaves the keyboard where it is.
    private func tell(_ why: String) {
        note.stringValue = why
        note.isHidden = false
        NSAccessibility.post(element: NSApp!, notification: .announcementRequested, userInfo: [.announcement: why, .priority: NSAccessibilityPriorityLevel.high.rawValue])
        if panel.isVisible { return draw() }
        field.isHidden = true
        rows = []
        show()
        panel.orderFrontRegardless()
        let work = DispatchWorkItem { [weak self] in self?.panel.orderOut(nil) }
        hush = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 7, execute: work)
    }

    func windowDidResignKey(_ note: Notification) { panel.orderOut(nil) }  // the user clicked somewhere else. The words are kept

    /// On the display with the pointer, a fifth from the top.
    private func show() {
        let screen = (NSScreen.screens.first { NSMouseInRect(NSEvent.mouseLocation, $0.frame, false) } ?? NSScreen.main ?? NSScreen.screens[0]).frame
        panel.setFrameTopLeftPoint(NSPoint(x: (screen.midX - panel.frame.width / 2).rounded(), y: (screen.maxY - screen.height * 0.2).rounded()))
        draw()
    }

    // MARK: the words

    func controlTextDidChange(_ note: Notification) {
        UserDefaults.standard.set(field.stringValue, forKey: "words")
        Task { await read() }
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy command: Selector) -> Bool {
        switch command {
        case #selector(NSResponder.insertNewline(_:)), #selector(NSResponder.insertNewlineIgnoringFieldEditor(_:)): Task { await add() }
        case #selector(NSResponder.cancelOperation(_:)): panel.orderOut(nil)
        case #selector(NSResponder.deleteBackward(_:)) where textView.string.isEmpty: break  // macOS would beep
        case #selector(NSResponder.insertTab(_:)), #selector(NSResponder.insertBacktab(_:)): break  // there is no other field, and coming back to this one selects the words, so the next letter would wipe them
        default: return false
        }
        return true
    }

    private func ask(_ script: String, _ text: String) async throws -> [String: Any] {
        try await page.callAsyncJavaScript("const quick = await import('/js/quick.js'); " + script, arguments: ["text": text], in: nil, contentWorld: .page) as? [String: Any] ?? [:]
    }

    private func read() async {
        let text = field.stringValue
        do {
            let got = try await ask("""
                const look = getComputedStyle(document.documentElement), names = ['card', 'ink', 'ink2', 'need'];
                return {rows: await quick.preview(text), colours: Object.fromEntries(names.map(n => [n, look.getPropertyValue('--' + n).trim()]))};
                """, text)
            guard text == field.stringValue else { return }  // more was typed meanwhile, and that is being read too
            (rows, seen) = (got["rows"] as? [[String: Any]] ?? [], text)
            colours = (got["colours"] as? [String: String] ?? [:]).compactMapValues(NSColor.init(hex:))
            note.isHidden = true
            draw()
        } catch { (rows, seen) = ([], nil); tell("Homebase isn’t ready yet. Your words are still here") }
    }

    private func add() async {
        await read()
        let text = field.stringValue
        guard seen == text, !rows.isEmpty, rows.allSatisfy({ $0["ok"] as? Bool == true }) else { return }
        keep("")
        rows = []
        panel.orderOut(nil)  // at once: a save can take a moment
        do {
            if let why = try await ask("return await quick.add(text)", text)["why"] as? String, !why.isEmpty { tell("Not saved: \(why). Your words are still in quick add") }
        } catch {
            // ⌘R took the page away while it waited for the answer. The save itself goes on, and words kept here would be saved twice.
            if "\((error as NSError).userInfo)".contains("no longer reachable") { return }
            keep([text, field.stringValue].filter { !$0.isEmpty }.joined(separator: ", "))
            tell("Not saved: Homebase isn’t answering. Your words are still here")
        }
    }

    private func keep(_ words: String) {
        field.stringValue = words
        UserDefaults.standard.set(words, forKey: "words")
    }

    // MARK: how it looks

    private func build() {
        panel.delegate = self
        panel.title = "Quick add"
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        (panel.hidesOnDeactivate, panel.canHide, panel.isExcludedFromWindowsMenu, panel.isReleasedWhenClosed) = (false, false, true, false)
        (panel.isOpaque, panel.backgroundColor, panel.hasShadow, panel.animationBehavior) = (false, .clear, true, .none)
        field.delegate = self
        panel.initialFirstResponder = field
        field.setAccessibilityLabel("Quick add")
        field.font = .systemFont(ofSize: 17)
        (field.isBordered, field.drawsBackground, field.focusRingType) = (false, false, .none)
        (field.cell as? NSTextFieldCell)?.usesSingleLineMode = true
        (field.cell as? NSTextFieldCell)?.isScrollable = true
        note.font = .systemFont(ofSize: 13)
        let all = NSStackView(views: [field, note, list])
        for stack in [all, list] { (stack.orientation, stack.alignment, stack.spacing) = (.vertical, .leading, 10) }
        all.edgeInsets = NSEdgeInsets(top: 18, left: 20, bottom: 18, right: 20)
        all.wantsLayer = true
        all.layer?.cornerRadius = 18
        all.layer?.borderWidth = 1
        panel.contentView = all
        for part in [field, note, list] { part.widthAnchor.constraint(equalToConstant: 580).isActive = true }
    }

    private func draw() {
        panel.appearance = page.window?.appearance
        let ink = colours["ink"] ?? .labelColor, ink2 = colours["ink2"] ?? .labelColor
        func words(_ text: String, _ size: CGFloat, _ weight: NSFont.Weight, _ colour: NSColor) -> NSTextField {
            let label = NSTextField(labelWithString: text)
            (label.font, label.textColor, label.lineBreakMode) = (.systemFont(ofSize: size, weight: weight), colour, .byTruncatingTail)
            label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            return label
        }
        list.arrangedSubviews.forEach { $0.removeFromSuperview() }
        for row in rows.prefix(rows.count > 6 ? 5 : 6) {
            func text(_ key: String) -> String { row[key] as? String ?? "" }
            let left = NSStackView(views: [words(text("title"), 14, .medium, ink), words(text("detail"), 12, .regular, ink2)]), kind = words(text("kind"), 12, .regular, ink2)
            (left.orientation, left.alignment, left.spacing) = (.vertical, .leading, 1)
            kind.setContentCompressionResistancePriority(.required, for: .horizontal)
            kind.setContentHuggingPriority(.required, for: .horizontal)
            let line = NSStackView()
            line.addView(left, in: .leading)
            line.addView(kind, in: .trailing)
            list.addArrangedSubview(line)
            line.widthAnchor.constraint(equalTo: list.widthAnchor).isActive = true
        }
        if rows.count > 6 { list.addArrangedSubview(words("and \(rows.count - 5) more", 12, .regular, ink2)) }
        list.isHidden = rows.isEmpty
        (field.textColor, note.textColor) = (ink, colours["need"] ?? .labelColor)
        field.placeholderAttributedString = NSAttributedString(string: "gym 7am tomorrow, stretch, call the dentist", attributes: [.foregroundColor: ink2, .font: field.font!])
        let all = panel.contentView!
        all.layer?.backgroundColor = (colours["card"] ?? .windowBackgroundColor).cgColor
        all.layer?.borderColor = ink.withAlphaComponent(0.1).cgColor
        let top = panel.frame.maxY, size = all.fittingSize
        panel.setFrame(NSRect(x: panel.frame.minX, y: top - size.height, width: 620, height: size.height), display: true)
        panel.invalidateShadow()
    }
}

extension NSColor {
    /// "#15212a", as the page writes its colours.
    convenience init?(hex: String) {
        guard hex.count == 7, let rgb = Int(hex.dropFirst(), radix: 16) else { return nil }
        self.init(srgbRed: Double(rgb >> 16 & 255) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255, alpha: 1)
    }
}

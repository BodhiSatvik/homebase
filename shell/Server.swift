// Homebase's own server, run as a child of the app. It quits when the app does, even if the app crashes.
import Foundation

final class Server {
    static let demo = CommandLine.arguments.contains("--demo")  // invented data on another port, so it can run beside any other Homebase
    static let folder = Bundle.main.object(forInfoDictionaryKey: "HomebaseFolder") as? String ?? ""
    /// A demo gets a free one from whoever starts it. Opened again by itself it takes one of those macOS leaves to anybody.
    static let port = demo ? Int(ProcessInfo.processInfo.environment["HOMEBASE_PORT"] ?? "") ?? .random(in: 49152...65535) : port(in: folder)
    /// What setup wrote into local/config.json, or what held when this app was built.
    static func port(in folder: String) -> Int {
        let setup = (try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: folder + "/local/config.json")))) as? [String: Any]
        return setup?["port"] as? Int ?? Bundle.main.object(forInfoDictionaryKey: "HomebasePort") as? Int ?? 0
    }
    static let id = Bundle.main.bundleIdentifier ?? "", logName = (demo && !id.hasSuffix(".demo") ? id + ".demo" : id) + ".log"
    static let log = FileManager.default.homeDirectoryForCurrentUser.appending(path: "Library/Logs/\(logName)").path
    static let origin = "http://127.0.0.1:\(port)"
    let at: String  // the folder it runs from
    init(_ at: String = Server.folder) { self.at = at }
    private(set) var process: Process?  // held, because its pipe tells the server that the app is still here
    private var starts: [Date] = []
    private var quitting = false
    var started = Date()

    static func written(_ path: String) -> Date { (try? FileManager.default.attributesOfItem(atPath: path)[.modificationDate] as? Date) ?? .distantPast }

    /// Whether something it reads only as it starts is newer than the server that runs: its code, what setup wrote down, and the user's own pages. One whose page.json was wrong was left out whole, so that file counts too.
    func changed(in other: String? = nil) -> Bool {
        let folder = other ?? Server.folder, list = { (try? FileManager.default.contentsOfDirectory(atPath: folder + $0)) ?? [] }
        let ours = list("/hb").filter { $0.hasSuffix(".py") || $0.hasSuffix(".json") }.map { "/hb/" + $0 }, own = list("/local/pages").flatMap { ["/local/pages/\($0)/server.py", "/local/pages/\($0)/page.json"] }
        return (["/server.py", "/local/config.json"] + ours + own).contains { Server.written(folder + $0) > started }
    }

    /// A new one in place of the one that runs, which first saves what was just added and then ends by itself.
    func renew(_ answer: @escaping (String?) -> Void) {
        let old = process
        process = nil
        try? (old?.standardInput as? Pipe)?.fileHandleForWriting.close()
        start(answer)
    }

    /// What to say when there is no Homebase at this place any more.
    static func gone(_ folder: String) -> String? {
        FileManager.default.fileExists(atPath: folder + "/server.py") ? nil : "Homebase’s folder isn’t at \((folder as NSString).abbreviatingWithTildeInPath) anymore. Put it back, or run ./homebase setup in the new place."
    }

    /// ./homebase by its whole path, to be pasted into a terminal, as hb/config.py writes it.
    static let command: String = {
        let at = folder + "/homebase"
        return at.range(of: "[^A-Za-z0-9_@%+=:,./-]", options: .regularExpression) == nil ? (at as NSString).abbreviatingWithTildeInPath : "'" + at.replacingOccurrences(of: "'", with: "'\"'\"'") + "'"
    }()
    /// Why there is no server. One that never got ready may have written nothing down, as when an update of macOS took Python away. The same start in a terminal says it.
    static func why(ready: Bool) -> String {
        ready ? "Homebase’s server stopped. What went wrong is in ~/Library/Logs/\(logName)." : "Homebase’s server didn’t start. Type \(command) \(demo ? "demo" : "run") in the terminal, and it’ll tell you why."
    }

    /// `answer` gets nil each time the server is ready, or why it isn't. After a crash it starts again, up to three times a minute.
    /// One that has just ended may still have the port, so a taken one is tried again for a moment.
    func start(until: Date = Date() + 3, _ answer: @escaping (String?) -> Void) {
        if let gone = Server.gone(at) { return DispatchQueue.main.async { answer(gone) } }
        started = Date()
        starts = starts.filter { $0.timeIntervalSinceNow > -60 } + [Date()]
        let child = Process(), out = Pipe()
        child.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        child.arguments = [at + "/server.py", "--with-app"] + (Server.demo ? ["--demo"] : []) + (SelfTest.on ? [] : ["--log", Server.log])
        child.currentDirectoryURL = URL(fileURLWithPath: at)
        child.environment = ProcessInfo.processInfo.environment.merging(["HOMEBASE_PORT": "\(Server.port)"]) { $1 }
        child.standardInput = Pipe()  // never written to: it closes when this app ends, however it ends, and the server stops
        child.standardOutput = out
        child.standardError = SelfTest.on ? FileHandle.standardError : FileHandle.nullDevice  // the server writes its log itself, without names or words. What else it and its children say is for nobody
        var ready = false
        // Only our own child can write to this pipe, so "ready" means the port is ours and not another program's.
        out.fileHandleForReading.readabilityHandler = { pipe in
            let said = String(decoding: pipe.availableData, as: UTF8.self)
            if said.isEmpty { pipe.readabilityHandler = nil }
            if said.contains("ready") { DispatchQueue.main.async { ready = true; answer(nil) } }
        }
        child.terminationHandler = { [weak self] ended in
            DispatchQueue.main.async {
                guard let self, !self.quitting, self.process === ended else { return }
                if ended.terminationStatus == 48, Date() < until {
                    self.starts.removeLast()
                    return DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.start(until: until, answer) }
                }
                if ended.terminationStatus == 48 { return answer("Another program is using port \(Server.port), so Homebase can’t start. Quit it, then try again.") }
                if ready, self.starts.count < 3 { return self.start(answer) }
                answer(Server.why(ready: ready))
            }
        }
        do { try child.run(); process = child } catch { DispatchQueue.main.async { answer("Homebase can’t start its server: \(error.localizedDescription)") } }
    }

    /// The server ends by itself once this app is gone and it has written what was just added.
    func stop() { quitting = true }
}

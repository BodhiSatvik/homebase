// The user's calendar, through the Mac's own Calendar. Reads whole days; writes only what the user typed or ticked.
import AppKit
import EventKit

final class Calendar {
    private var store = EKEventStore()
    private let line = DispatchQueue(label: "homebase.calendar")  // EventKit objects stay on one queue
    private var added = Set<String>()  // only events this run of the app made can be taken back out
    var onChange: (() -> Void)?
    private var settle: DispatchWorkItem?

    init() {
        NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: nil, queue: .main) { [weak self] _ in
            // One edit arrives as a burst of these.
            self?.settle?.cancel()
            let work = DispatchWorkItem { self?.onChange?() }
            self?.settle = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: work)
        }
    }

    private var access: String {
        switch EKEventStore.authorizationStatus(for: .event) {
        case .fullAccess: return "granted"
        case .notDetermined: return "ask"
        default: return "denied"
        }
    }

    private func run<T>(_ work: @escaping () throws -> T) async throws -> T {
        try await withCheckedThrowingContinuation { done in line.async { done.resume(with: Result(catching: work)) } }
    }

    func status() async throws -> [String: Any] {
        guard access == "granted" else { return ["access": access, "calendars": []] }
        return try await run { [self] in
            ["access": access, "calendars": store.calendars(for: .event).map {
                ["id": $0.calendarIdentifier, "title": $0.title, "account": $0.source?.title ?? "", "color": hex($0.color), "writable": $0.allowsContentModifications] }]
        }
    }

    /// Asks the first time. macOS never asks twice, so after a no this opens the setting that has to be changed.
    func ask() async throws -> [String: Any] {
        if access == "ask" {
            _ = try? await store.requestFullAccessToEvents()
            store = EKEventStore()  // one made before the answer keeps seeing nothing
        } else if access == "denied" {
            _ = await MainActor.run { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars")!) }
        }
        return try await status()
    }

    func events(from: String, to: String) async throws -> [String: Any] {
        try await run { [self] in
            let first = try day(from), last = try day(to), end = Foundation.Calendar.current.date(byAdding: .day, value: 1, to: last)!
            guard end > first, end.timeIntervalSince(first) < 70 * 86400 else { throw Refusal("That’s too long a stretch") }
            return ["at": stamp(Date()), "items": store.events(matching: store.predicateForEvents(withStart: first, end: end, calendars: nil)).map(row)]
        }
    }

    func add(title: String, start: String, end: String, repeats: String?, calendar id: String?) async throws -> [String: Any] {
        try await run { [self] in
            let event = EKEvent(eventStore: store)
            event.title = title
            event.startDate = try minute(start)
            event.endDate = try minute(end)
            guard event.endDate > event.startDate else { throw Refusal("It ends before it starts") }
            // A full sync can give the calendars new ids. Then the user picks again, because a guess could put it in the wrong one.
            guard let calendar = id == nil ? store.defaultCalendarForNewEvents : store.calendar(withIdentifier: id!), calendar.allowsContentModifications
            else { throw Refusal("Pick a calendar for new events in Settings") }
            event.calendar = calendar
            switch repeats {
            case "daily": event.addRecurrenceRule(EKRecurrenceRule(recurrenceWith: .daily, interval: 1, end: nil))
            case "weekly": event.addRecurrenceRule(EKRecurrenceRule(recurrenceWith: .weekly, interval: 1, end: nil))
            case "weekdays":
                let days = [EKWeekday.monday, .tuesday, .wednesday, .thursday, .friday].map(EKRecurrenceDayOfWeek.init)
                event.addRecurrenceRule(EKRecurrenceRule(recurrenceWith: .weekly, interval: 1, daysOfTheWeek: days, daysOfTheMonth: nil, monthsOfTheYear: nil,
                                                         weeksOfTheYear: nil, daysOfTheYear: nil, setPositions: nil, end: nil))
            default: break
            }
            try store.save(event, span: .futureEvents, commit: true)
            added.insert(key(event))
            return ["id": key(event), "calendar": calendar.title]
        }
    }

    func undo(ids: [String]) async throws -> [String: Any] {
        try await run { [self] in
            for id in ids where added.contains(id) {
                guard let event = find(id) else { throw Refusal("Homebase can’t find that event anymore. Check your calendar") }
                try store.remove(event, span: .futureEvents, commit: true)
                added.remove(id)
            }
            return [:]
        }
    }

    /// Moves exactly the occurrences named, today's and no other day's. Each is checked again here, not only on the page.
    func shift(ids: [String], minutes: Int) async throws -> [String: Any] {
        guard minutes != 0, abs(minutes) <= 60 else { throw Refusal("Events can only move by up to an hour") }
        return try await run { [self] in
            var moved: [[String: Any]] = [], kept: [[String: Any]] = []
            for id in ids {
                guard let event = find(id) else { kept.append(["id": id, "title": "An event", "why": "it has changed in the calendar"]); continue }
                let title = name(event)
                // Undo brings an event back to a time that may just have passed, so only a move to later needs it unstarted.
                if let why = stays(event), !(minutes < 0 && why == started) { kept.append(["id": id, "title": title, "why": why]); continue }
                Calendar.move(event, by: minutes)
                do {
                    try store.save(event, span: .thisEvent, commit: true)
                    moved.append(["id": key(event), "title": title])
                } catch { kept.append(["id": id, "title": title, "why": error.localizedDescription]) }
            }
            return ["moved": moved, "kept": kept]
        }
    }

    static func move(_ event: EKEvent, by minutes: Int) {
        event.startDate += Double(minutes * 60)
        event.endDate += Double(minutes * 60)
    }

    // MARK: one event

    private let started = "it already started"

    private func stays(_ e: EKEvent) -> String? {
        if e.isAllDay { return "all day" }
        if e.startDate <= Date() { return started }
        if !e.calendar.allowsContentModifications { return "that calendar is read-only" }
        if (e.attendees ?? []).contains(where: { !$0.isCurrentUser }) { return "other people are invited" }
        return nil
    }

    private func name(_ e: EKEvent) -> String { e.title.flatMap { $0.isEmpty ? nil : $0 } ?? "Untitled" }

    /// Every occurrence of a repeating event shares one identifier, so the occurrence's own date is half of the id.
    /// One that was moved by itself gets "/RID=…" added to its identifier; without it, the id is the same before and after.
    private func key(_ e: EKEvent) -> String {
        let shared = (e.eventIdentifier ?? e.calendarItemIdentifier).components(separatedBy: "/RID=")[0], repeating = e.hasRecurrenceRules || e.isDetached
        return "\(shared)|\(Int((repeating ? e.occurrenceDate ?? e.startDate : e.startDate).timeIntervalSince1970))"
    }

    private func find(_ id: String) -> EKEvent? {
        guard let bar = id.lastIndex(of: "|"), let at = TimeInterval(id[id.index(after: bar)...]) else { return nil }
        let date = Date(timeIntervalSince1970: at)  // an occurrence moved earlier or later still keeps its first date, so look a day around
        return store.events(matching: store.predicateForEvents(withStart: date - 86400, end: date + 2 * 86400, calendars: nil)).first { key($0) == id }
    }

    private func row(_ e: EKEvent) -> [String: Any] {
        // All-day events end on the day after, as Google writes them.
        let end = e.isAllDay ? String(stamp(Foundation.Calendar.current.date(byAdding: .day, value: 1, to: Foundation.Calendar.current.startOfDay(for: e.endDate - 1))!).prefix(10)) : stamp(e.endDate)
        return ["id": key(e), "title": name(e), "start": e.isAllDay ? String(stamp(e.startDate).prefix(10)) : stamp(e.startDate), "end": end, "allDay": e.isAllDay,
                "calendar": e.calendar.title, "calendarId": e.calendar.calendarIdentifier, "color": hex(e.calendar.color), "location": e.location ?? "",
                "url": e.url?.absoluteString ?? "", "stays": stays(e) ?? NSNull()]
    }

    // MARK: times: the local clock with its offset, as the server writes them

    private func format(_ pattern: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = pattern
        return f
    }
    private func stamp(_ d: Date) -> String { format("yyyy-MM-dd'T'HH:mm:ssxxx").string(from: d) }
    private func day(_ s: String) throws -> Date { try format("yyyy-MM-dd").date(from: s) ?? { throw Refusal("That isn’t a day") }() }
    private func minute(_ s: String) throws -> Date { try format("yyyy-MM-dd'T'HH:mm").date(from: s) ?? { throw Refusal("That isn’t a time") }() }
    private func hex(_ c: NSColor?) -> String {
        guard let c = c?.usingColorSpace(.sRGB) else { return "" }
        return String(format: "#%02x%02x%02x", Int(round(c.redComponent * 255)), Int(round(c.greenComponent * 255)), Int(round(c.blueComponent * 255)))
    }
}

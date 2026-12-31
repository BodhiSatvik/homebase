import Foundation

/// Something Homebase won't or can't do, in words for the user.
struct Refusal: LocalizedError {
    let errorDescription: String?
    init(_ why: String) { errorDescription = why }
}

/// An answer on its way to the page: JSON in one string, which bridge.js reads. Given a dictionary, WebKit puts one value in the place of another now and then: 8 of 1000 answers
/// reached the page damaged (2026-12-29).
func whole(_ answer: [String: Any]) -> String {
    guard JSONSerialization.isValidJSONObject(answer), let json = try? JSONSerialization.data(withJSONObject: answer) else { return #"{"error": "Homebase couldn’t put its answer into words"}"# }
    return String(decoding: json, as: UTF8.self)
}

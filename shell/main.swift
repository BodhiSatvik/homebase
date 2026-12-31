import AppKit

UserDefaults.standard.register(defaults: ["AppleShowScrollBars": "WhenScrolling"])  // or a mouse brings wide ones, which take their room from the page. What the user chooses in System Settings wins
let shell = MainActor.assumeIsolated { Shell() }
NSApplication.shared.delegate = shell
NSApplication.shared.setActivationPolicy(SelfTest.on ? .accessory : .regular)
NSApplication.shared.run()

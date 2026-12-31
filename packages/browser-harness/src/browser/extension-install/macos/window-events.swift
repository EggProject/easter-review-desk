import AppKit
import ApplicationServices
import Foundation

// Observe the entire Chrome application so a new picker or sheet is included.
func changed() {
    FileHandle.standardOutput.write(Data("change\n".utf8))
}

guard let pid = pid_t(CommandLine.arguments[1]), pid > 0 else { exit(EXIT_FAILURE) }
// Chrome can have a pid before its accessibility server accepts subscriptions.
guard let chrome = NSRunningApplication(processIdentifier: pid) else { exit(EXIT_FAILURE) }
if !chrome.isFinishedLaunching {
    let ready = chrome.observe(\.isFinishedLaunching, options: [.initial, .new]) { application, _ in
        if application.isFinishedLaunching { CFRunLoopStop(CFRunLoopGetMain()) }
    }
    withExtendedLifetime(ready) {
        if !chrome.isFinishedLaunching { CFRunLoopRun() }
    }
}
let app = AXUIElementCreateApplication(pid)
var observer: AXObserver?
guard AXObserverCreate(pid, { _, _, _, _ in changed() }, &observer) == .success,
      let source = observer else { exit(EXIT_FAILURE) }

var subscribed = false
for event in [kAXWindowCreatedNotification, kAXSheetCreatedNotification,
              kAXFocusedWindowChangedNotification, kAXTitleChangedNotification,
              kAXUIElementDestroyedNotification, kAXLayoutChangedNotification] {
    let result = AXObserverAddNotification(source, app, event as CFString, nil)
    if result == .success { subscribed = true }
}
guard subscribed else {
    FileHandle.standardError.write(Data("Cannot observe Chrome windows. Check macOS Accessibility access.\n".utf8))
    exit(EXIT_FAILURE)
}
CFRunLoopAddSource(CFRunLoopGetCurrent(), AXObserverGetRunLoopSource(source), .defaultMode)
changed()
CFRunLoopRun()

// clicks into the simulator's window with the Mac's mouse, so that the pauses between taps are real ones (the test driver leaves pauses without a finger out)
import Cocoa
let a = CommandLine.arguments
if a.count > 1 && a[1] == "win" {
  print("post access", CGPreflightPostEventAccess(), "trusted", AXIsProcessTrusted(), "screen", CGDisplayBounds(CGMainDisplayID()))
  for w in (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? [] {
    let o = w[kCGWindowOwnerName as String] as? String ?? "", b = w[kCGWindowBounds as String] as? [String: Double] ?? [:]
    print("WIN", o.replacingOccurrences(of: " ", with: "_"), w[kCGWindowLayer as String] as? Int ?? -1, Int(b["X"] ?? 0), Int(b["Y"] ?? 0), Int(b["Width"] ?? 0), Int(b["Height"] ?? 0))
  }
} else {
  let p = CGPoint(x: Double(a[1])!, y: Double(a[2])!), n = Int(a[3])!, gap = UInt32(a[4])! * 1000, hold = UInt32(a[5])! * 1000, s = CGEventSource(stateID: .hidSystemState)
  func post(_ t: CGEventType) { CGEvent(mouseEventSource: s, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap) }
  post(.mouseMoved); usleep(60000)
  for i in 0..<n { post(.leftMouseDown); usleep(hold); post(.leftMouseUp); if i < n - 1 { usleep(gap) } }
  usleep(30000)
}

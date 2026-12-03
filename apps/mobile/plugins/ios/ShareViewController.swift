// Echo's iOS share extension (D02-12). It keeps no UI and makes no network call: it writes what was shared as one
// small JSON file into the App Group container and closes, so the Share sheet returns at once. The app picks the
// files up the next time it is active (src/shareInbox.ts) and sends them through its offline outbox.
import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
  static let appGroup = "group.app.echo.mobile"
  static let maxText = 4000

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
    let title = items.first?.attributedContentText?.string
    let providers = items.flatMap { $0.attachments ?? [] }
    let group = DispatchGroup()
    // loadItem calls back on background queues, possibly at the same time, so results go into a locked box and are
    // read once every callback has finished (review finding 17).
    let found = Found()
    for p in providers {
      if p.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
        group.enter()
        p.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { item, _ in
          if let u = item as? URL, u.scheme == "https" { found.setURL(u.absoluteString) }
          group.leave()
        }
      } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
        group.enter()
        p.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { item, _ in
          if let s = item as? String { found.setText(String(s.prefix(Self.maxText))) }
          group.leave()
        }
      }
    }
    group.notify(queue: .main) { [weak self] in
      let (url, text) = found.read()
      Self.save(url: url, text: text, title: title)
      self?.extensionContext?.completeRequest(returningItems: [], completionHandler: nil)
    }
  }

  /// The first https link and the first text, written from any queue under a lock.
  final class Found: @unchecked Sendable {
    private let lock = NSLock()
    private var url: String?
    private var text: String?
    func setURL(_ v: String) { lock.lock(); defer { lock.unlock() }; if url == nil { url = v } }
    func setText(_ v: String) { lock.lock(); defer { lock.unlock() }; if text == nil { text = v } }
    func read() -> (String?, String?) { lock.lock(); defer { lock.unlock() }; return (url, text) }
  }

  /// One file per share, written atomically, so two quick shares never overwrite each other.
  static func save(url: String?, text: String?, title: String?) {
    guard url != nil || text != nil,
          let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else { return }
    let dir = root.appendingPathComponent("shares", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    var payload: [String: Any] = ["at": Date().timeIntervalSince1970 * 1000]
    if let url { payload["url"] = url }
    if let text { payload["text"] = text }
    if let title { payload["title"] = String(title.prefix(200)) }
    guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
    try? data.write(to: dir.appendingPathComponent("\(UUID().uuidString).json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
}

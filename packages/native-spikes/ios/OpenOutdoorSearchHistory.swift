import Foundation

/// Independent of hike and journal snapshots. Serialized on the map dataset queue.
enum OpenOutdoorSearchHistory {
  private static func file() throws -> URL {
    let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
      appropriateFor: nil, create: true).appendingPathComponent("LocalSearch", isDirectory: true)
    try OpenOutdoorFilePolicy.prepareDirectory(directory, protection: .complete)
    return directory.appendingPathComponent("recent.json")
  }

  static func read() throws -> String {
    let url = try file()
    guard FileManager.default.fileExists(atPath: url.path) else { return "[]" }
    let data = try Data(contentsOf: url)
    guard data.count <= 8192 else { throw CocoaError(.fileReadCorruptFile) }
    return String(decoding: data, as: UTF8.self)
  }

  static func save(_ payload: String) throws {
    let url = try file()
    let data = Data(payload.utf8)
    guard data.count <= 8192 else { throw CocoaError(.fileWriteUnknown) }
    let values = try JSONDecoder().decode([String].self, from: data)
    guard values.count <= 8 && values.allSatisfy({ $0.count <= 120 }) else { throw CocoaError(.fileWriteUnknown) }
    if values.isEmpty {
      if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
      return
    }
    try data.write(to: url, options: [.atomic, .completeFileProtection])
    try OpenOutdoorFilePolicy.apply(url, protection: .complete)
  }
}

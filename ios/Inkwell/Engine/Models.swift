import Foundation
import SwiftUI

// The engine's answers (see src/embed/api.ts).

struct FolderEntry: Decodable, Identifiable, Hashable {
  let path: String
  let name: String
  let kind: String
  let mtime: Double
  let count: Int
  let excerpt: String
  let bookmarked: Bool
  var id: String { path }
  var isFolder: Bool { kind == "folder" }
}

struct FolderListing: Decodable {
  let title: String
  let entries: [FolderEntry]
}

struct TaskItem: Decodable, Identifiable, Hashable {
  let id: String
  let path: String
  let line: Int
  let raw: String
  let text: String
  let page: String
  let done: Bool
  let priority: Int
  let due: String?
  let overdue: Bool

  var args: [String: Any] { ["path": path, "line": line, "raw": raw, "done": done] }
}

struct TodayData: Decodable {
  struct Daily: Decodable {
    let path: String
    let exists: Bool
    let text: String
    let hasTemplate: Bool
  }
  struct Recent: Decodable, Identifiable {
    let path: String
    let title: String
    let excerpt: String
    let mtime: Double
    var id: String { path }
  }
  struct Mark: Decodable, Identifiable {
    let path: String
    let title: String
    let kind: String
    var id: String { path }
  }
  let date: String
  let daily: Daily
  let due: [TaskItem]
  let recent: [Recent]
  let bookmarks: [Mark]
}

struct TasksData: Decodable {
  struct Group: Decodable, Identifiable {
    let id: String
    let title: String
    let tasks: [TaskItem]
  }
  let groups: [Group]
  let done: [TaskItem]
  let open: Int
}

struct SearchData: Decodable {
  struct Hit: Decodable, Identifiable {
    let path: String
    let title: String
    let folder: String
    let snippet: [String]?
    let reason: String?
    var id: String { path }
  }
  struct Tag: Decodable, Identifiable {
    let tag: String
    let count: Int
    var id: String { tag }
  }
  let hits: [Hit]
  let tags: [Tag]
}

struct PageInfo: Decodable {
  struct Heading: Decodable, Identifiable {
    let level: Int
    let text: String
    let nth: Int
    var id: String { "\(level):\(text):\(nth)" }
  }
  struct Ref: Decodable, Identifiable {
    let path: String
    let title: String
    var id: String { path }
  }
  struct Link: Decodable, Identifiable {
    let target: String
    let path: String?
    let title: String
    var id: String { path ?? "?" + target }
  }
  let title: String
  let folder: String
  let outline: [Heading]
  let backlinks: [Ref]
  let links: [Link]
  let tags: [String]
  let bookmarked: Bool
  let words: Int
  let mtime: Double
}

struct TemplateItem: Decodable, Identifiable {
  let path: String
  let name: String
  var id: String { path }
}

struct Version: Decodable, Identifiable {
  let id: Double
  let time: Double
  let words: Int
  let content: String
}

struct EngineSettings: Decodable {
  struct Skin: Decodable, Identifiable {
    let id: String
    let name: String
    let description: String
    let swatch: [String]
    let colorScheme: String?
  }
  struct Prefs: Decodable {
    var calloutType: String
    var calloutTitled: Bool
    var calloutFold: String
    var toggleCollapsed: Bool
    var newPageIn: String
    var spellcheck: Bool
  }
  let skin: String
  let scheme: String
  let effective: String
  let forced: String?
  let accent: String
  let background: String?
  let text: String?
  let skins: [Skin]
  let prefs: Prefs
  let theme: ThemeTokens?

  var colorScheme: ColorScheme { effective == "dark" ? .dark : .light }
  var accentColor: Color { Color(css: accent) ?? .accentColor }
  var backgroundColor: Color? { background.flatMap { Color(css: $0) } }
}

/// CSS design tokens of the active skin (src/embed/api.ts themeTokens).
struct ThemeTokens: Decodable, Equatable {
  let bg: String
  let elevated: String
  let subtle: String
  let text: String
  let text2: String
  let text3: String
  let border: String
  let borderStrong: String
  let accent: String
  let accentText: String
  let accentSoft: String
  let active: String?
  let tagText: String
  let fontUi: String
  let fontDisplay: String
  let radius: Double
}

struct VaultStat: Decodable {
  let opened: Double
  let pages: Int
  let folders: Int
  let recent: [String]
}

struct ToastItem: Identifiable, Equatable {
  let id: Int
  let message: String
  let action: String?
  let tone: String?
}

/// Any JSON value (for calls whose answer isn't needed).
enum JSONValue: Decodable {
  case null, bool(Bool), number(Double), string(String), array([JSONValue]), object([String: JSONValue])

  init(from decoder: Decoder) throws {
    let c = try decoder.singleValueContainer()
    if c.decodeNil() { self = .null }
    else if let b = try? c.decode(Bool.self) { self = .bool(b) }
    else if let n = try? c.decode(Double.self) { self = .number(n) }
    else if let s = try? c.decode(String.self) { self = .string(s) }
    else if let a = try? c.decode([JSONValue].self) { self = .array(a) }
    else { self = .object(try c.decode([String: JSONValue].self)) }
  }
}

extension Color {
  /// Reads "#rrggbb", "#rgb" or "rgb(r, g, b[, a])".
  init?(css: String) {
    let s = css.trimmingCharacters(in: .whitespaces).lowercased()
    if s.hasPrefix("#") {
      var hex = String(s.dropFirst())
      if hex.count == 3 { hex = hex.map { "\($0)\($0)" }.joined() }
      guard hex.count >= 6, let v = UInt64(hex.prefix(6), radix: 16) else { return nil }
      self = Color(.sRGB, red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
      return
    }
    if s.hasPrefix("rgb") {
      let nums = s.drop(while: { $0 != "(" }).dropFirst().prefix(while: { $0 != ")" })
        .split(whereSeparator: { $0 == "," || $0 == " " || $0 == "/" })
        .compactMap { Double($0) }
      guard nums.count >= 3 else { return nil }
      if nums.count > 3, nums[3] == 0 { return nil }
      self = Color(.sRGB, red: nums[0] / 255, green: nums[1] / 255, blue: nums[2] / 255, opacity: nums.count > 3 ? nums[3] : 1)
      return
    }
    return nil
  }
}

/// "Just now", "5 min ago", "Yesterday", "3 Nov".
func ago(_ ms: Double) -> String {
  let d = Date().timeIntervalSince1970 - ms / 1000
  if d < 60 { return "Just now" }
  if d < 3600 { return "\(Int((d / 60).rounded())) min ago" }
  if d < 86400 { return "\(Int((d / 3600).rounded())) h ago" }
  if d < 172800 { return "Yesterday" }
  return Date(timeIntervalSince1970: ms / 1000).formatted(.dateTime.day().month(.abbreviated))
}

func nameOf(_ path: String) -> String {
  let last = path.split(separator: "/").last.map(String.init) ?? path
  for ext in [".md", ".base", ".canvas"] where last.lowercased().hasSuffix(ext) {
    return String(last.dropLast(ext.count))
  }
  return last
}

func parentOf(_ path: String) -> String {
  guard let i = path.lastIndex(of: "/") else { return "" }
  return String(path[..<i])
}

struct TemplatesInfo: Decodable {
  struct Item: Decodable, Identifiable, Hashable {
    let path: String
    let name: String
    let properties: Int
    let sections: [String]
    let isDaily: Bool
    let symbol: String?
    var id: String { path }
    var summary: String {
      var parts: [String] = []
      if properties > 0 { parts.append(properties == 1 ? "1 property" : "\(properties) properties") }
      if !sections.isEmpty { parts.append(sections.joined(separator: ", ")) }
      return parts.isEmpty ? "Blank" : parts.joined(separator: " · ")
    }
  }
  struct Starter: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let description: String
    let symbol: String
  }
  struct Settings: Decodable, Equatable {
    var folder: String
    var dateFormat: String
    var timeFormat: String
    var dailyFolder: String
    var dailyFormat: String
    var dailyTemplate: String
  }
  let templates: [Item]
  let starters: [Starter]
  let settings: Settings
}

struct DatabaseOptions: Decodable {
  struct TagCount: Decodable, Hashable { let tag: String; let count: Int }
  struct ValueCount: Decodable, Hashable { let value: String; let count: Int }
  struct Prop: Decodable, Hashable { let key: String; let count: Int; let values: [ValueCount] }
  let folders: [String]
  let tags: [TagCount]
  let properties: [Prop]
}

struct DatabasePreview: Decodable {
  struct Column: Decodable, Hashable, Identifiable {
    let id: String
    let label: String
    let type: String
    let count: Int
  }
  let count: Int
  let names: [String]
  let description: String
  let columns: [Column]
}

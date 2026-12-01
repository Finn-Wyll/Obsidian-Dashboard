import SwiftUI
import UniformTypeIdentifiers

/// Shown when no vault is open.
struct VaultsView: View {
  var body: some View { VaultSwitcher(closable: false) }
}

/// Every vault as a large card in a carousel, wearing the active skin: swipe
/// to pick, tap to open. The last card opens a folder from Files or makes a
/// new vault. Used as the start screen and from Today's vault button.
struct VaultSwitcher: View {
  @EnvironmentObject private var library: VaultLibrary
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  let closable: Bool

  @State private var stats: [String: VaultStat] = [:]
  @State private var focused: String?
  @State private var picking = false
  @State private var naming = false
  @State private var newName = ""
  @State private var forgetting: VaultRef?

  private static let addID = "+new"

  var body: some View {
    NavigationStack {
      VStack(spacing: 0) {
        Text(theme.title(library.vaults.isEmpty ? "Your notes, as plain Markdown" : "Pick a vault"))
          .font(.subheadline.weight(.medium))
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 24)
          .padding(.bottom, 14)

        GeometryReader { geo in
          ScrollView(.horizontal) {
            LazyHStack(spacing: 16) {
              ForEach(Array(library.vaults.enumerated()), id: \.element.id) { index, vault in
                Button {
                  open(vault)
                } label: {
                  VaultCard(vault: vault, index: index, stat: stats[vault.url.path], current: vault == library.current)
                }
                .buttonStyle(CardPress())
                .contextMenu {
                  if !vault.isLocal {
                    Button("Remove from List", systemImage: "minus.circle", role: .destructive) { forgetting = vault }
                  }
                }
                .frame(width: cardWidth(geo.size.width), height: cardHeight(geo.size.height))
                .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                  content
                    .scaleEffect(1 - abs(phase.value) * 0.07)
                    .opacity(1 - abs(phase.value) * 0.4)
                    .rotation3DEffect(.degrees(phase.value * tilt), axis: (x: 0, y: 1, z: 0), perspective: 0.6)
                }
                .id(vault.id)
              }
              AddVaultCard(empty: library.vaults.isEmpty, pick: { picking = true }, create: {
                newName = ""
                naming = true
              })
              .frame(width: cardWidth(geo.size.width), height: cardHeight(geo.size.height))
              .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                content
                  .scaleEffect(1 - abs(phase.value) * 0.07)
                  .opacity(1 - abs(phase.value) * 0.4)
              }
              .id(Self.addID)
            }
            .scrollTargetLayout()
            .padding(.vertical, 12)
          }
          .contentMargins(.horizontal, (geo.size.width - cardWidth(geo.size.width)) / 2, for: .scrollContent)
          .scrollTargetBehavior(.viewAligned)
          .scrollIndicators(.hidden)
          .scrollPosition(id: $focused, anchor: .center)
          .sensoryFeedback(.selection, trigger: focused)
        }

        PageDots(count: library.vaults.count + 1, index: dotIndex)
          .padding(.top, 10)
          .padding(.bottom, 24)
      }
      .background { SkinBackdrop(theme: theme) }
      .navigationTitle(theme.title("Vaults"))
      .toolbar {
        if closable {
          ToolbarItem(placement: .cancellationAction) {
            Button {
              dismiss()
            } label: {
              Image(systemName: "xmark")
            }
            .accessibilityLabel("Close")
          }
        }
      }
      .task {
        library.reload()
        focused = (library.current ?? library.lastVault ?? library.vaults.first)?.id ?? Self.addID
        stats = (try? await engine.call("vaultStats", as: [String: VaultStat].self)) ?? [:]
        PreviewSignal.ready()
      }
      .fileImporter(isPresented: $picking, allowedContentTypes: [.folder]) { result in
        if case .success(let url) = result {
          Task {
            await library.add(pickedFolder: url)
            if library.current != nil, closable { dismiss() }
          }
        }
      }
      .alert("New Vault", isPresented: $naming) {
        TextField("Name", text: $newName)
        Button("Cancel", role: .cancel) {}
        Button("Create") {
          Task {
            await library.create(named: newName)
            if library.current != nil, closable { dismiss() }
          }
        }
      } message: {
        Text("It’s kept in Files › On My iPhone › Inkwell.")
      }
      .confirmationDialog(
        forgetting.map { "Remove “\($0.name)” from the list?" } ?? "",
        isPresented: Binding(get: { forgetting != nil }, set: { if !$0 { forgetting = nil } }),
        titleVisibility: .visible
      ) {
        Button("Remove", role: .destructive) { if let v = forgetting { library.forget(v) } }
      } message: {
        Text("The folder and its pages stay where they are.")
      }
      .alert(
        "Couldn't open the vault",
        isPresented: Binding(get: { library.error != nil }, set: { if !$0 { library.error = nil } })
      ) {
        Button("OK", role: .cancel) {}
      } message: {
        Text(library.error ?? "")
      }
    }
  }

  private var tilt: Double {
    switch theme.skin {
    case "redline": return -8
    case "levelup": return 0
    case "glam": return -14
    default: return -10
    }
  }

  private var dotIndex: Int {
    if focused == Self.addID { return library.vaults.count }
    return library.vaults.firstIndex { $0.id == focused } ?? 0
  }

  private func cardWidth(_ w: CGFloat) -> CGFloat { min(w * 0.78, 360) }
  private func cardHeight(_ h: CGFloat) -> CGFloat { max(min(h - 24, 520), 300) }

  private func open(_ vault: VaultRef) {
    if vault == library.current {
      if closable { dismiss() }
      return
    }
    Task {
      await library.open(vault)
      if closable, library.current != nil { dismiss() }
    }
  }
}

/// Presses in like a physical card.
private struct CardPress: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.97 : 1)
      .animation(.spring(duration: 0.25, bounce: 0.2), value: configuration.isPressed)
  }
}

private struct PageDots: View {
  @Environment(\.theme) private var theme
  let count: Int
  let index: Int

  var body: some View {
    HStack(spacing: 7) {
      ForEach(0..<count, id: \.self) { i in
        Capsule()
          .fill(i == index ? AnyShapeStyle(theme.accent) : AnyShapeStyle(.tertiary))
          .frame(width: i == index ? 18 : 7, height: 7)
      }
    }
    .animation(.spring(duration: 0.3), value: index)
    .accessibilityHidden(true)
  }
}

/// One vault: its monogram, where it lives, how big it is and what changed last.
struct VaultCard: View {
  @Environment(\.theme) private var theme
  let vault: VaultRef
  let index: Int
  let stat: VaultStat?
  let current: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .top) {
        Text(String(vault.name.prefix(1)).uppercased())
          .font(.system(size: 30, weight: theme.titleWeight, design: theme.design))
          .foregroundStyle(theme.accentText)
          .frame(width: 64, height: 64)
          .background(theme.accent, in: RoundedRectangle(cornerRadius: monoRadius, style: .continuous))
          .overlay {
            if theme.inked {
              RoundedRectangle(cornerRadius: monoRadius, style: .continuous).strokeBorder(theme.text, lineWidth: 2.5)
            }
          }
        Spacer()
        Text(badge)
          .font(.caption.weight(.bold))
          .foregroundStyle(current ? theme.accent : theme.text2)
          .padding(.horizontal, 10)
          .padding(.vertical, 5)
          .background(current ? AnyShapeStyle(theme.accent.opacity(0.14)) : AnyShapeStyle(.clear), in: Capsule())
          .overlay { if !current { Capsule().strokeBorder(theme.border) } }
      }

      Spacer(minLength: 18)

      SkinTitle(vault.name)
        .font(.system(.largeTitle, design: theme.design).weight(theme.titleWeight))
        .lineLimit(2)
        .minimumScaleFactor(0.6)
      Text(location)
        .font(.subheadline)
        .foregroundStyle(theme.text2)
        .padding(.top, 2)

      if let stat {
        HStack(spacing: 22) {
          figure(stat.pages, stat.pages == 1 ? "page" : "pages")
          figure(stat.folders, stat.folders == 1 ? "folder" : "folders")
          VStack(alignment: .leading, spacing: 1) {
            Text(ago(stat.opened)).font(.headline).lineLimit(1)
            Text(theme.title("opened")).font(.caption).foregroundStyle(theme.text2)
          }
        }
        .padding(.top, 18)
        if !stat.recent.isEmpty {
          VStack(alignment: .leading, spacing: 6) {
            ForEach(stat.recent.prefix(3), id: \.self) { title in
              Label(title, systemImage: theme.icon(.page))
                .font(.subheadline)
                .foregroundStyle(theme.text2)
                .lineLimit(1)
            }
          }
          .padding(.top, 16)
        }
      }

      Spacer(minLength: 18)

      HStack {
        Text(theme.title(current ? "Continue" : "Open"))
          .font(.headline)
        Spacer()
        Image(systemName: "arrow.right")
          .font(.headline)
      }
      .foregroundStyle(theme.accentText)
      .padding(.horizontal, 18)
      .frame(height: 50)
      .background(theme.accent, in: RoundedRectangle(cornerRadius: buttonRadius, style: .continuous))
      .glossShine()
      .clipShape(RoundedRectangle(cornerRadius: buttonRadius, style: .continuous))
    }
    .padding(22)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .themedCard(theme)
    .shadow(color: .black.opacity(theme.styled ? 0 : 0.08), radius: 18, y: 8)
    .foregroundStyle(theme.text)
  }

  private func figure(_ n: Int, _ label: String) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      Text("\(n)").font(.headline).monospacedDigit()
      Text(theme.title(label)).font(.caption).foregroundStyle(theme.text2)
    }
  }

  private var monoRadius: CGFloat { theme.styled ? max(theme.radius - 6, 0) : 16 }
  private var buttonRadius: CGFloat { theme.skin == "glam" ? 25 : theme.styled ? max(theme.radius - 8, 0) : 14 }

  /// Each skin labels its cards in its own way.
  private var badge: String {
    if current { return theme.title("Open now") }
    switch theme.skin {
    case "redline": return "FILE \(code)"
    case "levelup": return "SAVE \(index + 1)"
    case "glam": return "✦ \(vault.isLocal ? "iPhone" : "iCloud")"
    default: return vault.isLocal ? "On iPhone" : "Synced"
    }
  }

  private var location: String {
    if vault.isLocal { return "On My iPhone" }
    let path = vault.url.path
    if path.contains("iCloud~md~obsidian") { return "iCloud Drive › Obsidian" }
    if path.contains("Mobile Documents") { return "iCloud Drive" }
    return vault.url.deletingLastPathComponent().lastPathComponent
  }

  /// A short stable code from the path, for skins that like serial numbers.
  private var code: String {
    var h: UInt32 = 2_166_136_261
    for b in vault.url.path.utf8 { h = (h ^ UInt32(b)) &* 16_777_619 }
    return String(String(h, radix: 16, uppercase: true).prefix(6))
  }
}

/// The last card: bring in a vault from Files, or start a new one.
private struct AddVaultCard: View {
  @Environment(\.theme) private var theme
  let empty: Bool
  let pick: () -> Void
  let create: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Image(systemName: theme.icon(.vaults))
        .font(.system(size: 40))
        .foregroundStyle(theme.accent)
      Text(theme.title(empty ? "Start here" : "Add a vault"))
        .font(.system(.title, design: theme.design).weight(theme.titleWeight))
      Text("Open an Obsidian vault from iCloud Drive or another folder in Files, or start a new one on this iPhone.")
        .font(.subheadline)
        .foregroundStyle(theme.text2)
      Spacer(minLength: 12)
      Button(action: pick) {
        Label(theme.title("Open Folder…"), systemImage: "folder.badge.plus")
          .font(.headline)
          .frame(maxWidth: .infinity, minHeight: 50)
      }
      .buttonStyle(.borderedProminent)
      .buttonBorderShape(theme.skin == "glam" ? .capsule : .roundedRectangle(radius: theme.styled ? max(theme.radius - 8, 0) : 14))
      Button(action: create) {
        Label(theme.title("New Vault"), systemImage: "plus")
          .font(.headline)
          .frame(maxWidth: .infinity, minHeight: 50)
      }
      .buttonStyle(.bordered)
      .buttonBorderShape(theme.skin == "glam" ? .capsule : .roundedRectangle(radius: theme.styled ? max(theme.radius - 8, 0) : 14))
    }
    .padding(22)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .themedCard(theme, fill: theme.styled ? theme.subtle : Color(uiColor: .secondarySystemGroupedBackground))
    .foregroundStyle(theme.text)
  }
}

/// Today's vault button: the vault's monogram and name; opens the switcher.
struct VaultButton: View {
  @EnvironmentObject private var library: VaultLibrary
  @Environment(\.theme) private var theme
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 7) {
        Text(String((library.current?.name ?? "?").prefix(1)).uppercased())
          .font(.caption.weight(.bold))
          .foregroundStyle(theme.accentText)
          .frame(width: 22, height: 22)
          .background(theme.accent, in: RoundedRectangle(cornerRadius: theme.styled ? min(theme.radius / 3, 6) : 6, style: .continuous))
        Text(library.current?.name ?? "")
          .font(.subheadline.weight(.semibold))
          .lineLimit(1)
        Image(systemName: "chevron.down")
          .font(.caption2.weight(.bold))
          .foregroundStyle(.secondary)
      }
      .foregroundStyle(theme.text)
    }
    .accessibilityLabel("\(library.current?.name ?? "Vault"), switch vault")
  }
}

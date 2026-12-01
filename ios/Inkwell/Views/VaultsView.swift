import SwiftUI
import UniformTypeIdentifiers

/// Shown when no vault is open: the vaults on this phone, opening a folder
/// from Files (iCloud Drive, Obsidian's folder) and making a new vault.
struct VaultsView: View {
  @EnvironmentObject private var library: VaultLibrary
  @State private var picking = false
  @State private var naming = false
  @State private var newName = ""

  var body: some View {
    NavigationStack {
      List {
        if library.vaults.isEmpty {
          Section {
            VStack(alignment: .leading, spacing: 10) {
              Image(systemName: "books.vertical")
                .font(.system(size: 34, weight: .regular))
                .foregroundStyle(.tint)
              Text("Your notes, as plain Markdown")
                .font(.title3.weight(.semibold))
              Text("Open an Obsidian vault from iCloud Drive or another folder in Files, or start a new one on this iPhone.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
            .padding(.vertical, 8)
          }
        } else {
          Section("Vaults") {
            ForEach(library.vaults) { vault in
              Button {
                Task { await library.open(vault) }
              } label: {
                VaultRow(vault: vault)
              }
              .swipeActions {
                if !vault.isLocal {
                  Button("Forget", systemImage: "minus.circle", role: .destructive) { library.forget(vault) }
                }
              }
              .contextMenu {
                if !vault.isLocal {
                  Button("Remove from List", systemImage: "minus.circle", role: .destructive) { library.forget(vault) }
                }
              }
            }
          }
        }
        Section {
          Button {
            picking = true
          } label: {
            Label("Open Folder…", systemImage: "folder.badge.plus")
          }
          Button {
            newName = ""
            naming = true
          } label: {
            Label("New Vault", systemImage: "plus.rectangle.on.folder")
          }
        } footer: {
          Text("New vaults live in Files › On My iPhone › Inkwell. To keep a vault in sync with Obsidian on your Mac, open its folder from iCloud Drive.")
        }
      }
      .navigationTitle("Inkwell")
      .tint(.accentColor)
      .fileImporter(isPresented: $picking, allowedContentTypes: [.folder]) { result in
        if case .success(let url) = result { Task { await library.add(pickedFolder: url) } }
      }
      .alert("New Vault", isPresented: $naming) {
        TextField("Name", text: $newName)
        Button("Cancel", role: .cancel) {}
        Button("Create") { Task { await library.create(named: newName) } }
      }
      .alert(
        "Couldn't open the vault",
        isPresented: Binding(get: { library.error != nil }, set: { if !$0 { library.error = nil } })
      ) {
        Button("OK", role: .cancel) {}
      } message: {
        Text(library.error ?? "")
      }
      .onAppear { library.reload() }
    }
  }
}

struct VaultRow: View {
  let vault: VaultRef

  var body: some View {
    HStack(spacing: 14) {
      Text(String(vault.name.prefix(1)).uppercased())
        .font(.headline)
        .foregroundStyle(.white)
        .frame(width: 38, height: 38)
        .background(.tint, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
      VStack(alignment: .leading, spacing: 2) {
        Text(vault.name)
          .font(.body.weight(.medium))
          .foregroundStyle(.primary)
        Text(vault.isLocal ? "On My iPhone" : location(vault.url))
          .font(.footnote)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
    }
    .padding(.vertical, 2)
  }

  private func location(_ url: URL) -> String {
    let path = url.path
    if path.contains("Mobile Documents/iCloud~md~obsidian") { return "iCloud Drive › Obsidian" }
    if path.contains("Mobile Documents") { return "iCloud Drive" }
    return url.deletingLastPathComponent().lastPathComponent
  }
}

/// The vault switcher in Today's toolbar.
struct VaultMenu: View {
  @EnvironmentObject private var library: VaultLibrary
  @Binding var settings: Bool

  var body: some View {
    Menu {
      Section {
        ForEach(library.vaults) { vault in
          Button {
            Task { await library.open(vault) }
          } label: {
            if vault == library.current {
              Label(vault.name, systemImage: "checkmark")
            } else {
              Text(vault.name)
            }
          }
        }
      }
      Button("All Vaults", systemImage: "books.vertical") { library.close() }
      Button("Settings", systemImage: "gear") { settings = true }
    } label: {
      HStack(spacing: 6) {
        Text(String((library.current?.name ?? "?").prefix(1)).uppercased())
          .font(.caption.weight(.bold))
          .foregroundStyle(.white)
          .frame(width: 22, height: 22)
          .background(.tint, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
        Text(library.current?.name ?? "")
          .font(.subheadline.weight(.semibold))
          .lineLimit(1)
        Image(systemName: "chevron.down")
          .font(.caption2.weight(.bold))
          .foregroundStyle(.secondary)
      }
      .foregroundStyle(.primary)
    }
    .accessibilityLabel("\(library.current?.name ?? "Vault"), switch vault")
  }
}

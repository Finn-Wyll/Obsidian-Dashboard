import SwiftUI

/// Search every page by title and text; with nothing typed, browse by tag.
struct SearchView: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @State private var data: SearchData?

  var body: some View {
    List {
      if nav.searchText.trimmingCharacters(in: .whitespaces).isEmpty {
        if let tags = data?.tags, !tags.isEmpty {
          Section(theme.title("Tags")) {
            ForEach(tags) { tag in
              Button {
                nav.searchText = "#" + tag.tag
              } label: {
                HStack {
                  Label("#" + tag.tag, systemImage: "number")
                    .foregroundStyle(.primary)
                  Spacer()
                  Text("\(tag.count)").foregroundStyle(.secondary).monospacedDigit()
                }
              }
            }
          }
          .themedRow(theme)
        }
      } else if let hits = data?.hits {
        if hits.isEmpty {
          ContentUnavailableView.search(text: nav.searchText)
            .listRowBackground(Color.clear)
        }
        ForEach(hits) { hit in
          NavigationLink(value: Route.page(hit.path)) {
            VStack(alignment: .leading, spacing: 3) {
              Text(hit.title).font(.body.weight(.medium))
              if let s = hit.snippet, s.count == 3 {
                (Text(s[0]) + Text(s[1]).bold().foregroundColor(.primary) + Text(s[2]))
                  .font(.footnote)
                  .foregroundStyle(.secondary)
                  .lineLimit(2)
              } else if !hit.folder.isEmpty {
                Text(hit.folder).font(.footnote).foregroundStyle(.secondary)
              }
            }
            .padding(.vertical, 2)
          }
          .themedRow(theme)
        }
      }
    }
    .listStyle(.insetGrouped)
    .themedList(theme)
    .navigationTitle(theme.title("Search"))
    .searchable(text: $nav.searchText, placement: .navigationBarDrawer(displayMode: .always), prompt: "Pages, text, #tags")
    .autocorrectionDisabled()
    .textInputAutocapitalization(.never)
    .task(id: "\(nav.searchText)|\(engine.revision)") {
      // A short pause so typing isn't slowed by searching on every key.
      if data != nil { try? await Task.sleep(for: .milliseconds(120)) }
      if Task.isCancelled { return }
      if let d = try? await engine.call("search", ["q": nav.searchText], as: SearchData.self) { data = d }
    }
  }
}

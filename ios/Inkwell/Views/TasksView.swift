import SwiftUI

/// Every to-do in the vault (Obsidian Tasks syntax), grouped by when it's due.
struct TasksView: View {
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  @State private var data: TasksData?
  @State private var draft = ""
  @State private var showDone = false

  var body: some View {
    List {
      Section {
        HStack(spacing: 12) {
          Image(systemName: "plus.circle.fill")
            .font(.title3)
            .foregroundStyle(.tint)
          TextField("Add a task to today’s note", text: $draft)
            .submitLabel(.done)
            .onSubmit(add)
        }
      }
      .themedRow(theme)
      if let data {
        ForEach(data.groups) { group in
          Section {
            ForEach(group.tasks) { task in TaskRow(task: task, showPage: true) }
          } header: {
            HStack {
              Text(theme.title(group.title))
                .foregroundStyle(group.id == "overdue" ? AnyShapeStyle(.red) : AnyShapeStyle(.secondary))
              Spacer()
              Text("\(group.tasks.count)").monospacedDigit()
            }
          }
          .themedRow(theme)
        }
        if data.open == 0 {
          ContentUnavailableView {
            Label("All Done", systemImage: "checkmark.circle")
          } description: {
            Text("Add a task above, or type “/To-do” in any page.")
          }
          .listRowBackground(Color.clear)
        }
        if !data.done.isEmpty {
          Section(isExpanded: $showDone) {
            ForEach(data.done) { task in TaskRow(task: task, showPage: true) }
          } header: {
            Text(theme.title("Completed") + "  \(data.done.count)")
          }
          .themedRow(theme)
        }
      }
    }
    .listStyle(.insetGrouped)
    .listSectionSpacing(.compact)
    .themedList(theme)
    .navigationTitle(theme.title("Tasks"))
    .overlay { if data == nil { ProgressView() } }
    .refreshable { await engine.run("rescan") }
    .task(id: engine.revision) {
      if let d = try? await engine.call("tasks", as: TasksData.self) { data = d }
      if !PreviewSignal.waitsForPage { PreviewSignal.ready() }
    }
  }

  private func add() {
    let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    draft = ""
    Task { await engine.run("jot", ["text": text, "task": true]) }
  }
}

/// A to-do: tick it in place, tap it to open its page.
struct TaskRow: View {
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  let task: TaskItem
  var showPage = false
  /// Ticked here, before the vault has caught up (so the tick shows at once).
  @State private var ticked: Bool?

  var body: some View {
    let done = ticked ?? task.done
    HStack(alignment: .firstTextBaseline, spacing: 12) {
      Button {
        ticked = !done
        Task {
          // A beat to see the tick before the row moves.
          try? await Task.sleep(for: .milliseconds(450))
          await engine.run("toggleTask", task.args)
        }
      } label: {
        Image(systemName: done ? "checkmark.circle.fill" : "circle")
          .font(.title3)
          .foregroundStyle(done ? AnyShapeStyle(.tint) : AnyShapeStyle(task.priority >= 3 ? .orange : .secondary))
          .contentTransition(.symbolEffect(.replace))
      }
      .buttonStyle(.plain)
      .sensoryFeedback(.success, trigger: ticked) { _, now in now == true }
      .accessibilityLabel(done ? "Mark as not done" : "Mark as done")

      NavigationLink(value: Route.page(task.path)) {
        VStack(alignment: .leading, spacing: 3) {
          Text(task.text.isEmpty ? "Untitled task" : task.text)
            .strikethrough(done, color: .secondary)
            .foregroundStyle(done ? .secondary : .primary)
          HStack(spacing: 6) {
            if let due = task.due {
              Text(due).foregroundStyle(task.overdue ? .red : .secondary)
            }
            if task.priority >= 3 {
              Text("High").foregroundStyle(.orange)
            }
            if showPage {
              Label(task.page, systemImage: theme.icon(.page))
                .labelStyle(.titleAndIcon)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            }
          }
          .font(.footnote)
        }
      }
    }
    .onChange(of: task.done) { _, _ in ticked = nil }
  }
}

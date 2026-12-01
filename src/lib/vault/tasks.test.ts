import { describe, expect, it } from "vitest";
import { bucketOf, parseTasks, taskLabel, toggleTaskIn } from "./tasks";

const today = new Date(2026, 11, 1);
const NOTE = `---
tags: [x]
---
- [ ] Call the paving contractor 📅 2026-11-28 ⏫
- [x] Order seedlings ✅ 2026-11-30
  - [ ] Nested [due:: 2026-12-01]
> - [ ] In a callout ⏳ 2026-12-05
- [-] Cancelled
\`\`\`
- [ ] not a task, code
\`\`\`
1. [ ] Numbered later 📅 2027-01-10
`;

describe("tasks", () => {
  it("finds tasks with dates, priority and done state", () => {
    const t = parseTasks("a.md", NOTE);
    expect(t.map((x) => taskLabel(x.text))).toEqual(["Call the paving contractor", "Order seedlings", "Nested", "In a callout", "Numbered later"]);
    expect(t[0]).toMatchObject({ due: "2026-11-28", priority: 3, done: false, line: 3 });
    expect(t[1]).toMatchObject({ done: true, doneOn: "2026-11-30" });
    expect(t[2]).toMatchObject({ due: "2026-12-01", indent: 2 });
    expect(t.map((x) => bucketOf(x, today))).toEqual(["overdue", "done", "today", "week", "later"]);
  });

  it("toggles a task in place", () => {
    const [first, second] = parseTasks("a.md", NOTE);
    const on = toggleTaskIn(NOTE, first, today)!;
    expect(on.split("\n")[3]).toBe("- [x] Call the paving contractor 📅 2026-11-28 ⏫ ✅ 2026-12-01");
    const off = toggleTaskIn(NOTE, second, today)!;
    expect(off.split("\n")[4]).toBe("- [ ] Order seedlings");
    expect(toggleTaskIn("- [ ] changed", first, today)).toBeNull();
  });
});

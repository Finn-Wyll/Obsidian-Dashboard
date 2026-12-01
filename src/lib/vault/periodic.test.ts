import { describe, expect, it } from "vitest";
import { dailyConfig, dailyPath, formatDate, renderTemplate, templatesConfig } from "./periodic";

const d = new Date(2026, 11, 1, 9, 5, 7); // Tue 1 Dec 2026, 09:05:07

describe("formatDate", () => {
  it("handles Obsidian's common formats", () => {
    expect(formatDate(d, "YYYY-MM-DD")).toBe("2026-12-01");
    expect(formatDate(d, "dddd, MMMM Do YYYY")).toBe("Tuesday, December 1st 2026");
    expect(formatDate(d, "YYYY/MM/YYYY-MM-DD ddd")).toBe("2026/12/2026-12-01 Tue");
    expect(formatDate(d, "[Week] WW, h:mm A")).toBe("Week 49, 9:05 AM");
    expect(formatDate(d, "HH:mm:ss")).toBe("09:05:07");
  });
});

describe("daily notes", () => {
  it("reads Obsidian's settings with defaults", () => {
    expect(dailyConfig(null)).toEqual({ folder: "", format: "YYYY-MM-DD", template: "" });
    const c = dailyConfig('{"folder":"/Journal/Daily/","format":"YYYY/MMMM/YYYY-MM-DD","template":"Templates/Daily.md"}');
    expect(c).toEqual({ folder: "Journal/Daily", format: "YYYY/MMMM/YYYY-MM-DD", template: "Templates/Daily" });
    expect(dailyPath(c, d)).toBe("Journal/Daily/2026/December/2026-12-01.md");
    expect(dailyPath(dailyConfig("not json"), d)).toBe("2026-12-01.md");
  });
});

describe("templates", () => {
  it("fills title, date and time", () => {
    const cfg = templatesConfig('{"folder":"Meta/Templates"}');
    expect(cfg.folder).toBe("Meta/Templates");
    expect(renderTemplate("# {{title}}\nCreated {{date}} {{time}} · {{date:dddd}} · {{ TIME:HH }}", "Plan", cfg, d)).toBe(
      "# Plan\nCreated 2026-12-01 09:05 · Tuesday · 09",
    );
  });
});

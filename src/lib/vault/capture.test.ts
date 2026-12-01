import { describe, expect, it } from "vitest";
import { captureLines } from "./capture";

const now = new Date(2026, 11, 1, 9, 5);

describe("quick capture", () => {
  it("writes a timestamped bullet, keeping extra lines under it", () => {
    expect(captureLines("  Call Sam about the fence\nhe's free after 3 ", false, now)).toBe("- 09:05 Call Sam about the fence\n  he's free after 3");
  });
  it("writes each line as a to-do", () => {
    expect(captureLines("Buy compost\n\nWater lemon tree", true, now)).toBe("- [ ] Buy compost\n- [ ] Water lemon tree");
  });
});

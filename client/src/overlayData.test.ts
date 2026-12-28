import { describe, expect, it } from "vitest";
import { blankOverlay, propsFrom, withLook, withWindow, standingOf } from "./overlayData";
import { fieldsOf, windowProblem } from "./overlayWindow";

describe("overlayData", () => {
  it("a blank overlay has a valid yearly window and changes nothing", () => {
    const overlay = blankOverlay("winter");

    expect(windowProblem(fieldsOf(overlay.window))).toBeNull();
    expect(overlay).toMatchObject({ id: "winter", adds: [], removes: [], window: { yearly: true } });
  });

  it("sets the window from the picker and the look from the select", () => {
    const moved = withWindow(blankOverlay("a"), { start: "2026-06-01", end: "2026-07-01", yearly: false });

    expect(moved.window).toEqual({ starts: "2026-06-01T00:00:00Z", ends: "2026-07-01T00:00:00Z", yearly: false });
    expect(withLook(moved, "winter").look).toBe("winter");
    expect(withLook(withLook(moved, "winter"), "").look).toBeNull();
  });

  it("reads a list of props, and says what is wrong otherwise", () => {
    expect(propsFrom("[]", "Adds")).toEqual({ props: [] });
    expect(propsFrom("{}", "Adds")).toEqual({ problem: "Adds is a JSON list of props." });
    expect(propsFrom("[", "Removes")).toEqual({ problem: "Removes isn't valid JSON." });
  });
});

describe("where an overlay stands", () => {
  it("says of each what taking it away does: a live one waits for the publish, a waiting one is dropped and the live one stays", () => {
    expect(standingOf("winter", [], ["winter"])).toMatchObject({ badge: "live", button: "Take away when published" });
    expect(standingOf("winter", ["winter"], ["winter"])).toMatchObject({ button: "Drop this change", done: "The change to winter is dropped: the live one stays as it is." });
    expect(standingOf("spring", ["spring"], ["winter"])).toMatchObject({ button: "Drop it", done: "spring is gone from the draft: it was never live." });
  });
});

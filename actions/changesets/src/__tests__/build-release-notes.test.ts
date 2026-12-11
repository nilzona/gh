import { describe, expect, test } from "vitest";

import { buildReleaseNotes, extractLatestChangelogSection } from "../build-release-notes.js";

describe("extractLatestChangelogSection", () => {
  test("extracts the newest version section", () => {
    const content = [
      "# @org/pkg-a",
      "",
      "## 1.2.0",
      "",
      "### Minor Changes",
      "",
      "- did a thing",
      "",
      "## 1.1.0",
      "",
      "### Patch Changes",
      "",
      "- did an older thing",
      "",
    ].join("\n");

    expect(extractLatestChangelogSection(content)).toEqual({
      version: "1.2.0",
      body: "### Minor Changes\n\n- did a thing",
    });
  });

  test("returns null when there is no version heading", () => {
    expect(extractLatestChangelogSection("# @org/pkg-a\n\nNo releases yet.\n")).toBeNull();
  });
});

describe("buildReleaseNotes", () => {
  test("joins entries into per-package sections", () => {
    const notes = buildReleaseNotes([
      { name: "@org/pkg-a", version: "1.2.0", body: "- did a thing" },
      { name: "@org/pkg-b", version: "2.0.0", body: "- did another thing" },
    ]);

    expect(notes).toBe("### @org/pkg-a@1.2.0\n\n- did a thing\n\n### @org/pkg-b@2.0.0\n\n- did another thing");
  });

  test("falls back to a placeholder when nothing released", () => {
    expect(buildReleaseNotes([])).toBe("No package releases in this change set.");
  });
});

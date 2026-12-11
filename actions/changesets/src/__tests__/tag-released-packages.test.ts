import { describe, expect, test } from "vitest";

import {
  computeMissingSingleRepoTag,
  computeMissingTags,
  formatPackageTag,
  formatSingleRepoTag,
} from "../tag-released-packages.js";

describe("formatPackageTag / formatSingleRepoTag", () => {
  test("formats a scoped package tag", () => {
    expect(formatPackageTag({ name: "@org-trial/frontend-tools", version: "1.2.3" })).toBe(
      "@org-trial/frontend-tools@1.2.3",
    );
  });

  test("formats an unscoped package tag", () => {
    expect(formatPackageTag({ name: "pkg-a", version: "1.2.3" })).toBe("pkg-a@1.2.3");
  });

  test("formats a single-repo tag with a v prefix", () => {
    expect(formatSingleRepoTag("1.2.3")).toBe("v1.2.3");
  });
});

describe("computeMissingTags", () => {
  test("returns a tag for every package not already tagged", () => {
    const packages = [
      { name: "@org/pkg-a", version: "1.2.3" },
      { name: "@org/pkg-b", version: "2.0.0" },
    ];

    expect(computeMissingTags(packages, new Set())).toEqual(["@org/pkg-a@1.2.3", "@org/pkg-b@2.0.0"]);
  });

  test("skips packages whose current version is already tagged", () => {
    const packages = [
      { name: "@org/pkg-a", version: "1.2.3" },
      { name: "@org/pkg-b", version: "2.0.0" },
    ];

    expect(computeMissingTags(packages, new Set(["@org/pkg-a@1.2.3"]))).toEqual(["@org/pkg-b@2.0.0"]);
  });

  test("returns nothing when every package is already tagged", () => {
    const packages = [{ name: "@org/pkg-a", version: "1.2.3" }];

    expect(computeMissingTags(packages, new Set(["@org/pkg-a@1.2.3"]))).toEqual([]);
  });

  test("does not treat an unscoped tag or another scope's tag as an existing package tag", () => {
    const packages = [
      { name: "@org/pkg-a", version: "1.2.3" },
      { name: "@org-trial/pkg-a", version: "1.2.3" },
    ];

    expect(computeMissingTags(packages, new Set(["pkg-a@1.2.3", "@org/pkg-a@1.2.3"]))).toEqual([
      "@org-trial/pkg-a@1.2.3",
    ]);
  });
});

describe("computeMissingSingleRepoTag", () => {
  test("returns the tag when it does not exist yet", () => {
    expect(computeMissingSingleRepoTag("1.2.3", new Set())).toBe("v1.2.3");
  });

  test("returns null when the version is already tagged", () => {
    expect(computeMissingSingleRepoTag("1.2.3", new Set(["v1.2.3"]))).toBeNull();
  });
});

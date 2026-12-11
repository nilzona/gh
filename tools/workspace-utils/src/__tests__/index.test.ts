import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, test } from "vitest";

import {
  collectMonorepoPackages,
  detectRepoLayout,
  extractNpmWorkspacePatterns,
  globToRegex,
  parseWorkspaceFile,
  readPackageJson,
} from "../index.js";

const tempDirs = new Set<string>();

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workspace-utils-"));
  tempDirs.add(dir);
  return dir;
}

function writeFile(rootDir: string, relPath: string, content: string): void {
  const filePath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.clear();
});

describe("readPackageJson", () => {
  test("returns normalized package fields", () => {
    const rootDir = makeTempDir();
    writeFile(rootDir, "package.json", JSON.stringify({ name: "@org/root", version: "1.2.3", private: true }));

    expect(readPackageJson(rootDir)).toEqual({
      name: "@org/root",
      version: "1.2.3",
      private: true,
      workspaces: undefined,
    });
  });

  test("returns null when package.json does not exist", () => {
    expect(readPackageJson(makeTempDir())).toBeNull();
  });
});

describe("parseWorkspaceFile", () => {
  test("returns string package patterns", () => {
    expect(parseWorkspaceFile("packages:\n  - packages/*\n  - tools/*\n")).toEqual(["packages/*", "tools/*"]);
  });

  test("ignores malformed package entries", () => {
    expect(parseWorkspaceFile("packages:\n  - packages/*\n  - 42\n  - ''\n")).toEqual(["packages/*"]);
  });
});

describe("extractNpmWorkspacePatterns", () => {
  test("supports array workspaces", () => {
    expect(extractNpmWorkspacePatterns({ workspaces: ["packages/*", "!packages/private"] })).toEqual([
      "packages/*",
      "!packages/private",
    ]);
  });

  test("supports object workspaces", () => {
    expect(extractNpmWorkspacePatterns({ workspaces: { packages: ["apps/*", ""] } })).toEqual(["apps/*"]);
  });
});

describe("globToRegex", () => {
  test("matches wildcard segments and brace alternatives", () => {
    const matcher = globToRegex("{packages,tools}/*");

    expect(matcher.test("packages/core")).toBe(true);
    expect(matcher.test("tools/helpers")).toBe(true);
    expect(matcher.test("apps/web")).toBe(false);
  });

  test("supports recursive double-star patterns", () => {
    const matcher = globToRegex("packages/**");

    expect(matcher.test("packages/core")).toBe(true);
    expect(matcher.test("packages/nested/core")).toBe(true);
  });
});

describe("detectRepoLayout", () => {
  test("prefers pnpm workspace patterns", () => {
    const rootDir = makeTempDir();
    writeFile(rootDir, "pnpm-workspace.yaml", "packages:\n  - packages/*\n");
    writeFile(rootDir, "package.json", JSON.stringify({ workspaces: ["apps/*"] }));

    expect(detectRepoLayout(rootDir)).toEqual({
      kind: "monorepo",
      patterns: ["packages/*"],
    });
  });

  test("detects npm workspaces", () => {
    const rootDir = makeTempDir();
    writeFile(rootDir, "package.json", JSON.stringify({ workspaces: ["packages/*"] }));

    expect(detectRepoLayout(rootDir)).toEqual({
      kind: "monorepo",
      patterns: ["packages/*"],
    });
  });

  test("detects a single-package repository", () => {
    expect(detectRepoLayout(makeTempDir())).toEqual({ kind: "single" });
  });

  test("rejects an empty pnpm workspace list", () => {
    const rootDir = makeTempDir();
    writeFile(rootDir, "pnpm-workspace.yaml", "packages: []\n");

    expect(() => detectRepoLayout(rootDir)).toThrow("pnpm-workspace.yaml exists but does not define any packages");
  });
});

describe("collectMonorepoPackages", () => {
  test("collects public named packages and excludes private packages", () => {
    const rootDir = makeTempDir();
    writeFile(rootDir, "packages/a/package.json", JSON.stringify({ name: "@org/a", version: "1.0.0" }));
    writeFile(rootDir, "packages/b/package.json", JSON.stringify({ name: "@org/b", version: "2.0.0", private: true }));
    writeFile(rootDir, "packages/unnamed/package.json", JSON.stringify({ version: "3.0.0" }));

    expect(collectMonorepoPackages(rootDir, ["packages/*"])).toEqual([
      {
        name: "@org/a",
        version: "1.0.0",
        private: false,
        relDir: "packages/a",
      },
    ]);
  });

  test("supports negative workspace patterns", () => {
    const rootDir = makeTempDir();
    writeFile(rootDir, "packages/a/package.json", JSON.stringify({ name: "@org/a" }));
    writeFile(rootDir, "packages/private/package.json", JSON.stringify({ name: "@org/private" }));

    expect(collectMonorepoPackages(rootDir, ["packages/*", "!packages/private"])).toEqual([
      {
        name: "@org/a",
        version: undefined,
        private: false,
        relDir: "packages/a",
      },
    ]);
  });

  test("throws when workspace patterns match no packages", () => {
    expect(() => collectMonorepoPackages(makeTempDir(), ["packages/*"])).toThrow("Workspace patterns");
  });
});

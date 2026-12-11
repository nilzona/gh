import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

let tempDir: string;

function git(args: string[]): void {
  execFileSync("git", args, { cwd: tempDir, stdio: ["ignore", "pipe", "pipe"] });
}

function writePackage(name: string, changelog?: string): void {
  const packageDir = path.join(tempDir, "packages", name);
  mkdirSync(packageDir, { recursive: true });
  writeFileSync(path.join(packageDir, "package.json"), JSON.stringify({ name: `@org/${name}` }));
  if (changelog !== undefined) {
    writeFileSync(path.join(packageDir, "CHANGELOG.md"), changelog);
  }
}

beforeEach(() => {
  tempDir = mkdtempSync(path.join(tmpdir(), "changesets-notes-"));
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(tempDir, { recursive: true, force: true });
});

test("includes tracked modified and newly created untracked changelogs", async () => {
  git(["init"]);
  git(["config", "user.name", "Test"]);
  git(["config", "user.email", "test@example.com"]);
  writePackage("existing", "# @org/existing\n\n## 1.0.0\n\n- Initial\n");
  writePackage("unchanged", "# @org/unchanged\n\n## 1.0.0\n\n- Initial\n");
  writePackage("new");
  git(["add", "."]);
  git(["commit", "-m", "Initial"]);

  writePackage("existing", "# @org/existing\n\n## 1.1.0\n\n- Existing change\n\n## 1.0.0\n\n- Initial\n");
  writePackage("new", "# @org/new\n\n## 2.0.0\n\n- New change\n");

  vi.spyOn(process, "cwd").mockReturnValue(tempDir);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});

  await import("../index.js");

  expect(output).toHaveBeenCalledOnce();
  expect(output.mock.calls[0]?.[0]).toBe(
    "### @org/existing@1.1.0\n\n- Existing change\n\n### @org/new@2.0.0\n\n- New change",
  );
});

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { parse } from "yaml";

let tempDir: string;

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function createCheckout(monorepo: boolean, existingTags: string[]) {
  const source = path.join(tempDir, "source");
  const origin = path.join(tempDir, "origin.git");
  const checkout = path.join(tempDir, "checkout");
  mkdirSync(source);
  git(source, ["init"]);
  git(source, ["config", "user.name", "Test"]);
  git(source, ["config", "user.email", "test@example.com"]);
  writeFileSync(
    path.join(source, "package.json"),
    JSON.stringify(monorepo ? { private: true, workspaces: ["packages/*"] } : { name: "pkg", version: "1.0.0" }),
  );
  if (monorepo) {
    for (const name of ["pkg-a", "pkg-b"]) {
      const packageDir = path.join(source, "packages", name);
      mkdirSync(packageDir, { recursive: true });
      writeFileSync(path.join(packageDir, "package.json"), JSON.stringify({ name: `@org/${name}`, version: "1.0.0" }));
    }
  }
  git(source, ["add", "."]);
  git(source, ["commit", "-m", "Previous release"]);
  for (const tag of existingTags) {
    git(source, ["tag", "-a", tag, "-m", tag]);
  }
  git(source, ["commit", "--allow-empty", "-m", "New release"]);
  git(tempDir, ["clone", "--bare", source, origin]);
  git(tempDir, ["clone", "--depth=1", "--no-tags", pathToFileURL(origin).href, checkout]);
  vi.spyOn(process, "cwd").mockReturnValue(checkout);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  return { origin, checkout, output };
}

beforeEach(() => {
  tempDir = mkdtempSync(path.join(tmpdir(), "changesets-tags-"));
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("tag-releases in a shallow checkout without tags", () => {
  test("preserves an existing remote package tag and pushes only the new package tag", async () => {
    const { origin, checkout, output } = createCheckout(true, ["@org/pkg-a@1.0.0"]);
    const existingTag = git(origin, ["rev-parse", "refs/tags/@org/pkg-a@1.0.0"]);
    expect(git(checkout, ["tag", "--list"])).toBe("");

    await import("../tag-releases.js");

    expect(git(origin, ["rev-parse", "refs/tags/@org/pkg-a@1.0.0"])).toBe(existingTag);
    expect(git(origin, ["rev-parse", "refs/tags/@org/pkg-b@1.0.0"])).toBe(git(checkout, ["rev-parse", "HEAD"]));
    expect(output).toHaveBeenCalledWith("@org/pkg-b@1.0.0");

    vi.resetModules();
    await import("../tag-releases.js");
    expect(output).toHaveBeenLastCalledWith("");
  });

  test("skips an existing remote single-repo tag", async () => {
    const { origin, output } = createCheckout(false, ["v1.0.0"]);
    const existingTag = git(origin, ["rev-parse", "refs/tags/v1.0.0"]);

    await import("../tag-releases.js");

    expect(git(origin, ["rev-parse", "refs/tags/v1.0.0"])).toBe(existingTag);
    expect(output).toHaveBeenCalledWith("");
  });

  test("creates a single-repo tag when the remote has no tags", async () => {
    const { origin, checkout, output } = createCheckout(false, []);

    await import("../tag-releases.js");

    expect(git(origin, ["rev-parse", "refs/tags/v1.0.0"])).toBe(git(checkout, ["rev-parse", "HEAD"]));
    expect(output).toHaveBeenCalledWith("v1.0.0");
  });

  test.each([false, true])("ignores a local-only tag when publishing (monorepo: %j)", async (monorepo) => {
    const { origin, checkout, output } = createCheckout(monorepo, []);
    const tag = monorepo ? "@org/pkg-a@1.0.0" : "v1.0.0";
    git(checkout, ["fetch", "--unshallow", "origin"]);
    git(checkout, ["tag", tag, "HEAD~1"]);
    const localTag = git(checkout, ["rev-parse", `refs/tags/${tag}`]);

    await import("../tag-releases.js");

    expect(git(origin, ["rev-parse", `refs/tags/${tag}`])).toBe(git(checkout, ["rev-parse", "HEAD"]));
    expect(git(checkout, ["rev-parse", `refs/tags/${tag}`])).toBe(localTag);
    expect(output).toHaveBeenCalledWith(monorepo ? "@org/pkg-a@1.0.0\n@org/pkg-b@1.0.0" : "v1.0.0");
  });

  test("workflow verification accepts a release tag created only on origin", async () => {
    const { checkout } = createCheckout(true, []);
    writeFileSync(
      path.join(checkout, "packages", "pkg-a", "package.json"),
      JSON.stringify({ name: "@test/test-pkg", version: "1.0.0" }),
    );
    writeFileSync(
      path.join(checkout, "packages", "pkg-b", "package.json"),
      JSON.stringify({ name: "pkg-b", version: "1.0.0", private: true }),
    );
    await import("../tag-releases.js");
    expect(git(checkout, ["tag", "--list"])).toBe("");
    writeFileSync(path.join(checkout, "publish-marker"), "published");

    const workflow = parse(
      readFileSync(new URL("../../../../.github/workflows/test-actions.yaml", import.meta.url), "utf8"),
    ) as { jobs: { changesets: { steps: { name?: string; run?: string }[] } } };
    const step = workflow.jobs.changesets.steps.find(
      (item) => item.name === "Verify changesets action (no pending change intents)",
    );
    if (!step?.run) {
      throw new Error("Verification step not found");
    }
    const script = step.run
      .replaceAll(`\${{ steps.changesets-not-pending.outputs.pending }}`, "false")
      .replaceAll(`\${{ steps.changesets-not-pending.outputs.tags-created }}`, "@test/test-pkg@1.0.0");
    execFileSync("bash", ["-e", "-o", "pipefail", "-c", script], {
      cwd: checkout,
      stdio: ["ignore", "pipe", "pipe"],
    });
  });
});

describe("tag step outputs", () => {
  function runTagStep(script: string): string {
    const action = parse(readFileSync(new URL("../../action.yaml", import.meta.url), "utf8")) as {
      runs: { steps: { id?: string; run?: string }[] };
    };
    const step = action.runs.steps.find((item) => item.id === "tags");
    if (!step?.run) {
      throw new Error("Tag step not found");
    }
    mkdirSync(path.join(tempDir, "dist"));
    writeFileSync(path.join(tempDir, "dist", "tag-releases.mjs"), script);
    const outputFile = path.join(tempDir, "output");
    writeFileSync(outputFile, "");
    execFileSync("bash", ["-e", "-o", "pipefail", "-c", step.run.replaceAll(`\${{ github.action_path }}`, tempDir)], {
      env: { ...process.env, GITHUB_OUTPUT: outputFile },
      stdio: ["ignore", "pipe", "pipe"],
    });
    return readFileSync(outputFile, "utf8");
  }

  test("does not leave an unterminated output when tagging fails", () => {
    expect(() => runTagStep('throw new Error("Tagging failed");')).toThrow("Tagging failed");
    expect(readFileSync(path.join(tempDir, "output"), "utf8")).toBe("");
  });

  test.each(["", "pkg-a@1.0.0\npkg-b@2.0.0"])("writes a complete output for %j", (tags) => {
    expect(runTagStep(`console.log(${JSON.stringify(tags)});`)).toBe(`created<<EOF\n${tags}\nEOF\n`);
  });
});

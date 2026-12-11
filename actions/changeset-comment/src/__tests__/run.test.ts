import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import * as core from "@actions/core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { runChangesetComment, type CommentClient, type PullRequestDetails } from "../run.js";

vi.mock("@actions/core");

describe("runChangesetComment", () => {
  let tempDir = "";
  let client: CommentClient;
  let pullRequest: PullRequestDetails;
  const listChangedFiles = vi.fn();
  const listCommits = vi.fn();
  const findExistingComment = vi.fn();
  const createComment = vi.fn();
  const updateComment = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "changeset-comment-"));
    fs.writeFileSync(path.join(tempDir, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n", "utf8");
    fs.mkdirSync(path.join(tempDir, "packages", "pkg-a"), { recursive: true });
    fs.writeFileSync(
      path.join(tempDir, "packages", "pkg-a", "package.json"),
      JSON.stringify({ name: "@org/pkg-a", version: "1.0.0" }),
      "utf8",
    );
    fs.mkdirSync(path.join(tempDir, ".changeset"), { recursive: true });

    client = { listChangedFiles, listCommits, findExistingComment, createComment, updateComment };
    pullRequest = {
      owner: "nilzona",
      repo: "repo",
      number: 42,
      title: "feat: add a feature",
      headRef: "feature",
    };
    listCommits.mockResolvedValue([]);
    findExistingComment.mockResolvedValue(undefined);
    createComment.mockResolvedValue(undefined);
    updateComment.mockResolvedValue(undefined);
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test("creates a comment listing packages that will release", () => {
    fs.writeFileSync(
      path.join(tempDir, ".changeset", "pr-42-changes.md"),
      '---\n"@org/pkg-a": patch\n---\n\ndid a thing\n',
      "utf8",
    );
    listChangedFiles.mockResolvedValue([
      { filename: "packages/pkg-a/index.js", status: "modified" },
      { filename: ".changeset/pr-42-changes.md", status: "added" },
    ]);

    return runChangesetComment(tempDir, pullRequest, client).then(() => {
      expect(createComment).toHaveBeenCalledWith(pullRequest, expect.stringContaining("@org/pkg-a@1.0.1"));
      expect(updateComment).not.toHaveBeenCalled();
    });
  });

  test("flags a changed package with no changeset and links to create one", async () => {
    listChangedFiles.mockResolvedValue([{ filename: "packages/pkg-a/index.js", status: "modified" }]);

    await runChangesetComment(tempDir, pullRequest, client);

    expect(createComment).toHaveBeenCalledWith(pullRequest, expect.stringContaining("❌ No changeset found."));
    expect(createComment).toHaveBeenCalledWith(pullRequest, expect.stringContaining("@org/pkg-a"));
  });

  test("updates an existing comment instead of creating a new one", async () => {
    findExistingComment.mockResolvedValue({ id: 7 });
    listChangedFiles.mockResolvedValue([{ filename: "packages/pkg-a/index.js", status: "modified" }]);

    await runChangesetComment(tempDir, pullRequest, client);

    expect(updateComment).toHaveBeenCalledWith(pullRequest, 7, expect.stringContaining("❌ No changeset found."));
    expect(createComment).not.toHaveBeenCalled();
  });

  test("updates a missing-changeset comment when a package is marked none", async () => {
    fs.writeFileSync(path.join(tempDir, ".changeset", "no-release.md"), '---\n"@org/pkg-a": none\n---\n', "utf8");
    findExistingComment.mockResolvedValue({ id: 7 });
    listChangedFiles.mockResolvedValue([
      { filename: "packages/pkg-a/index.js", status: "modified" },
      { filename: ".changeset/no-release.md", status: "added" },
    ]);

    await runChangesetComment(tempDir, pullRequest, client);

    expect(updateComment).toHaveBeenCalledWith(
      pullRequest,
      7,
      expect.stringContaining("Packages marked as not requiring a release:\n- @org/pkg-a"),
    );
    expect(updateComment.mock.calls[0][2]).not.toContain("No package changes detected");
    expect(updateComment.mock.calls[0][2]).not.toContain("No changeset found");
    expect(createComment).not.toHaveBeenCalled();
  });

  test("reports none-marked packages alongside releases and uncovered packages", async () => {
    fs.mkdirSync(path.join(tempDir, "packages", "pkg-b"), { recursive: true });
    fs.writeFileSync(
      path.join(tempDir, "packages", "pkg-b", "package.json"),
      JSON.stringify({ name: "@org/pkg-b", version: "1.0.0" }),
    );
    fs.writeFileSync(
      path.join(tempDir, ".changeset", "mixed.md"),
      '---\n"@org/pkg-a": none\n"@org/pkg-b": patch\n---\n',
    );
    fs.mkdirSync(path.join(tempDir, "packages", "pkg-c"), { recursive: true });
    fs.writeFileSync(
      path.join(tempDir, "packages", "pkg-c", "package.json"),
      JSON.stringify({ name: "@org/pkg-c", version: "1.0.0" }),
    );
    listChangedFiles.mockResolvedValue([
      { filename: "packages/pkg-a/index.js", status: "modified" },
      { filename: "packages/pkg-b/index.js", status: "modified" },
      { filename: "packages/pkg-c/index.js", status: "modified" },
      { filename: ".changeset/mixed.md", status: "added" },
    ]);

    await runChangesetComment(tempDir, pullRequest, client);

    expect(createComment).toHaveBeenCalledWith(
      pullRequest,
      expect.stringContaining("Packages marked as not requiring a release:\n- @org/pkg-a"),
    );
    const body = createComment.mock.calls[0][1] as string;
    expect(body).toContain("@org/pkg-b@1.0.1");
    expect(body).toContain("Changes have also been detected in:\n- @org/pkg-c");
    expect(body).not.toContain("No changeset found");
  });

  test("keeps warning about uncovered packages when another package is marked none", async () => {
    fs.mkdirSync(path.join(tempDir, "packages", "pkg-b"), { recursive: true });
    fs.writeFileSync(
      path.join(tempDir, "packages", "pkg-b", "package.json"),
      JSON.stringify({ name: "@org/pkg-b", version: "1.0.0" }),
    );
    fs.writeFileSync(path.join(tempDir, ".changeset", "no-release.md"), '---\n"@org/pkg-a": none\n---\n');
    listChangedFiles.mockResolvedValue([
      { filename: "packages/pkg-a/index.js", status: "modified" },
      { filename: "packages/pkg-b/index.js", status: "modified" },
      { filename: ".changeset/no-release.md", status: "added" },
    ]);

    await runChangesetComment(tempDir, pullRequest, client);

    const body = createComment.mock.calls[0][1] as string;
    expect(body).toContain("Packages marked as not requiring a release:\n- @org/pkg-a");
    expect(body).toContain("Changes have also been detected in:\n- @org/pkg-b");
    expect(body).not.toContain("No changeset found");
  });

  test("an empty changeset does not cover changed packages", async () => {
    fs.writeFileSync(path.join(tempDir, ".changeset", "empty.md"), "---\n---\n\nNo release.\n", "utf8");
    listChangedFiles.mockResolvedValue([
      { filename: "packages/pkg-a/index.js", status: "modified" },
      { filename: ".changeset/empty.md", status: "added" },
    ]);

    await runChangesetComment(tempDir, pullRequest, client);

    expect(createComment).toHaveBeenCalledWith(pullRequest, expect.stringContaining("❌ No changeset found."));
    expect(createComment).toHaveBeenCalledWith(pullRequest, expect.stringContaining("@org/pkg-a"));
  });

  test("skips commenting when nothing changed and there is no existing comment", async () => {
    listChangedFiles.mockResolvedValue([{ filename: "README.md", status: "modified" }]);

    await runChangesetComment(tempDir, pullRequest, client);

    expect(createComment).not.toHaveBeenCalled();
    expect(updateComment).not.toHaveBeenCalled();
    expect(core.info).toHaveBeenCalledWith(expect.stringContaining("skipping comment"));
  });

  test("still updates a stale comment to the no-changes state when nothing changed", async () => {
    findExistingComment.mockResolvedValue({ id: 7 });
    listChangedFiles.mockResolvedValue([{ filename: "README.md", status: "modified" }]);

    await runChangesetComment(tempDir, pullRequest, client);

    expect(updateComment).toHaveBeenCalledWith(pullRequest, 7, expect.stringContaining("No package changes detected"));
  });

  test("fails before contacting GitHub when the repository is not a monorepo", async () => {
    const singleRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "changeset-comment-single-"));
    fs.writeFileSync(path.join(singleRepoDir, "package.json"), JSON.stringify({ name: "single-package" }), "utf8");

    await expect(runChangesetComment(singleRepoDir, pullRequest, client)).rejects.toThrow(
      "changeset-comment requires a monorepo layout",
    );
    expect(listChangedFiles).not.toHaveBeenCalled();

    fs.rmSync(singleRepoDir, { recursive: true, force: true });
  });
});

import type * as github from "@actions/github";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { GitHubCommentClient } from "../github-client.js";
import type { PullRequestDetails } from "../run.js";

describe("GitHubCommentClient", () => {
  const listFiles = vi.fn();
  const listCommits = vi.fn();
  const listComments = vi.fn();
  const updateComment = vi.fn();
  const createComment = vi.fn();
  const paginate = vi.fn();
  const pullRequest: PullRequestDetails = {
    owner: "nilzona",
    repo: "repo",
    number: 42,
    title: "feat: add a feature",
    headRef: "feature",
  };
  const octokit = {
    paginate,
    rest: {
      pulls: { listFiles, listCommits },
      issues: { listComments, updateComment, createComment },
    },
  } as unknown as ReturnType<typeof github.getOctokit>;
  const client = new GitHubCommentClient(octokit);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("lists all changed files including status and rename info", async () => {
    paginate.mockResolvedValue([
      { filename: "packages/pkg-a/new.ts", status: "renamed", previous_filename: "packages/pkg-a/old.ts" },
    ]);

    await expect(client.listChangedFiles(pullRequest)).resolves.toEqual([
      { filename: "packages/pkg-a/new.ts", status: "renamed", previousFilename: "packages/pkg-a/old.ts" },
    ]);
    expect(paginate).toHaveBeenCalledWith(listFiles, {
      owner: "nilzona",
      repo: "repo",
      pull_number: 42,
      per_page: 100,
    });
  });

  test("splits commit messages into subject and body", async () => {
    paginate.mockResolvedValue([
      { commit: { message: "fix: broken thing\n\nBREAKING CHANGE: oops" } },
      { commit: { message: "chore: tidy up" } },
    ]);

    await expect(client.listCommits(pullRequest)).resolves.toEqual([
      { subject: "fix: broken thing", body: "BREAKING CHANGE: oops" },
      { subject: "chore: tidy up", body: "" },
    ]);
  });

  test("finds the comment carrying the marker", async () => {
    paginate.mockResolvedValue([
      { id: 1, body: "hello" },
      { id: 2, body: "<!-- changeset-comment-bot -->\nsomething" },
    ]);

    await expect(client.findExistingComment(pullRequest)).resolves.toEqual({ id: 2 });
  });

  test("returns undefined when no comment has the marker", async () => {
    paginate.mockResolvedValue([{ id: 1, body: "hello" }]);

    await expect(client.findExistingComment(pullRequest)).resolves.toBeUndefined();
  });

  test("updates a comment by id", async () => {
    await client.updateComment(pullRequest, 123, "Updated body");

    expect(updateComment).toHaveBeenCalledWith({
      owner: "nilzona",
      repo: "repo",
      comment_id: 123,
      body: "Updated body",
    });
    expect(createComment).not.toHaveBeenCalled();
  });

  test("creates a comment on the pull request", async () => {
    await client.createComment(pullRequest, "New body");

    expect(createComment).toHaveBeenCalledWith({ owner: "nilzona", repo: "repo", issue_number: 42, body: "New body" });
    expect(updateComment).not.toHaveBeenCalled();
  });
});

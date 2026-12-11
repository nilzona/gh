import * as core from "@actions/core";
import * as github from "@actions/github";

import { GitHubCommentClient } from "./github-client.js";
import { runChangesetComment, type PullRequestDetails } from "./run.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readPullRequestDetails(): PullRequestDetails {
  const payload: unknown = github.context.payload;
  if (!isRecord(payload) || !isRecord(payload["pull_request"])) {
    throw new Error("The pull_request event payload is missing pull request details.");
  }

  const pullRequest = payload["pull_request"];
  const head = pullRequest["head"];
  const number = pullRequest["number"];
  const title = pullRequest["title"];

  if (typeof number !== "number" || typeof title !== "string" || !isRecord(head) || typeof head["ref"] !== "string") {
    throw new Error("The pull_request event payload contains invalid pull request details.");
  }

  return {
    ...github.context.repo,
    number,
    title,
    headRef: head["ref"],
  };
}

async function run(): Promise<void> {
  if (github.context.eventName !== "pull_request") {
    throw new Error("changeset-comment can only run for a pull_request event.");
  }

  const token = core.getInput("github-token", { required: true });
  const rootDir = process.env["GITHUB_WORKSPACE"] || process.cwd();

  await runChangesetComment(rootDir, readPullRequestDetails(), new GitHubCommentClient(github.getOctokit(token)));
}

try {
  await run();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  core.error(message);
  core.setFailed(message);
}

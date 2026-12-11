import fs from "node:fs";
import path from "node:path";

import * as core from "@actions/core";
import { collectMonorepoPackages, detectRepoLayout, type WorkspacePackage } from "workspace-utils";

import {
  buildChangesetLink,
  buildChangesetLinkContent,
  buildCommentBody,
  buildMissingList,
  buildReleasingList,
  collectChangesetEntries,
  detectChangedPackages,
  getAddedChangesetPaths,
  guessBump,
  parseChangesetFrontmatter,
  type ChangedFile,
  type Changeset,
  type CommitInfo,
} from "./changeset-comment.js";

export type PullRequestDetails = {
  owner: string;
  repo: string;
  number: number;
  title: string;
  headRef: string;
};

export interface CommentClient {
  listChangedFiles(pullRequest: PullRequestDetails): Promise<ChangedFile[]>;
  listCommits(pullRequest: PullRequestDetails): Promise<CommitInfo[]>;
  findExistingComment(pullRequest: PullRequestDetails): Promise<{ id: number } | undefined>;
  createComment(pullRequest: PullRequestDetails, body: string): Promise<void>;
  updateComment(pullRequest: PullRequestDetails, commentId: number, body: string): Promise<void>;
}

function discoverPackages(rootDir: string): WorkspacePackage[] {
  const layout = detectRepoLayout(rootDir);
  if (layout.kind !== "monorepo") {
    throw new Error(
      "changeset-comment requires a monorepo layout (pnpm-workspace.yaml with a packages list or a workspaces field in package.json).",
    );
  }

  return collectMonorepoPackages(rootDir, layout.patterns);
}

export async function runChangesetComment(
  rootDir: string,
  pullRequest: PullRequestDetails,
  client: CommentClient,
): Promise<void> {
  const packages = discoverPackages(rootDir);

  const changedFiles = await client.listChangedFiles(pullRequest);
  const changedPackageNames = detectChangedPackages(changedFiles, packages);

  const changesets: Changeset[] = getAddedChangesetPaths(changedFiles)
    .map((filePath) => parseChangesetFrontmatter(fs.readFileSync(path.join(rootDir, filePath), "utf8")))
    .filter((changeset): changeset is Changeset => changeset !== null);
  const mergedBumps = collectChangesetEntries(changesets);

  const releasing = buildReleasingList(mergedBumps, packages);
  const noRelease = packages
    .filter((pkg) => mergedBumps.get(pkg.name) === "none")
    .map((pkg) => pkg.name)
    .toSorted();
  const missing = buildMissingList(changedPackageNames, mergedBumps);

  let changesetLink: string | null = null;
  if (missing.length > 0) {
    const commits = await client.listCommits(pullRequest);
    const bump = guessBump(pullRequest.title, commits);
    const content = buildChangesetLinkContent(missing, bump, pullRequest.title);
    changesetLink = buildChangesetLink({
      repo: `${pullRequest.owner}/${pullRequest.repo}`,
      headRef: pullRequest.headRef,
      prNumber: String(pullRequest.number),
      content,
    });
  }

  const body = buildCommentBody({ releasing, missing, changesetLink, noRelease });
  const existing = await client.findExistingComment(pullRequest);

  if (releasing.length === 0 && missing.length === 0 && noRelease.length === 0 && !existing) {
    core.info("No package changes detected in this pull request; skipping comment.");
    return;
  }

  if (existing) {
    await client.updateComment(pullRequest, existing.id, body);
  } else {
    await client.createComment(pullRequest, body);
  }
}

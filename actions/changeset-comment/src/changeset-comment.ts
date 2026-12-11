import path from "node:path";

import type { WorkspacePackage } from "workspace-utils";

export const COMMENT_MARKER = "<!-- changeset-comment-bot -->";

export type Bump = "none" | "patch" | "minor" | "major";

const SEVERITY: Record<Bump, number> = { none: 0, patch: 1, minor: 2, major: 3 };

export type ChangedFile = {
  filename: string;
  status: string;
  previousFilename?: string;
};

export type CommitInfo = {
  subject: string;
  body: string;
};

export type Changeset = {
  packages: Record<string, Bump>;
  description: string;
};

export type ReleasingEntry = { name: string; nextVersion: string };

export function parseChangesetFrontmatter(content: string): Changeset | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content.trimStart());
  if (!match) {
    return null;
  }

  const [, frontmatter, rest] = match;
  const packages: Record<string, Bump> = {};
  for (const line of frontmatter.split(/\r?\n/)) {
    const entry = /^"([^"]+)":\s*(major|minor|patch|none)\s*$/.exec(line.trim());
    if (entry) {
      packages[entry[1]] = entry[2] as Bump;
    }
  }

  if (Object.keys(packages).length === 0) {
    return null;
  }

  return { packages, description: rest.trim() };
}

export function bumpVersion(version: string, bump: Bump): string {
  const [major, minor, patch] = version.split(".").map(Number);
  if (bump === "major") {
    return `${major + 1}.0.0`;
  }
  if (bump === "minor") {
    return `${major}.${minor + 1}.0`;
  }
  return `${major}.${minor}.${patch + 1}`;
}

export function guessBump(prTitle: string | undefined, commits: CommitInfo[] = []): "major" | "minor" | "patch" {
  const breaking = /BREAKING CHANGE/;
  const titleMatch = /^(\w+)(\([^)]*\))?(!)?:\s*.+/.exec(prTitle ?? "");
  const isBreaking =
    Boolean(titleMatch?.[3]) ||
    breaking.test(prTitle ?? "") ||
    commits.some((commit) => breaking.test(`${commit.subject}\n${commit.body}`));

  if (isBreaking) {
    return "major";
  }
  if (titleMatch?.[1]?.toLowerCase() === "feat") {
    return "minor";
  }
  return "patch";
}

function normalizeRepoPath(value: string): string {
  return value
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "")
    .replace(/\/+$/, "");
}

export function detectChangedPackages(changedFiles: ChangedFile[], packages: WorkspacePackage[]): Set<string> {
  const changed = new Set<string>();

  for (const { filename } of changedFiles) {
    if (!filename || path.basename(filename) === "CHANGELOG.md") {
      continue;
    }

    const filePath = normalizeRepoPath(filename);
    for (const pkg of packages) {
      const dir = normalizeRepoPath(pkg.relDir);
      if (filePath === dir || filePath.startsWith(`${dir}/`)) {
        changed.add(pkg.name);
        break;
      }
    }
  }

  return changed;
}

export function getAddedChangesetPaths(changedFiles: ChangedFile[]): string[] {
  return changedFiles
    .filter(
      ({ status, filename }) => status === "added" && filename.startsWith(".changeset/") && filename.endsWith(".md"),
    )
    .map(({ filename }) => filename);
}

export function collectChangesetEntries(changesets: Changeset[]): Map<string, Bump> {
  const merged = new Map<string, Bump>();

  for (const changeset of changesets) {
    for (const [name, bump] of Object.entries(changeset.packages)) {
      const current = merged.get(name);
      if (!current || SEVERITY[bump] > SEVERITY[current]) {
        merged.set(name, bump);
      }
    }
  }

  return merged;
}

export function buildReleasingList(mergedBumps: Map<string, Bump>, packages: WorkspacePackage[]): ReleasingEntry[] {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const releasing: ReleasingEntry[] = [];

  for (const [name, bump] of mergedBumps) {
    if (bump === "none") {
      continue;
    }

    const pkg = byName.get(name);
    if (!pkg?.version) {
      continue;
    }

    releasing.push({ name, nextVersion: bumpVersion(pkg.version, bump) });
  }

  return releasing.toSorted((a, b) => a.name.localeCompare(b.name));
}

export function buildMissingList(changedPackageNames: Set<string>, mergedBumps: Map<string, Bump>): string[] {
  return [...changedPackageNames].filter((name) => !mergedBumps.has(name)).toSorted();
}

export function buildChangesetLinkContent(missingPackages: string[], bump: Bump, description?: string): string {
  const frontmatter = missingPackages.map((name) => `"${name}": ${bump}`).join("\n");
  const body = description?.trim() ? description.trim() : "Describe the change here.";
  return `---\n${frontmatter}\n---\n\n${body}\n`;
}

export function buildChangesetLink({
  repo,
  headRef,
  prNumber,
  content,
}: {
  repo: string;
  headRef: string;
  prNumber: string;
  content: string;
}): string {
  const filename = `.changeset/pr-${prNumber}-changes.md`;
  const query = [
    ["filename", filename],
    ["value", content],
  ]
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return `https://github.com/${repo}/new/${headRef}?${query}`;
}

export function buildCommentBody({
  releasing,
  missing,
  changesetLink,
  noRelease = [],
}: {
  releasing: ReleasingEntry[];
  missing: string[];
  changesetLink: string | null;
  noRelease?: string[];
}): string {
  const releasingLines = () => releasing.map((pkg) => `- ${pkg.name}@${pkg.nextVersion}`).join("\n");
  const missingLines = () => missing.map((name) => `- ${name}`).join("\n");
  const linkLine = `[Click here](${changesetLink}) to create a changeset`;
  const noReleaseSection = noRelease.length
    ? `\n\nPackages marked as not requiring a release:\n${noRelease.map((name) => `- ${name}`).join("\n")}`
    : "";

  if (releasing.length === 0 && missing.length === 0) {
    if (noRelease.length > 0) {
      return `${COMMENT_MARKER}\n✅ Changeset detected.${noReleaseSection}`;
    }
    return `${COMMENT_MARKER}\n😎 No package changes detected in this PR.`;
  }
  if (releasing.length > 0 && missing.length === 0) {
    return `${COMMENT_MARKER}\n✅ Changeset detected, the following packages will be released:\n${releasingLines()}${noReleaseSection}`;
  }
  if (releasing.length > 0) {
    return `${COMMENT_MARKER}\n⚠️ Changeset detected, the following packages will be released:\n${releasingLines()}${noReleaseSection}\n\nChanges have also been detected in:\n${missingLines()}\n\n${linkLine}`;
  }
  if (noRelease.length > 0) {
    return `${COMMENT_MARKER}\n⚠️ Changeset detected.${noReleaseSection}\n\nChanges have also been detected in:\n${missingLines()}\n\n${linkLine}`;
  }
  return `${COMMENT_MARKER}\n❌ No changeset found.\n\nChanges have been detected in:\n${missingLines()}\n\n${linkLine}`;
}

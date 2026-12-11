import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { collectMonorepoPackages, detectRepoLayout, type WorkspacePackage } from "workspace-utils";

import { computeMissingSingleRepoTag, computeMissingTags } from "./tag-released-packages.js";

const root = process.cwd();

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function listExistingTags(): Set<string> {
  const existingTags = new Set<string>();
  const remoteTags = git(["ls-remote", "--tags", "--refs", "origin"]);
  for (const line of remoteTags.split("\n").filter(Boolean)) {
    const ref = line.slice(line.indexOf("\t") + 1);
    if (ref.startsWith("refs/tags/")) {
      existingTags.add(ref.slice("refs/tags/".length));
    }
  }
  return existingTags;
}

function hasVersion(pkg: WorkspacePackage): pkg is WorkspacePackage & { version: string } {
  return pkg.version !== undefined;
}

function computeNewTags(existingTags: Set<string>): string[] {
  const layout = detectRepoLayout(root);

  if (layout.kind === "monorepo") {
    const packages = collectMonorepoPackages(root, layout.patterns).filter(hasVersion);
    return computeMissingTags(packages, existingTags);
  }

  const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version?: string };
  if (!version) {
    return [];
  }

  const tag = computeMissingSingleRepoTag(version, existingTags);
  return tag ? [tag] : [];
}

const newTags = computeNewTags(listExistingTags());

if (newTags.length === 0) {
  console.error("No new package tags to create.");
} else {
  git(["push", "origin", ...newTags.map((tag) => `HEAD:refs/tags/${tag}`)]);
  console.error(`Created and pushed tags: ${newTags.join(", ")}`);
}

console.log(newTags.join("\n"));

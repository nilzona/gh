import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { buildReleaseNotes, extractLatestChangelogSection, type ChangelogEntry } from "./build-release-notes.js";

const root = process.cwd();

// Include untracked files: `pnpm version -r` creates CHANGELOG.md for packages releasing for the first time.
const changedChangelogs = new Set(
  execSync("git ls-files --modified --others --exclude-standard -- 'packages/*/CHANGELOG.md'", {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)
    .toSorted(),
);

const entries: ChangelogEntry[] = [];

for (const relativePath of changedChangelogs) {
  const changelogPath = path.join(root, relativePath);
  const packageJsonPath = path.join(path.dirname(changelogPath), "package.json");
  if (!existsSync(changelogPath) || !existsSync(packageJsonPath)) {
    continue;
  }

  const { name } = JSON.parse(readFileSync(packageJsonPath, "utf8")) as { name: string };
  const section = extractLatestChangelogSection(readFileSync(changelogPath, "utf8"));
  if (!section) {
    continue;
  }

  entries.push({ name, version: section.version, body: section.body });
}

console.log(buildReleaseNotes(entries));

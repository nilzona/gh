import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
// src/build-release-notes.ts
/**
* `pnpm version -r` writes newest-first `## <version>` sections; the first one
* is the version that was just released.
*/
function extractLatestChangelogSection(content) {
	const firstHeaderIndex = content.indexOf("## ");
	if (firstHeaderIndex === -1) return null;
	const rest = content.slice(firstHeaderIndex);
	const nextHeaderIndex = rest.indexOf("\n## ", 3);
	const section = nextHeaderIndex === -1 ? rest : rest.slice(0, nextHeaderIndex);
	const firstLineEnd = section.indexOf("\n");
	return {
		version: section.slice(3, firstLineEnd).trim(),
		body: section.slice(firstLineEnd + 1).trim()
	};
}
function buildReleaseNotes(entries) {
	if (entries.length === 0) return "No package releases in this change set.";
	return entries.map(({ name, version, body }) => `### ${name}@${version}\n\n${body}`).join("\n\n");
}
// src/index.ts
const root = process.cwd();
const changedChangelogs = new Set(execSync("git ls-files --modified --others --exclude-standard -- 'packages/*/CHANGELOG.md'", {
	cwd: root,
	encoding: "utf8"
}).split("\n").filter(Boolean).toSorted());
const entries = [];
for (const relativePath of changedChangelogs) {
	const changelogPath = path.join(root, relativePath);
	const packageJsonPath = path.join(path.dirname(changelogPath), "package.json");
	if (!existsSync(changelogPath) || !existsSync(packageJsonPath)) continue;
	const { name } = JSON.parse(readFileSync(packageJsonPath, "utf8"));
	const section = extractLatestChangelogSection(readFileSync(changelogPath, "utf8"));
	if (!section) continue;
	entries.push({
		name,
		version: section.version,
		body: section.body
	});
}
console.log(buildReleaseNotes(entries));
export {};

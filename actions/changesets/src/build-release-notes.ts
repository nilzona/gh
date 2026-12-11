export type ChangelogEntry = { name: string; version: string; body: string };

export type ChangelogSection = { version: string; body: string };

/**
 * `pnpm version -r` writes newest-first `## <version>` sections; the first one
 * is the version that was just released.
 */
export function extractLatestChangelogSection(content: string): ChangelogSection | null {
  const firstHeaderIndex = content.indexOf("## ");
  if (firstHeaderIndex === -1) {
    return null;
  }

  const rest = content.slice(firstHeaderIndex);
  const nextHeaderIndex = rest.indexOf("\n## ", 3);
  const section = nextHeaderIndex === -1 ? rest : rest.slice(0, nextHeaderIndex);
  const firstLineEnd = section.indexOf("\n");
  const version = section.slice(3, firstLineEnd).trim();
  const body = section.slice(firstLineEnd + 1).trim();

  return { version, body };
}

export function buildReleaseNotes(entries: ChangelogEntry[]): string {
  if (entries.length === 0) {
    return "No package releases in this change set.";
  }

  return entries.map(({ name, version, body }) => `### ${name}@${version}\n\n${body}`).join("\n\n");
}

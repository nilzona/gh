export type ReleasablePackage = { name: string; version: string };

export function formatPackageTag(pkg: ReleasablePackage): string {
  return `${pkg.name}@${pkg.version}`;
}

export function formatSingleRepoTag(version: string): string {
  return `v${version}`;
}

/**
 * Tags to create for a monorepo's public packages, skipping any package whose
 * current version already has a tag from a previous release.
 */
export function computeMissingTags(packages: ReleasablePackage[], existingTags: ReadonlySet<string>): string[] {
  const tags: string[] = [];

  for (const pkg of packages) {
    const tag = formatPackageTag(pkg);
    if (!existingTags.has(tag)) {
      tags.push(tag);
    }
  }

  return tags;
}

/** The single-repo tag to create, or null when the current version is already tagged. */
export function computeMissingSingleRepoTag(version: string, existingTags: ReadonlySet<string>): string | null {
  const tag = formatSingleRepoTag(version);
  return existingTags.has(tag) ? null : tag;
}

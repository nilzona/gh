# resolve-dist-tag

Tells a release of the newest line apart from a maintenance release of an older line, so that a release from a branch such as `release/1.0.x` does not move npm `latest` or the GitHub Latest release backwards.

The [Publish NPM Package](../../docs/publish-npm-package.md), [Release](../../docs/release.md) and [Semver Release Monorepo](../../docs/semver-release-monorepo.md) workflows run it for you. Callers need no new inputs.

## Rule

1. A run on the default branch is always the latest release. Releases from `main` behave as before, prereleases included.
2. Otherwise the release tag is compared with the other stable tags of the same package on origin (`v*` for `v1.0.3`, `pkg@*` for `pkg@1.0.3`), from any branch, using `sort -V`.
3. If one of them is higher, it is a maintenance release: `1.0.3` after `2.1.0` publishes under `release-1.0` and its GitHub release is not marked Latest. Otherwise it is the latest release.

No matching tag, for example a repository that does not tag its releases, keeps the latest release. A failing `git ls-remote` fails the step instead of guessing.

Comparing versions works for tag-triggered runs too, whose ref is a tag rather than a branch.

## Inputs

| Input            | Description                                                                                                                                                        | Default |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| `tag`            | Release tag, e.g. `v1.2.3` or `pkg@1.2.3`.                                                                                                                         | `""`    |
| `package-folder` | Folder with the package.json. When `tag` is empty, the tag is the first of `<name>@<version>`, `<unscoped name>@<version>` and `v<version>` that exists on origin. | `.`     |

## Outputs

| Output               | Description                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| `dist-tag`           | `latest`, or `release-<major>.<minor>` for a maintenance release.                                       |
| `is-latest`          | `"false"` for a maintenance release. Use it for the GitHub release `make_latest`.                       |
| `is-latest-in-major` | `"false"` when a higher stable release in the same major exists. Use it before moving a `v<major>` tag. |

Run [resolve-dist-tag.sh](resolve-dist-tag.sh) locally inside any clone with `RELEASE_TAG=v1.0.3 ./resolve-dist-tag.sh`.

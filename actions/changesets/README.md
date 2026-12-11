# changesets

Versions workspace packages from pending `.changeset/*.md` change intents and opens a release pull request with generated release notes, or publishes packages when there are no pending intents.

The action assumes a pnpm workspace using [pnpm's native release management](https://pnpm.io/versioning) (`pnpm change` / `pnpm version -r`), which reads and writes `.changeset/*.md` intent files. `version-command` and `publish-command` are configurable, but there is no npm/yarn equivalent of `pnpm version -r`, and the `.changeset/*.md` intent format itself is pnpm's own feature. The action checks for a `pnpm-lock.yaml` in the working directory before doing anything else and fails immediately if it's missing, so an npm or yarn repo gets a clear message instead of a confusing failure partway through.

By default this also means `pnpm` itself must already be on `PATH` (e.g. via `pnpm/action-setup`) before this action runs. Before running `version-command` or `publish-command`, the action checks whether the command's first word resolves on `PATH` and fails immediately with a clear message if it doesn't, instead of letting it fail deep inside a `pnpm version -r`/`pnpm publish-packages` (or custom) invocation.

## Release tags

`pnpm version -r` never creates git tags — [recursive mode always skips them](https://pnpm.io/cli/version), unlike `@changesets/cli`'s `publish` command. After a successful publish, this action restores that behavior: it tags every public workspace package whose current version doesn't already have a tag, as `<package-name>@<version>`, preserving the npm scope (e.g. `@org/pkg-a@1.2.3` or `pkg-a@1.2.3`), and pushes the new tags. A single-package (non-monorepo) repo is tagged `v<version>` instead, matching `get-workspace-versions`'s convention. Packages whose version didn't change this release already have a tag from a previous one, so nothing happens for them — the check is idempotent, not a diff against the previous commit. Existing scope-stripped tags are left untouched and do not prevent creation of the correctly scoped tags. The first release after adopting this action will retroactively tag every currently-public package at its current version if the corresponding tag is missing.

## Usage

```yaml
name: Release

permissions:
  contents: write
  pull-requests: write

on:
  push:
    branches:
      - main

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          token: ${{ secrets.GH_ACCESS_TOKEN }}
      - uses: nilzona/gh/actions/changesets@v1
        with:
          github-token: ${{ secrets.GH_ACCESS_TOKEN }}
```

## Inputs

| Input             | Description                                                                          | Default                            |
| ----------------- | ------------------------------------------------------------------------------------ | ---------------------------------- |
| `github-token`    | GitHub token used to push the release branch and open the pull request               | _(required)_                       |
| `version-command` | Command used to version packages from pending change intents                         | `pnpm version -r`                  |
| `publish-command` | Command used to publish packages when nothing is pending                             | `pnpm publish-packages`            |
| `branch`          | Branch to push the release pull request to                                           | `changeset-release/main`           |
| `commit-message`  | Commit message for the version bump commit                                           | `chore(release): version packages` |
| `title`           | Title of the release pull request                                                    | `chore(release): version packages` |
| `committer`       | Git committer for the release commit, as `Name <email>`                              | _(required)_                       |
| `author`          | Git author for the release commit, as `Name <email>`                                 | _(required)_                       |
| `dry-run`         | Skips opening the release pull request and publishing, mainly for testing the action | `false`                            |

## Outputs

| Output                | Description                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| `pending`             | `"true"` when pending change intents were versioned, `"false"` when packages were published instead |
| `release-notes`       | Release notes built from the changed `CHANGELOG.md` files, when there were pending change intents   |
| `pull-request-number` | Number of the created or updated release pull request, when one was opened                          |
| `tags-created`        | Newline-separated list of package release tags created and pushed, when packages were published     |

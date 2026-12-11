# changeset-comment

Comments on a pull request with the workspace packages that will release from pending `.changeset/*.md` change intents, and flags packages with detected changes but no changeset.

The action supports:

- `pnpm-workspace.yaml` (or `pnpm-workspaces.yaml`) with a `packages` list
- `workspaces` in the root `package.json`, in array or `{ "packages": [] }` form

Private workspace packages are excluded. When at least one changed package has no changeset, the comment links to a prefilled "create new file" page on GitHub for a changeset covering the missing packages, guessing the version bump from the pull request title and commits (`feat` → minor, a `!` or `BREAKING CHANGE` → major, otherwise patch).

The action posts or updates a single comment (marked with a hidden `<!-- changeset-comment-bot -->` tag) rather than adding a new one on every push.

To explicitly indicate that a changed package does not need a release, list it in a changeset with a `none` bump, for example `"@example/core": none`. The comment lists these packages separately. An empty changeset does not cover changed packages; each must be named with a bump or `none`.

## Usage

```yaml
name: Changesets

on:
  pull_request:
    branches:
      - main

permissions:
  contents: read
  pull-requests: write

jobs:
  changeset:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: nilzona/gh/actions/changeset-comment@v1
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

The action reads the pull request's changed files and commits through the GitHub API, so a shallow checkout is enough.

## Inputs

| Input          | Description                                                                             |
| -------------- | --------------------------------------------------------------------------------------- |
| `github-token` | GitHub token used to read the pull request's changed files and commits, and to comment. |

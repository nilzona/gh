# gh-workflows

## Workflows

Useful reusable github workflows targeting qmfe use cases.

| Workflow  | Description                          |
| --------- | -----------------------------------  |
| none      | There are no workflows to re-use yet |

## Actions

Useful github actions targeting qmfe use cases

| Action                                                                             | Description                                                            |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [changeset-comment](./actions/changeset-comment/README.md)                         | Comments on a PR with the packages a pending changeset will release    |
| [changesets](./actions/changesets/README.md)                                       | Versions packages from pending changesets and opens a release PR       |
| [resolve-dist-tag](./actions/resolve-dist-tag/README.md)                           | Keeps maintenance releases off npm `latest` and GitHub Latest          |

## Releasing

Run [this workflow](https://github.com/nilzona/gh/actions/workflows/semver-release.yaml) from the main branch.

This will create a new semver release based on the git history since the last release.

It will push a release tag (e.g v5.6.7) and also move the major tag (e.g v5) to point to this release. Consuming repos pointing to e.g `v5` will not have to do anything to pick up the latest release.

A run from a maintenance branch moves the major tag only when its release is the highest in that major, and is not marked as the Latest GitHub release when a higher release exists. See [resolve-dist-tag](./actions/resolve-dist-tag/README.md).

#!/usr/bin/env bash
# Decides whether a release is the newest one or a maintenance release from an older line.
#
# Inputs (env):
#   RELEASE_TAG     Release tag, e.g. `v1.2.3` or `pkg@1.2.3`. When empty, the tag is found from
#                   PACKAGE_FOLDER/package.json: `<name>@<version>`, `<unscoped name>@<version>`
#                   or `v<version>`, whichever exists on origin.
#   PACKAGE_FOLDER  Folder with the package.json (default `.`).
#   REF_NAME        Branch or tag the run is on.
#   DEFAULT_BRANCH  Default branch of the repository. Runs on it always count as the latest release.
#
# Outputs (GITHUB_OUTPUT, or stdout): dist-tag, is-latest, is-latest-in-major.
set -euo pipefail

out="${GITHUB_OUTPUT:-/dev/stdout}"

emit() {
  echo "dist-tag=$1"
  echo "is-latest=$2"
  echo "is-latest-in-major=$3"
} >> "$out"

if [ -n "${DEFAULT_BRANCH:-}" ] && [ "${REF_NAME:-}" = "$DEFAULT_BRANCH" ]; then
  echo "Running on the default branch '$DEFAULT_BRANCH': latest release."
  emit latest true true
  exit 0
fi

remote_tags() {
  git ls-remote --tags --refs origin "refs/tags/$1" | sed 's#.*refs/tags/##'
}

tag="${RELEASE_TAG:-}"
manifest="${PACKAGE_FOLDER:-.}/package.json"
if [ -z "$tag" ] && [ -f "$manifest" ]; then
  name=$(jq -r '.name // empty' "$manifest")
  version=$(jq -r '.version // empty' "$manifest")
  for candidate in "$name@$version" "${name#@*/}@$version" "v$version"; do
    if [ -n "$(remote_tags "$candidate")" ]; then
      tag="$candidate"
      break
    fi
  done
fi

# Split `pkg@1.2.3`, `@scope/pkg@1.2.3` or `v1.2.3` into prefix and version.
if [[ "$tag" == ?*@* ]]; then
  version="${tag##*@}"
else
  version="${tag#"${tag%%[0-9]*}"}"
fi
prefix="${tag%"$version"}"
core="${version%%-*}"

if [ -z "$tag" ] || ! [[ "$core" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "No release tag found for this version: latest release."
  emit latest true true
  exit 0
fi

# Earlier stable releases of the same package, from any branch.
others=$(remote_tags "$prefix*" | while read -r t; do
  [ "${t#"$prefix"}" != "$t" ] || continue
  v="${t#"$prefix"}"
  if [[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] && [ "$v" != "$version" ]; then echo "$v"; fi
done)

# True when $2 is a higher version than $1.
higher() { [ -n "$2" ] && [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -1)" = "$2" ]; }

highest=$(printf '%s\n' "$others" | sed '/^$/d' | sort -V | tail -1)
major="${core%%.*}"
highest_in_major=$(printf '%s\n' "$others" | grep "^$major\." | sort -V | tail -1 || true)

is_latest=true
higher "$core" "$highest" && is_latest=false
is_latest_in_major=true
higher "$core" "$highest_in_major" && is_latest_in_major=false

if [ "$is_latest" = true ]; then
  echo "$tag is the highest release: latest."
  emit latest true "$is_latest_in_major"
else
  minor="${core#*.}"
  dist_tag="release-$major.${minor%%.*}"
  echo "$tag is lower than ${prefix}$highest (maintenance release): $dist_tag, not the Latest GitHub release."
  emit "$dist_tag" false "$is_latest_in_major"
fi

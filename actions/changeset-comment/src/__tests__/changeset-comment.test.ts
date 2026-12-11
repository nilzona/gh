import { describe, expect, test } from "vitest";
import type { WorkspacePackage } from "workspace-utils";

import {
  buildChangesetLink,
  buildChangesetLinkContent,
  buildCommentBody,
  buildMissingList,
  buildReleasingList,
  bumpVersion,
  collectChangesetEntries,
  detectChangedPackages,
  getAddedChangesetPaths,
  guessBump,
  parseChangesetFrontmatter,
  type ChangedFile,
} from "../changeset-comment.js";

function pkg(name: string, relDir: string, version: string): WorkspacePackage {
  return { name, relDir, version, private: false };
}

describe("parseChangesetFrontmatter", () => {
  test("parses a single package changeset", () => {
    const content = '---\n"@org/frontend-utility": patch\n---\n\nNo real change.\n';
    expect(parseChangesetFrontmatter(content)).toEqual({
      packages: { "@org/frontend-utility": "patch" },
      description: "No real change.",
    });
  });

  test("parses multiple packages", () => {
    const content = '---\n"@org/repo1": minor\n"@org/repo2": patch\n---\n\n- did a thing\n';
    expect(parseChangesetFrontmatter(content)?.packages).toEqual({
      "@org/repo1": "minor",
      "@org/repo2": "patch",
    });
  });

  test("returns null for content without frontmatter", () => {
    expect(parseChangesetFrontmatter("just some text")).toBeNull();
  });

  test("returns null when frontmatter has no valid entries", () => {
    expect(parseChangesetFrontmatter("---\nnot a valid line\n---\n\nbody\n")).toBeNull();
  });
});

describe("bumpVersion", () => {
  test("bumps patch", () => {
    expect(bumpVersion("3.2.5", "patch")).toBe("3.2.6");
  });
  test("bumps minor", () => {
    expect(bumpVersion("3.2.5", "minor")).toBe("3.3.0");
  });
  test("bumps major", () => {
    expect(bumpVersion("3.2.5", "major")).toBe("4.0.0");
  });
});

describe("guessBump", () => {
  test("guesses minor for feat", () => {
    expect(guessBump("feat: add thing")).toBe("minor");
  });
  test("guesses patch for fix", () => {
    expect(guessBump("fix: broken thing")).toBe("patch");
  });
  test("guesses patch for chore", () => {
    expect(guessBump("chore: tidy up")).toBe("patch");
  });
  test("guesses major for a title with a bang", () => {
    expect(guessBump("feat!: rework api")).toBe("major");
  });
  test("guesses major when a commit body has BREAKING CHANGE", () => {
    expect(guessBump("fix: small tweak", [{ subject: "fix: small tweak", body: "BREAKING CHANGE: oops" }])).toBe(
      "major",
    );
  });
  test("defaults to patch when the title isn't conventional", () => {
    expect(guessBump("Update readme")).toBe("patch");
  });
});

describe("detectChangedPackages", () => {
  const packages = [
    pkg("@org/repo1", "packages/repo1", "5.3.10"),
    pkg("@org/frontend-utility", "packages/frontend-utility", "2.0.40"),
  ];

  test("matches a file under a package directory", () => {
    const changed = detectChangedPackages([{ filename: "packages/repo1/index.js", status: "modified" }], packages);
    expect([...changed]).toEqual(["@org/repo1"]);
  });

  test("ignores CHANGELOG.md", () => {
    const changed = detectChangedPackages([{ filename: "packages/repo1/CHANGELOG.md", status: "modified" }], packages);
    expect([...changed]).toEqual([]);
  });

  test("ignores files outside any public package", () => {
    const changed = detectChangedPackages([{ filename: "parcels/example/index.js", status: "modified" }], packages);
    expect([...changed]).toEqual([]);
  });
});

describe("getAddedChangesetPaths", () => {
  test("keeps only added .changeset/*.md files", () => {
    const files: ChangedFile[] = [
      { filename: ".changeset/wet-cobras-end.md", status: "added" },
      { filename: ".changeset/ledger.yaml", status: "modified" },
      { filename: "packages/repo1/index.js", status: "added" },
      { filename: ".changeset/old-one.md", status: "removed" },
    ];
    expect(getAddedChangesetPaths(files)).toEqual([".changeset/wet-cobras-end.md"]);
  });
});

describe("collectChangesetEntries / buildReleasingList / buildMissingList", () => {
  const packages = [pkg("@org/repo2", "packages/repo2", "3.2.0"), pkg("@org/repo1", "packages/repo1", "1.2.2")];

  test("takes the highest severity bump when a package appears in multiple changesets", () => {
    const merged = collectChangesetEntries([
      { packages: { "@org/repo2": "patch" }, description: "" },
      { packages: { "@org/repo2": "minor" }, description: "" },
    ]);
    expect(merged.get("@org/repo2")).toBe("minor");
  });

  test("sorts the releasing list by package name and computes next versions", () => {
    const merged = collectChangesetEntries([
      { packages: { "@org/repo2": "minor", "@org/repo1": "patch" }, description: "" },
    ]);
    expect(buildReleasingList(merged, packages)).toEqual([
      { name: "@org/repo1", nextVersion: "1.2.3" },
      { name: "@org/repo2", nextVersion: "3.3.0" },
    ]);
  });

  test("excludes packages whose only bump is none from releasing but not from covered", () => {
    const merged = collectChangesetEntries([{ packages: { "@org/repo2": "none" }, description: "" }]);
    expect(buildReleasingList(merged, packages)).toEqual([]);
    expect(buildMissingList(new Set(["@org/repo2"]), merged)).toEqual([]);
  });

  test("lists changed packages with no changeset as missing", () => {
    const merged = collectChangesetEntries([{ packages: { "@org/repo2": "patch" }, description: "" }]);
    const changed = new Set(["@org/repo2", "@org/repo1"]);
    expect(buildMissingList(changed, merged)).toEqual(["@org/repo1"]);
  });
});

describe("buildChangesetLinkContent / buildChangesetLink", () => {
  test("builds frontmatter and a plain-text description from the PR title", () => {
    const content = buildChangesetLinkContent(["@org/repo1"], "patch", "fix: broken thing");
    expect(content).toBe('---\n"@org/repo1": patch\n---\n\nfix: broken thing\n');
  });

  test("falls back to a placeholder description when there is no PR title", () => {
    const content = buildChangesetLinkContent(["@org/repo1"], "patch", "");
    expect(content).toMatch(/\n\nDescribe the change here\.\n$/);
  });

  test("builds a github new-file url pointing at the head branch", () => {
    const url = buildChangesetLink({
      repo: "org/frontend-kit",
      headRef: "feature/foo",
      prNumber: "42",
      content: '---\n"pkg": patch\n---\n\ndid a thing\n',
    });
    expect(url).toMatch(/^https:\/\/github\.com\/org\/frontend-kit\/new\/feature\/foo\?/);
    expect(url).toMatch(/filename=\.changeset%2Fpr-42-changes\.md/);
    expect(url).toMatch(/value=/);
  });
});

describe("buildCommentBody", () => {
  test("renders the all-covered template", () => {
    const body = buildCommentBody({
      releasing: [
        { name: "@org/repo2", nextVersion: "3.2.1" },
        { name: "@org/repo1", nextVersion: "1.2.3" },
      ],
      missing: [],
      changesetLink: null,
    });
    expect(body).toBe(
      "<!-- changeset-comment-bot -->\n✅ Changeset detected, the following packages will be released:\n- @org/repo2@3.2.1\n- @org/repo1@1.2.3",
    );
  });

  test("renders the covered-plus-missing template", () => {
    const body = buildCommentBody({
      releasing: [{ name: "@org/repo2", nextVersion: "3.2.1" }],
      missing: ["@org/repo3"],
      changesetLink: "https://example.test/link",
    });
    expect(body).toBe(
      "<!-- changeset-comment-bot -->\n⚠️ Changeset detected, the following packages will be released:\n- @org/repo2@3.2.1\n\nChanges have also been detected in:\n- @org/repo3\n\n[Click here](https://example.test/link) to create a changeset",
    );
  });

  test("renders the no-changeset template", () => {
    const body = buildCommentBody({
      releasing: [],
      missing: ["@org/repo1", "@org/repo2"],
      changesetLink: "https://example.test/link",
    });
    expect(body).toBe(
      "<!-- changeset-comment-bot -->\n❌ No changeset found.\n\nChanges have been detected in:\n- @org/repo1\n- @org/repo2\n\n[Click here](https://example.test/link) to create a changeset",
    );
  });

  test("renders the nothing-relevant template", () => {
    expect(buildCommentBody({ releasing: [], missing: [], changesetLink: null })).toBe(
      "<!-- changeset-comment-bot -->\n😎 No package changes detected in this PR.",
    );
  });
});

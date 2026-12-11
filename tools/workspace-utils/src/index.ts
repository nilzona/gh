import fs from "node:fs";
import path from "node:path";

import { parse } from "yaml";

export type WorkspacePackage = {
  name: string;
  version: string | undefined;
  private: boolean;
  relDir: string;
};

export type PackageJson = {
  name?: string;
  version?: string;
  private?: boolean;
  workspaces?: unknown;
};

export type RepoLayout = { kind: "monorepo"; patterns: string[] } | { kind: "single" };

export const PNPM_WORKSPACE_FILES = ["pnpm-workspace.yaml", "pnpm-workspaces.yaml"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asPackageJson(value: unknown): PackageJson {
  if (!isRecord(value)) {
    return {};
  }

  const name = typeof value.name === "string" ? value.name : undefined;
  const version = typeof value.version === "string" ? value.version : undefined;
  const privateField = typeof value.private === "boolean" ? value.private : undefined;
  const workspaces = value.workspaces;

  return {
    name,
    version,
    private: privateField,
    workspaces,
  };
}

export function readPackageJson(rootDir: string): PackageJson | null {
  const pkgPath = path.join(rootDir, "package.json");
  if (!fs.existsSync(pkgPath)) {
    return null;
  }

  return asPackageJson(JSON.parse(fs.readFileSync(pkgPath, "utf8")));
}

export function parseWorkspaceFile(fileContent: string): string[] {
  const workspace = parse(fileContent) as unknown;
  if (!isRecord(workspace) || !Array.isArray(workspace.packages)) {
    return [];
  }

  return workspace.packages.filter((item): item is string => typeof item === "string" && item.length > 0);
}

export function extractNpmWorkspacePatterns(pkg: PackageJson | null): string[] {
  if (!pkg) {
    return [];
  }

  const workspaces = pkg.workspaces;

  if (Array.isArray(workspaces)) {
    return workspaces.filter((item): item is string => typeof item === "string" && item.length > 0);
  }

  if (isRecord(workspaces) && Array.isArray(workspaces.packages)) {
    return (workspaces.packages as unknown[]).filter(
      (item): item is string => typeof item === "string" && item.length > 0,
    );
  }

  return [];
}

export function globToRegex(glob: string): RegExp {
  let regex = "^";

  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    const next = glob[i + 1];

    if (ch === "*" && next === "*") {
      if (glob[i + 2] === "/") {
        regex += "(?:.*/)?";
        i += 2;
      } else {
        regex += ".*";
        i += 1;
      }
      continue;
    }

    if (ch === "*") {
      regex += "[^/]*";
      continue;
    }

    if (ch === "{") {
      const closingBrace = glob.indexOf("}", i + 1);
      if (closingBrace !== -1) {
        const alternatives = glob
          .slice(i + 1, closingBrace)
          .split(",")
          .map((part) => part.replace(/[\\^$+?.()|[\]]/g, "\\$&"));
        regex += `(?:${alternatives.join("|")})`;
        i = closingBrace;
        continue;
      }
    }

    if (ch === "?") {
      regex += "[^/]";
      continue;
    }

    if ("\\^$+?.()|{}[]".includes(ch)) {
      regex += `\\${ch}`;
    } else {
      regex += ch;
    }
  }

  regex += "$";
  return new RegExp(regex);
}

export function listPackageDirs(startDir: string): string[] {
  const dirs: string[] = [];
  const stack: string[] = [startDir];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }

    const entries = fs.readdirSync(current, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") {
        continue;
      }

      stack.push(path.join(current, entry.name));
    }

    if (fs.existsSync(path.join(current, "package.json"))) {
      dirs.push(current);
    }
  }

  return dirs;
}

export function detectRepoLayout(rootDir: string): RepoLayout {
  for (const fileName of PNPM_WORKSPACE_FILES) {
    const fullPath = path.join(rootDir, fileName);
    if (!fs.existsSync(fullPath)) {
      continue;
    }

    const content = fs.readFileSync(fullPath, "utf8");
    const patterns = parseWorkspaceFile(content);

    if (patterns.length === 0) {
      throw new Error(
        `${fileName} exists but does not define any packages. This action expects a monorepo with a packages list.`,
      );
    }

    return { kind: "monorepo", patterns };
  }

  const npmPatterns = extractNpmWorkspacePatterns(readPackageJson(rootDir));
  if (npmPatterns.length > 0) {
    return { kind: "monorepo", patterns: npmPatterns };
  }

  return { kind: "single" };
}

export function collectMonorepoPackages(rootDir: string, patterns: string[]): WorkspacePackage[] {
  const includePatterns = patterns.filter((pattern) => !pattern.startsWith("!")).map(globToRegex);
  const excludePatterns = patterns
    .filter((pattern) => pattern.startsWith("!"))
    .map((pattern) => globToRegex(pattern.slice(1)));

  const workspacePackages = listPackageDirs(rootDir)
    .map((dir) => ({
      dir,
      relDir: path.relative(rootDir, dir).replace(/\\/g, "/") || ".",
    }))
    .filter(
      (item) =>
        includePatterns.some((pattern) => pattern.test(item.relDir)) &&
        !excludePatterns.some((pattern) => pattern.test(item.relDir)),
    );

  if (workspacePackages.length === 0) {
    throw new Error(`Workspace patterns ${JSON.stringify(patterns)} matched no package directories.`);
  }

  return workspacePackages
    .map((item) => {
      const packageJsonPath = path.join(item.dir, "package.json");
      const pkg = asPackageJson(JSON.parse(fs.readFileSync(packageJsonPath, "utf8")));

      return {
        name: pkg.name ?? "",
        version: pkg.version,
        private: pkg.private === true,
        relDir: item.relDir,
      };
    })
    .filter((pkg) => !pkg.private)
    .filter((pkg) => pkg.name.length > 0)
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

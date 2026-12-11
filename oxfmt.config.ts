import config from "@qlik/oxfmt-config";
import { defineConfig } from "oxfmt";

export default defineConfig({
  ...config,
  sortImports: true,
  ignorePatterns: [
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "component.yaml",
    ".turbo",
    "**/dist",
    "CHANGELOG.md",
    "**/__snapshots__",
  ],
});

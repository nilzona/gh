import { esm, vitest } from "@qlik/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [esm, vitest],
  ignorePatterns: ["node_modules/**", "**/dist/**", "**/coverage/**", "**/build/**", "**/.turbo/**"],
  overrides: [
    {
      // Node runs this action's TypeScript without a build, so its imports need the .ts extension.
      files: ["actions/update-dependencies/**"],
      rules: { "import/extensions": "off" },
    },
    {
      // These tests assert GitHub Actions expressions, which look like template placeholders.
      files: ["workflow-tests/**"],
      rules: { "no-template-curly-in-string": "off" },
    },
  ],
});

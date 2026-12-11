import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts", "src/tag-releases.ts"],
  deps: {
    onlyBundle: false,
  },
});

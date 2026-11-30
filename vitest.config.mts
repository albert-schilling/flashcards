import { defineConfig } from "vitest/config";

// The root project runs the tests of scripts/; the apps and libs have their own configs.
export default defineConfig({
  test: {
    name: "scripts",
    // Nx runs the tests once; Vitest would otherwise watch in a terminal.
    watch: false,
    include: ["scripts/**/*.test.ts"],
  },
});

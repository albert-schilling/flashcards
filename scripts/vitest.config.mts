import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "scripts",
    // Nx runs the tests once; Vitest would otherwise watch in a terminal.
    watch: false,
  },
});

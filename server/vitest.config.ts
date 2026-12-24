import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    // The integration tests share one database.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});

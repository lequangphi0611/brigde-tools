import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Test CLI spawn process thật; máy CI chậm từng vượt mặc định 5 giây dù không treo.
    testTimeout: process.env.CI ? 15_000 : 5_000,
    include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts", "apps/*/web/src/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});

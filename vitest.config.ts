import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/push_padel_test?schema=public";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/migrate.ts",
    env: { DATABASE_URL: databaseUrl, FASTMAIL_BASE_URL: "" },
    // The tests share one database.
    fileParallelism: false,
  },
});

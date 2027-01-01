import { execSync } from "node:child_process";
import type { TestProject } from "vitest/node";

export default function migrate(project: TestProject) {
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: project.config.env.DATABASE_URL },
    stdio: ["ignore", "ignore", "inherit"],
  });
}

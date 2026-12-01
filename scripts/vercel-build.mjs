import { spawnSync } from "node:child_process";
import { isPostgresUrl, loadEnvFile } from "./load-env.mjs";

loadEnvFile();

const runtimeUrl = process.env.DATABASE_URL ?? "";
if (!isPostgresUrl(runtimeUrl)) {
  console.error("vercel-build: set DATABASE_URL to a postgresql:// connection string (Neon, or Vercel Postgres).");
  console.error("SQLite does not persist on Vercel. See DEPLOY.md.");
  process.exit(1);
}

// DDL prefers a direct connection. Pooled Neon URLs often reject prisma db push.
const directUrl = firstPostgres(process.env.DIRECT_URL, process.env.POSTGRES_URL_NON_POOLING, runtimeUrl);

const pushEnv = { ...process.env, DATABASE_URL: directUrl, CI: process.env.CI || "1" };

run("node", ["scripts/prisma-cli.mjs", "generate"], pushEnv);
run("node", ["scripts/prisma-cli.mjs", "db", "push", "--skip-generate"], pushEnv);

if (process.env.SEED_ON_BUILD === "0") {
  console.log("vercel-build: SEED_ON_BUILD=0, leaving existing rows untouched.");
} else {
  console.log("vercel-build: seeding missing demo materials and machines (existing rows are kept).");
  run("npx", ["tsx", "prisma/seed.ts"], pushEnv);
}

run("npx", ["next", "build"], process.env);

function firstPostgres(...candidates) {
  for (const candidate of candidates) {
    if (isPostgresUrl(candidate)) return candidate;
  }
  return "";
}

function run(command, args, env) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

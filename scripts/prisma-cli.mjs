import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isPostgresUrl, loadEnvFile } from "./load-env.mjs";

loadEnvFile();

const url = process.env.DATABASE_URL ?? "";
const postgres = isPostgresUrl(url);
const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
let schema = schemaPath;
let cleanup = () => {};

if (postgres) {
  // Keep the copy inside the project so Prisma can find package.json.
  // A schema under /tmp makes Prisma walk to / and try to install itself.
  const dir = path.join(process.cwd(), "prisma", ".provider");
  schema = path.join(dir, "schema.prisma");
  const text = readFileSync(schemaPath, "utf8").replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"');
  if (!text.includes('provider = "postgresql"')) {
    console.error("Could not switch the Prisma datasource to postgresql.");
    process.exit(1);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(schema, text);
  cleanup = () => rmSync(dir, { recursive: true, force: true });
}

const args = process.argv.slice(2);
const result = spawnSync("npx", ["prisma", ...args, "--schema", schema], {
  stdio: "inherit",
  env: process.env,
});
cleanup();
process.exit(result.status ?? 1);

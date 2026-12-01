import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

loadEnvFile();

const url = process.env.DATABASE_URL ?? "";
const postgres = /^postgres(ql)?:/i.test(url);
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

function loadEnvFile() {
  const file = path.join(process.cwd(), ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (process.env[key]) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

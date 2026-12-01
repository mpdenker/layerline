import { execSync } from "child_process";
import { rmSync } from "fs";

process.env.DATABASE_URL = "file:/tmp/layerline-test.db";
process.env.LAYERLINE_WEBHOOK_SECRET = "test-secret";
process.env.STAFF_PASSWORD = "test-staff";
process.env.LAYERLINE_DISABLE_OPENSCAD = "1";
process.env.DESIGN_WEBHOOK_URL = "";
process.env.SCHEDULE_WEBHOOK_URL = "";
process.env.PRINTER_BRIDGE_MODE = "simulated";
delete process.env.XAI_API_KEY;
delete process.env.GROK_API_KEY;
delete process.env.AI_GATEWAY_API_KEY;
delete process.env.VERCEL_OIDC_TOKEN;
process.env.LAYERLINE_DISABLE_GATEWAY = "1";

rmSync("/tmp/layerline-test.db", { force: true });
execSync("npx prisma db push --skip-generate --accept-data-loss", {
  stdio: "inherit",
  env: process.env,
});

import("./suite").catch((error) => {
  console.error(error);
  process.exit(1);
});

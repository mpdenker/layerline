import { isStaff, webhookAuthorized } from "@/lib/auth";
import { api } from "@/lib/http";
import { machineSnapshot } from "@/lib/scheduling/schedule";

export async function GET(request: Request) {
  const allowed = webhookAuthorized(request.headers.get("x-layerline-webhook-secret")) || (await isStaff());
  if (!allowed) return api({ ok: false, error: "unauthorized" }, 401);
  return api({ machines: await machineSnapshot() });
}

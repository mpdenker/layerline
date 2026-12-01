import { isStaff, webhookAuthorized } from "@/lib/auth";
import { api } from "@/lib/http";
import { machineCatalog } from "@/lib/scheduling/schedule";

export async function GET(request: Request) {
  const header = request.headers.get("x-layerline-webhook-secret");
  if (header) {
    if (!webhookAuthorized(header)) return api({ ok: false, error: "unauthorized" }, 401);
  } else if (!(await isStaff())) {
    return api({ ok: false, error: "unauthorized" }, 401);
  }
  const onlineOnly = new URL(request.url).searchParams.get("online") === "1";
  return api({ machines: await machineCatalog({ onlineOnly }) });
}

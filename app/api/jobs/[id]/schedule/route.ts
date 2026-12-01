import { webhookAuthorized } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { applyScheduleCallback, parseScheduleBody } from "@/lib/webhooks/apply";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!webhookAuthorized(request.headers.get("x-layerline-webhook-secret"))) {
    return api({ ok: false, error: "unauthorized" }, 401);
  }
  const { id } = await context.params;
  const parsed = parseScheduleBody(await readJson(request));
  if (!parsed.success) return api({ ok: false, error: "invalid_body" }, 400);
  const result = await applyScheduleCallback(id, parsed.data);
  const { statusCode, ...body } = result;
  return api(body, statusCode);
}

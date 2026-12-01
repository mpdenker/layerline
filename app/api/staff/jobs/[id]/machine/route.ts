import { api, readJson } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";
import { overrideMachine } from "@/lib/jobs/staff";
import { staffOnly } from "@/lib/staff-guard";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await staffOnly();
  if (denied) return denied;
  const { id } = await context.params;
  const body = (await readJson(request)) as { machine_id?: string; reason?: string } | null;
  if (!body?.machine_id) return api({ ok: false, error: "invalid_body" }, 400);
  try {
    const job = await overrideMachine(id, body.machine_id, body.reason);
    if (!job) return api({ ok: false, error: "not_found" }, 404);
    return api({ ok: true, job: toPublicJob(job) });
  } catch (error) {
    return api({ ok: false, error: error instanceof Error ? error.message : "override_failed" }, 422);
  }
}

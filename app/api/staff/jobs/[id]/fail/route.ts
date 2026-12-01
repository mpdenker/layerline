import { api, readJson } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";
import { markFailed } from "@/lib/jobs/service";
import { staffOnly } from "@/lib/staff-guard";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await staffOnly();
  if (denied) return denied;
  const { id } = await context.params;
  const body = (await readJson(request)) as { reason?: string } | null;
  const reason = body?.reason?.trim();
  if (!reason) return api({ ok: false, error: "reason_required" }, 400);
  try {
    const job = await markFailed(id, reason);
    if (!job) return api({ ok: false, error: "not_found" }, 404);
    return api({ ok: true, job: toPublicJob(job) });
  } catch (error) {
    return api({ ok: false, error: error instanceof Error ? error.message : "fail_failed" }, 409);
  }
}

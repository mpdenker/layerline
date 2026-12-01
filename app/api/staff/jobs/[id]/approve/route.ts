import { api } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";
import { approveJob } from "@/lib/jobs/staff";
import { staffOnly } from "@/lib/staff-guard";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await staffOnly();
  if (denied) return denied;
  const { id } = await context.params;
  const job = await approveJob(id);
  if (!job) return api({ ok: false, error: "not_found" }, 404);
  return api({ ok: true, job: toPublicJob(job) });
}

import { api } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";
import { reprintJob } from "@/lib/jobs/staff";
import { staffOnly } from "@/lib/staff-guard";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await staffOnly();
  if (denied) return denied;
  const { id } = await context.params;
  try {
    const job = await reprintJob(id);
    if (!job) return api({ ok: false, error: "not_found" }, 404);
    return api({ ok: true, job: toPublicJob(job) });
  } catch (error) {
    return api({ ok: false, error: error instanceof Error ? error.message : "reprint_failed" }, 409);
  }
}

import { sessionId } from "@/lib/auth";
import { coerceProcess } from "@/lib/design/parse";
import { api, readJson } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";
import { reviseDesignedJob } from "@/lib/jobs/service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = (await readJson(request)) as { message?: string; process_override?: unknown } | null;
  const session = await sessionId();
  try {
    const job = await reviseDesignedJob({
      jobId: id,
      sessionId: session,
      message: body?.message?.trim() || null,
      processOverride: coerceProcess(body?.process_override),
    });
    if (!job) return api({ ok: false, error: "not_found" }, 404);
    return api({ ok: true, job: toPublicJob(job) });
  } catch (error) {
    return api({ ok: false, error: error instanceof Error ? error.message : "revise_failed" }, 409);
  }
}

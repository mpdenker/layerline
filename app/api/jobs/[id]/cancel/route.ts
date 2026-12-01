import { sessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { api } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";

const CANCELLABLE = new Set(["received", "designing", "quoted", "accepted", "queued"]);

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await sessionId();
  const job = await prisma.job.findUnique({ where: { id } });
  if (!job || job.sessionId !== session) return api({ ok: false, error: "not_found" }, 404);
  if (!CANCELLABLE.has(job.status)) return api({ ok: false, error: "too_late_to_cancel" }, 409);
  const updated = await prisma.job.update({
    where: { id },
    data: { status: "cancelled", inCart: false, machineId: null, scheduledStart: null, scheduledEnd: null },
    include: { machine: true, material: true },
  });
  await prisma.jobEvent.create({
    data: { jobId: id, type: "cancel", actor: "customer", reason: "Customer cancelled before printing." },
  });
  return api({ ok: true, job: toPublicJob(updated) });
}

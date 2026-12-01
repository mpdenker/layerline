import { isStaff, sessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { api } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = await prisma.job.findUnique({ where: { id }, include: { machine: true, material: true } });
  if (!job) return api({ ok: false, error: "not_found" }, 404);
  const session = await sessionId();
  if (job.sessionId !== session && !(await isStaff())) return api({ ok: false, error: "not_found" }, 404);
  return api({ job: toPublicJob(job) });
}

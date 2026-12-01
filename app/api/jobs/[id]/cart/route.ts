import { sessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { api, readJson } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = (await readJson(request)) as { in_cart?: boolean } | null;
  const session = await sessionId();
  const job = await prisma.job.findUnique({ where: { id } });
  if (!job || job.sessionId !== session) return api({ ok: false, error: "not_found" }, 404);
  if (job.status !== "quoted") return api({ ok: false, error: "not_quoted" }, 409);
  const updated = await prisma.job.update({
    where: { id },
    data: { inCart: Boolean(body?.in_cart) },
    include: { machine: true, material: true },
  });
  await prisma.jobEvent.create({
    data: {
      jobId: id,
      type: "cart",
      actor: "customer",
      reason: updated.inCart ? "Added to cart." : "Removed from cart.",
    },
  });
  return api({ ok: true, job: toPublicJob(updated) });
}

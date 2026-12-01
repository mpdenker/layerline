import { sessionId, isStaff } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { api, readJson } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";
import { createDesignedJob } from "@/lib/jobs/service";
import { coerceProcess } from "@/lib/design/parse";

export async function GET() {
  if (await isStaff()) {
    const jobs = await prisma.job.findMany({ orderBy: { createdAt: "desc" }, include: { machine: true, material: true }, take: 100 });
    return api({ jobs: jobs.map(toPublicJob) });
  }
  const session = await sessionId();
  const jobs = await prisma.job.findMany({
    where: { sessionId: session },
    orderBy: { createdAt: "desc" },
    include: { machine: true, material: true },
  });
  return api({ jobs: jobs.map(toPublicJob) });
}

export async function POST(request: Request) {
  const body = (await readJson(request)) as { prompt?: string; process_override?: unknown } | null;
  const prompt = body?.prompt?.trim();
  if (!prompt) return api({ ok: false, error: "invalid_body" }, 400);
  const session = await sessionId();
  const job = await createDesignedJob({ sessionId: session, prompt, processOverride: coerceProcess(body?.process_override) });
  return api({ ok: true, job: toPublicJob(job) }, 201);
}

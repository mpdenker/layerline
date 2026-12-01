import { sessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { coerceProcess } from "@/lib/design/parse";
import { api, readJson } from "@/lib/http";
import { customerCopy } from "@/lib/jobs/copy";
import { toPublicJob } from "@/lib/jobs/dto";
import { createDesignedJob, reviseDesignedJob } from "@/lib/jobs/service";

export async function POST(request: Request) {
  const body = (await readJson(request)) as {
    message?: string;
    process_override?: unknown;
    conversation_id?: string;
    job_id?: string;
  } | null;
  const message = body?.message?.trim() ?? "";
  const override = coerceProcess(body?.process_override);
  const session = await sessionId();
  if (!message && !body?.job_id) return api({ ok: false, error: "invalid_body" }, 400);

  let conversationId = body?.conversation_id ?? null;
  if (conversationId) {
    const existing = await prisma.conversation.findFirst({ where: { id: conversationId, sessionId: session } });
    if (!existing) conversationId = null;
  }
  if (!conversationId) {
    const created = await prisma.conversation.create({ data: { sessionId: session } });
    conversationId = created.id;
  }

  if (message) {
    await prisma.message.create({ data: { conversationId, role: "user", content: message } });
  }

  try {
    const job = body?.job_id
      ? await reviseDesignedJob({ jobId: body.job_id, sessionId: session, message: message || null, processOverride: override })
      : await createDesignedJob({ sessionId: session, prompt: message, processOverride: override, conversationId });
    if (!job) return api({ ok: false, error: "not_found" }, 404);
    if (!job.conversationId) {
      await prisma.job.update({ where: { id: job.id }, data: { conversationId } });
    }
    const publicJob = toPublicJob(job);
    const content = customerCopy(publicJob);
    await prisma.message.create({ data: { conversationId, role: "assistant", content, jobId: job.id } });
    const messages = await prisma.message.findMany({ where: { conversationId }, orderBy: { createdAt: "asc" } });
    return api({
      ok: true,
      conversation_id: conversationId,
      job: publicJob,
      messages: messages.map((item) => ({ id: item.id, role: item.role, content: item.content, job_id: item.jobId, created_at: item.createdAt.toISOString() })),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Something went wrong.";
    await prisma.message.create({
      data: { conversationId, role: "assistant", content: reason },
    });
    return api({ ok: false, error: reason, conversation_id: conversationId }, 409);
  }
}

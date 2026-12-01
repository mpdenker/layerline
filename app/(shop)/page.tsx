import { ChatApp } from "@/components/chat-app";
import { readSessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CATALOG, isTemplateId } from "@/lib/design/catalog";
import { asParams } from "@/lib/format";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const session = await readSessionId();
  const editId = (await searchParams).edit;
  let conversationId: string | null = null;
  let messages: Array<{ id: string; role: string; content: string; job_id: string | null }> = [];
  let editJob: { id: string; summary: string } | null = null;

  if (session && editId) {
    const job = await prisma.job.findFirst({ where: { id: editId, sessionId: session } });
    if (job) {
      const params = asParams(job.parameters);
      const meta = job.templateId && isTemplateId(job.templateId) ? CATALOG[job.templateId] : null;
      const primary = meta && job.templateId !== "scene" ? params[meta.primaryParam] : null;
      const named = typeof params.title === "string" && params.title ? params.title : null;
      editJob = {
        id: job.id,
        summary: named ?? `${meta?.title ?? "Design"}${primary ? ` · ${meta?.primaryLabel} ${primary} mm` : ""}`,
      };
      conversationId = job.conversationId;
    }
  }

  if (session) {
    const conversation = conversationId
      ? await prisma.conversation.findFirst({ where: { id: conversationId, sessionId: session } })
      : await prisma.conversation.findFirst({ where: { sessionId: session }, orderBy: { updatedAt: "desc" } });
    if (conversation) {
      conversationId = conversation.id;
      const rows = await prisma.message.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "asc" } });
      messages = rows.map((row) => ({ id: row.id, role: row.role, content: row.content, job_id: row.jobId }));
    }
  }

  return <ChatApp initialMessages={messages} conversationId={conversationId} editJob={editJob} />;
}

import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import type { Process } from "../design/catalog";
import { assistantMessage } from "../design/pipeline";
import { dispatchJobAccepted, dispatchJobCreated, dispatchJobFailed } from "../webhooks/dispatch";
import { toPublicJob } from "./dto";
import { interpretPrompt, prepareRevision } from "./interpret";

const jobInclude = { machine: true, material: true } as const;

export async function createDesignedJob(input: {
  sessionId: string;
  prompt: string;
  processOverride: Process | null;
  conversationId?: string | null;
}) {
  const job = await prisma.job.create({
    data: {
      sessionId: input.sessionId,
      conversationId: input.conversationId ?? null,
      prompt: input.prompt.trim(),
      processOverride: input.processOverride,
      status: "received",
    },
  });
  await prisma.jobEvent.create({
    data: { jobId: job.id, type: "status_change", actor: "customer", reason: "Request received.", payload: { to: "received" } },
  });
  await prisma.job.update({ where: { id: job.id }, data: { status: "designing" } });
  await prisma.jobEvent.create({
    data: { jobId: job.id, type: "status_change", actor: "system", reason: "Design started.", payload: { from: "received", to: "designing" } },
  });

  try {
    await dispatchJobCreated(job.id);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Design failed.";
    await prisma.job.update({ where: { id: job.id }, data: { status: "failed", failureReason: reason } });
    await prisma.jobEvent.create({
      data: { jobId: job.id, type: "design_error", actor: "system", reason, payload: {} },
    });
  }

  return prisma.job.findUniqueOrThrow({ where: { id: job.id }, include: jobInclude });
}

export async function reviseDesignedJob(input: {
  jobId: string;
  sessionId: string;
  message: string | null;
  processOverride: Process | null;
}) {
  const job = await prisma.job.findUnique({ where: { id: input.jobId } });
  if (!job || job.sessionId !== input.sessionId) return null;
  if (!["quoted", "failed", "designing", "cancelled"].includes(job.status)) {
    throw new Error("This job can only be edited before it is accepted.");
  }
  const next = prepareRevision(job, input.message, input.processOverride);
  await prisma.job.update({
    where: { id: job.id },
    data: {
      prompt: next.prompt,
      templateId: next.templateId,
      parameters: next.parameters === null ? Prisma.DbNull : (next.parameters as Prisma.InputJsonValue),
      processOverride: next.processOverride,
      status: "designing",
      inCart: false,
      failureReason: null,
    },
  });
  await prisma.jobEvent.create({
    data: {
      jobId: job.id,
      type: "process_override",
      actor: "customer",
      reason: input.message?.trim() || (input.processOverride ? `Switched process to ${input.processOverride}.` : "Regenerating the design."),
      payload: { process_override: input.processOverride },
    },
  });
  try {
    await dispatchJobCreated(job.id);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Design failed.";
    await prisma.job.update({ where: { id: job.id }, data: { status: "failed", failureReason: reason } });
    await prisma.jobEvent.create({ data: { jobId: job.id, type: "design_error", actor: "system", reason } });
  }
  return prisma.job.findUniqueOrThrow({ where: { id: job.id }, include: jobInclude });
}

export async function checkoutSession(sessionId: string) {
  const jobs = await prisma.job.findMany({ where: { sessionId, inCart: true, status: "quoted" } });
  if (!jobs.length) return [];
  for (const job of jobs) {
    await prisma.job.update({ where: { id: job.id }, data: { status: "accepted", inCart: false } });
    await prisma.jobEvent.create({
      data: { jobId: job.id, type: "checkout", actor: "customer", reason: "Mock checkout accepted the job. No payment was taken.", payload: { to: "accepted" } },
    });
    await dispatchJobAccepted(job.id);
  }
  return prisma.job.findMany({ where: { id: { in: jobs.map((job) => job.id) } }, include: jobInclude });
}

export async function markFailed(jobId: string, reason: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return null;
  if (job.status !== "printing" && job.status !== "queued") {
    throw new Error("Only a queued or printing job can be marked failed.");
  }
  const previousMachineId = job.machineId;
  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: "failed",
      failureReason: reason,
      machineId: null,
      scheduledStart: null,
      scheduledEnd: null,
    },
  });
  await prisma.jobEvent.create({
    data: { jobId, type: "print_failed", actor: "staff", reason, payload: { previous_machine_id: previousMachineId } },
  });
  await dispatchJobFailed(jobId, { reason, previousMachineId });
  return prisma.job.findUniqueOrThrow({ where: { id: jobId }, include: jobInclude });
}

export { assistantMessage, interpretPrompt, toPublicJob };

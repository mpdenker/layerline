import { prisma } from "../db";
import { startPrinter } from "../printer/bridge";
import { planSchedule } from "../scheduling/schedule";
import { dispatchJobAccepted } from "../webhooks/dispatch";

const include = { machine: true, material: true } as const;

export async function startJob(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, include: { machine: true } });
  if (!job) return null;
  if (job.status !== "queued" || !job.machine) throw new Error("Only a queued job with a machine can start.");
  const bridge = await startPrinter(job.machine);
  await prisma.job.update({ where: { id: jobId }, data: { status: "printing" } });
  await prisma.jobEvent.create({
    data: { jobId, type: "print_start", actor: "staff", reason: bridge.detail, payload: { mode: bridge.mode } },
  });
  return prisma.job.findUniqueOrThrow({ where: { id: jobId }, include });
}

export async function finishJob(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return null;
  if (job.status !== "printing") throw new Error("Only a printing job can be marked done.");
  const label = job.templateId?.replaceAll("_", " ") ?? "part";
  const message = `Your ${label} is ready for pickup at Layerline.`;
  await prisma.job.update({ where: { id: jobId }, data: { status: "ready_for_pickup" } });
  await prisma.notice.create({ data: { sessionId: job.sessionId, jobId, message } });
  await prisma.jobEvent.create({ data: { jobId, type: "ready", actor: "staff", reason: message } });
  return prisma.job.findUniqueOrThrow({ where: { id: jobId }, include });
}

export async function approveJob(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return null;
  const at = new Date();
  await prisma.job.update({ where: { id: jobId }, data: { designApprovedAt: at } });
  await prisma.jobEvent.create({
    data: { jobId, type: "design_approved", actor: "staff", reason: "Staff approved the design.", payload: { at: at.toISOString() } },
  });
  return prisma.job.findUniqueOrThrow({ where: { id: jobId }, include });
}

export async function reprintJob(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return null;
  if (!["failed", "printing", "queued", "ready_for_pickup"].includes(job.status)) {
    throw new Error("This job is not in a state that can be reprinted.");
  }
  await prisma.job.update({
    where: { id: jobId },
    data: { status: "accepted", machineId: null, scheduledStart: null, scheduledEnd: null, failureReason: null },
  });
  await prisma.jobEvent.create({ data: { jobId, type: "reprint", actor: "staff", reason: "Reprint requested." } });
  await dispatchJobAccepted(jobId);
  return prisma.job.findUniqueOrThrow({ where: { id: jobId }, include });
}

export async function overrideMachine(jobId: string, machineId: string, reason?: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return null;
  if (!["queued", "accepted", "failed"].includes(job.status)) {
    throw new Error("Override the machine before the job is printing.");
  }
  const plan = await planSchedule(job, { preferMachineId: machineId });
  if ("error" in plan) throw new Error("That machine is offline or cannot fit this part.");
  if (plan.machineId !== machineId) throw new Error("That machine cannot take this job.");
  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: "queued",
      machineId: plan.machineId,
      scheduledStart: new Date(plan.scheduledStart),
      scheduledEnd: new Date(plan.scheduledEnd),
      failureReason: null,
    },
  });
  await prisma.jobEvent.create({
    data: {
      jobId,
      type: "machine_override",
      actor: "staff",
      reason: reason?.trim() || plan.reason,
      payload: { machine_id: machineId },
    },
  });
  return prisma.job.findUniqueOrThrow({ where: { id: jobId }, include });
}

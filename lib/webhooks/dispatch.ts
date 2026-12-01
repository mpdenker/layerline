import { prisma } from "../db";
import { newEventId } from "../format";
import { realizeDesign } from "../design/pipeline";
import { planSchedule } from "../scheduling/schedule";
import { applyDesignCallback, applyScheduleCallback } from "./apply";
import { buildJobCreated, buildSchedulePayload } from "./payloads";
import { interpretPrompt } from "../jobs/interpret";

export async function dispatchJobCreated(jobId: string): Promise<void> {
  const eventId = newEventId();
  const payload = await buildJobCreated(jobId, eventId);
  await prisma.jobEvent.create({
    data: {
      jobId,
      type: "webhook_dispatch",
      actor: "system",
      reason: process.env.DESIGN_WEBHOOK_URL ? "Posted job.created." : "job.created handled by the local design fallback.",
      payload: payload as object,
    },
  });

  const url = process.env.DESIGN_WEBHOOK_URL?.trim();
  if (url) {
    await postWebhook(url, payload, jobId);
    return;
  }

  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const parsed = await interpretPrompt({
    prompt: job.prompt,
    processOverride: job.processOverride,
    templateId: job.templateId,
    parameters: job.parameters,
  });
  const draft = await realizeDesign(parsed);
  await applyDesignCallback(jobId, { event_id: eventId }, draft);
}

export async function dispatchJobAccepted(jobId: string): Promise<void> {
  await dispatchSchedule(jobId, "job.accepted");
}

export async function dispatchJobFailed(jobId: string, failure: { reason: string; previousMachineId: string | null }): Promise<void> {
  await dispatchSchedule(jobId, "job.failed", failure);
}

async function dispatchSchedule(
  jobId: string,
  kind: "job.accepted" | "job.failed",
  failure?: { reason: string; previousMachineId: string | null },
): Promise<void> {
  const eventId = newEventId();
  const payload = await buildSchedulePayload(jobId, eventId, kind, failure);
  await prisma.jobEvent.create({
    data: {
      jobId,
      type: "webhook_dispatch",
      actor: "system",
      reason: process.env.SCHEDULE_WEBHOOK_URL ? `Posted ${kind}.` : `${kind} handled by the local scheduler.`,
      payload: payload as object,
    },
  });

  const url = process.env.SCHEDULE_WEBHOOK_URL?.trim();
  if (url) {
    await postWebhook(url, payload, jobId);
    return;
  }

  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const plan = await planSchedule(job, { avoidMachineId: failure?.previousMachineId });
  if ("error" in plan) {
    await prisma.jobEvent.create({
      data: { jobId, type: "schedule_callback", actor: "bot", reason: "No online machine fits this part.", payload: { event_id: eventId, error: plan.error } },
    });
    return;
  }
  await applyScheduleCallback(jobId, {
    event_id: eventId,
    machine_id: plan.machineId,
    scheduled_start: plan.scheduledStart,
    scheduled_end: plan.scheduledEnd,
    reason: plan.reason,
  });
}

async function postWebhook(url: string, payload: unknown, jobId: string): Promise<void> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Layerline-Webhook-Secret": process.env.LAYERLINE_WEBHOOK_SECRET ?? "",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      await prisma.jobEvent.create({
        data: {
          jobId,
          type: "webhook_dispatch",
          actor: "system",
          reason: `Webhook POST failed with HTTP ${response.status}.`,
          payload: { url },
        },
      });
    }
  } catch (error) {
    await prisma.jobEvent.create({
      data: {
        jobId,
        type: "webhook_dispatch",
        actor: "system",
        reason: `Webhook POST failed: ${error instanceof Error ? error.message : "unknown error"}.`,
        payload: { url },
      },
    });
  }
}

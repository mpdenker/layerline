import { prisma } from "../db";
import { bedFits } from "../design/pipeline";

export type SchedulePlan = {
  machineId: string;
  scheduledStart: string;
  scheduledEnd: string;
  reason: string;
};

export async function busyUntil(machineId: string, exceptJobId?: string): Promise<Date | null> {
  const rows = await prisma.job.findMany({
    where: {
      machineId,
      status: { in: ["queued", "printing"] },
      scheduledEnd: { not: null },
      ...(exceptJobId ? { id: { not: exceptJobId } } : {}),
    },
    select: { scheduledEnd: true },
  });
  let latest: Date | null = null;
  for (const row of rows) {
    if (!row.scheduledEnd) continue;
    if (!latest || row.scheduledEnd > latest) latest = row.scheduledEnd;
  }
  return latest;
}

type SchedulableJob = {
  id: string;
  process: string | null;
  bboxXmm: number | null;
  bboxYmm: number | null;
  bboxZmm: number | null;
  estimatedMinutes: number | null;
};

export async function fittingMachines(job: {
  process: string | null;
  bboxXmm: number | null;
  bboxYmm: number | null;
  bboxZmm: number | null;
}) {
  if (!job.process || job.bboxXmm == null || job.bboxYmm == null || job.bboxZmm == null) return [];
  const bbox = { x: job.bboxXmm, y: job.bboxYmm, z: job.bboxZmm };
  const machines = await prisma.machine.findMany({
    where: { type: job.process, status: "online" },
    orderBy: { name: "asc" },
  });
  return machines.filter((machine) => bedFits(machine, bbox));
}

export function unfitReason(
  job: { process: string | null; bboxXmm: number | null; bboxYmm: number | null; bboxZmm: number | null },
  error: "no_fitting_machine" | "missing_geometry",
): string {
  if (error === "missing_geometry" || job.bboxXmm == null || job.bboxYmm == null || job.bboxZmm == null) {
    return "No bounding box is stored on this job, so it was not queued.";
  }
  const process = (job.process ?? "machine").toUpperCase();
  return `No online ${process} machine fits ${mm(job.bboxXmm)} × ${mm(job.bboxYmm)} × ${mm(job.bboxZmm)} mm, so the job was not queued.`;
}

/** Park a job in `failed` with a staff-visible reason. Does not consume a webhook event id. */
export async function leaveUnscheduled(jobId: string, reason: string, eventId?: string): Promise<void> {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return;
  const prior = job.failureReason?.trim();
  const combined = prior && !prior.includes(reason) ? `${prior} ${reason}` : reason;
  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: "failed",
      failureReason: combined,
      machineId: null,
      scheduledStart: null,
      scheduledEnd: null,
    },
  });
  await prisma.jobEvent.create({
    data: {
      jobId,
      type: "schedule_callback",
      actor: "system",
      reason: combined,
      payload: { event_id: eventId ?? null, error: "no_fitting_machine" },
    },
  });
  await prisma.jobEvent.create({
    data: {
      jobId,
      type: "status_change",
      actor: "system",
      reason: combined,
      payload: { from: job.status, to: "failed", error: "no_fitting_machine" },
    },
  });
}

export async function planSchedule(
  job: SchedulableJob,
  options?: { preferMachineId?: string | null; avoidMachineId?: string | null },
): Promise<SchedulePlan | { error: "no_fitting_machine" | "missing_geometry" }> {
  if (!job.process || job.bboxXmm == null || job.bboxYmm == null || job.bboxZmm == null) {
    return { error: "missing_geometry" };
  }
  const bbox = { x: job.bboxXmm, y: job.bboxYmm, z: job.bboxZmm };
  const machines = await prisma.machine.findMany({
    where: { type: job.process, status: "online" },
    orderBy: { name: "asc" },
  });
  const fitting = machines.filter((machine) => bedFits(machine, bbox));
  if (!fitting.length) return { error: "no_fitting_machine" };

  let pool = fitting;
  if (options?.preferMachineId && fitting.some((machine) => machine.id === options.preferMachineId)) {
    pool = fitting.filter((machine) => machine.id === options.preferMachineId);
  } else if (options?.avoidMachineId && fitting.some((machine) => machine.id !== options.avoidMachineId)) {
    pool = fitting.filter((machine) => machine.id !== options.avoidMachineId);
  }
  pool = [...pool].sort((a, b) => a.name.localeCompare(b.name));

  const now = new Date();
  let best: { machine: (typeof pool)[number]; start: Date } | null = null;
  for (const machine of pool) {
    const busy = await busyUntil(machine.id, job.id);
    const start = busy && busy > now ? busy : now;
    if (!best || start < best.start) best = { machine, start };
  }
  if (!best) return { error: "no_fitting_machine" };

  const minutes = Math.max(1, job.estimatedMinutes ?? 30);
  const end = new Date(best.start.getTime() + minutes * 60_000);
  const reason = options?.avoidMachineId
    ? `Requeued after a failure. Next free ${best.machine.type.toUpperCase()} machine that fits is ${best.machine.name}.`
    : `Earliest online ${best.machine.type.toUpperCase()} machine that fits: ${best.machine.name}.`;
  return {
    machineId: best.machine.id,
    scheduledStart: best.start.toISOString(),
    scheduledEnd: end.toISOString(),
    reason,
  };
}

function mm(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

export async function machineSnapshot() {
  const machines = await prisma.machine.findMany({ orderBy: { name: "asc" } });
  return Promise.all(
    machines.map(async (machine) => ({
      id: machine.id,
      name: machine.name,
      type: machine.type,
      status: machine.status,
      bed_mm: { x: machine.bedXmm, y: machine.bedYmm, z: machine.bedZmm },
      busy_until: (await busyUntil(machine.id))?.toISOString() ?? null,
    })),
  );
}

export type MachineCatalogRow = {
  id: string;
  name: string;
  type: string;
  status: string;
  bed_mm: { x: number; y: number; z: number };
  /** Latest scheduled end among queued and printing jobs. Null when the queue is empty. */
  busy_until: string | null;
  queue_end: string | null;
  queue: Array<{ job_id: string; status: string; scheduled_end: string }>;
};

/** Read model for the schedule routine: sizes plus each machine's queue end. */
export async function machineCatalog(options?: { onlineOnly?: boolean }): Promise<MachineCatalogRow[]> {
  const machines = await prisma.machine.findMany({
    where: options?.onlineOnly ? { status: "online" } : {},
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
  return Promise.all(
    machines.map(async (machine) => {
      const queued = await prisma.job.findMany({
        where: {
          machineId: machine.id,
          status: { in: ["queued", "printing"] },
          scheduledEnd: { not: null },
        },
        orderBy: { scheduledEnd: "asc" },
        select: { id: true, status: true, scheduledEnd: true },
      });
      const queue = queued
        .filter((job) => job.scheduledEnd)
        .map((job) => ({
          job_id: job.id,
          status: job.status,
          scheduled_end: job.scheduledEnd!.toISOString(),
        }));
      const queueEnd = queue.length ? queue[queue.length - 1].scheduled_end : null;
      return {
        id: machine.id,
        name: machine.name,
        type: machine.type,
        status: machine.status,
        bed_mm: { x: machine.bedXmm, y: machine.bedYmm, z: machine.bedZmm },
        busy_until: queueEnd,
        queue_end: queueEnd,
        queue,
      };
    }),
  );
}

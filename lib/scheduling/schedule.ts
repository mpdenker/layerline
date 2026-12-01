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

export async function planSchedule(
  job: {
    id: string;
    process: string | null;
    bboxXmm: number | null;
    bboxYmm: number | null;
    bboxZmm: number | null;
    estimatedMinutes: number | null;
  },
  options?: { preferMachineId?: string | null; avoidMachineId?: string | null },
): Promise<SchedulePlan | { error: "no_fitting_machine" | "missing_geometry" }> {
  if (!job.process || job.bboxXmm == null || job.bboxYmm == null || job.bboxZmm == null) {
    return { error: "missing_geometry" };
  }
  const bbox = { x: job.bboxXmm, y: job.bboxYmm, z: job.bboxZmm };
  const machines = await prisma.machine.findMany({ where: { type: job.process, status: "online" } });
  const fitting = machines.filter((machine) => bedFits(machine, bbox));
  if (!fitting.length) return { error: "no_fitting_machine" };

  let pool = fitting;
  if (options?.preferMachineId && fitting.some((machine) => machine.id === options.preferMachineId)) {
    pool = fitting.filter((machine) => machine.id === options.preferMachineId);
  } else if (options?.avoidMachineId && fitting.some((machine) => machine.id !== options.avoidMachineId)) {
    pool = fitting.filter((machine) => machine.id !== options.avoidMachineId);
  }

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
  const avoided = options?.avoidMachineId && best.machine.id !== options.avoidMachineId;
  const reason = avoided
    ? `Requeued after failure on the previous machine. Next free fit is ${best.machine.name}.`
    : `Earliest online ${best.machine.type.toUpperCase()} machine that fits: ${best.machine.name}.`;
  return {
    machineId: best.machine.id,
    scheduledStart: best.start.toISOString(),
    scheduledEnd: end.toISOString(),
    reason,
  };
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

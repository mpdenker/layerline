import { machineSnapshot } from "../scheduling/schedule";
import { prisma } from "../db";

export type MaterialPayload = {
  id: string;
  process: string;
  name: string;
  unit: string;
  rate_per_unit: number;
  machine_rate_per_hour: number;
  handling_fee: number;
  markup: number;
  minimum_order: number;
  density: number | null;
  assumption: string | null;
  is_default: boolean;
};

export type JobCreatedPayload = {
  event: "job.created";
  event_id: string;
  sent_at: string;
  job: {
    id: string;
    prompt: string;
    process_override: string | null;
    status: "designing";
    created_at: string;
  };
  materials: MaterialPayload[];
  callback: { method: "PATCH"; path: string; url: string };
};

export type ScheduleJobPayload = {
  id: string;
  prompt: string;
  process: string;
  status: "accepted" | "failed";
  template_id: string | null;
  material_id: string | null;
  bbox_mm: { x: number; y: number; z: number };
  estimated_minutes: number;
  mass_g: number | null;
  volume_ml: number | null;
  cut_area_cm2: number | null;
};

export type JobAcceptedPayload = {
  event: "job.accepted";
  event_id: string;
  sent_at: string;
  job: ScheduleJobPayload;
  failure: null;
  machines: Awaited<ReturnType<typeof machineSnapshot>>;
  callback: { method: "PATCH"; path: string; url: string };
};

export type JobFailedPayload = {
  event: "job.failed";
  event_id: string;
  sent_at: string;
  job: ScheduleJobPayload;
  failure: { reason: string; previous_machine_id: string | null; actor: "staff" };
  machines: Awaited<ReturnType<typeof machineSnapshot>>;
  callback: { method: "PATCH"; path: string; url: string };
};

function origin(): string {
  const explicit = process.env.APP_BASE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (production) return `https://${production.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  const preview = process.env.VERCEL_URL?.trim();
  if (preview) return `https://${preview.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  return "http://localhost:3000";
}

function callback(jobId: string, leaf: "design" | "schedule") {
  const path = `/api/jobs/${jobId}/${leaf}`;
  return { method: "PATCH" as const, path, url: `${origin()}${path}` };
}

export async function buildJobCreated(jobId: string, eventId: string): Promise<JobCreatedPayload> {
  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const materials = await prisma.material.findMany({ orderBy: { id: "asc" } });
  return {
    event: "job.created",
    event_id: eventId,
    sent_at: new Date().toISOString(),
    job: {
      id: job.id,
      prompt: job.prompt,
      process_override: job.processOverride,
      status: "designing",
      created_at: job.createdAt.toISOString(),
    },
    materials: materials.map((material) => ({
      id: material.id,
      process: material.process,
      name: material.name,
      unit: material.unit,
      rate_per_unit: material.ratePerUnit,
      machine_rate_per_hour: material.machineRatePerHour,
      handling_fee: material.handlingFee,
      markup: material.markup,
      minimum_order: material.minimumOrder,
      density: material.density,
      assumption: material.assumption,
      is_default: material.isDefault,
    })),
    callback: callback(job.id, "design"),
  };
}

export async function buildSchedulePayload(
  jobId: string,
  eventId: string,
  kind: "job.accepted" | "job.failed",
  failure?: { reason: string; previousMachineId: string | null },
): Promise<JobAcceptedPayload | JobFailedPayload> {
  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const machines = await machineSnapshot();
  const body: ScheduleJobPayload = {
    id: job.id,
    prompt: job.prompt,
    process: job.process ?? "fdm",
    status: kind === "job.failed" ? "failed" : "accepted",
    template_id: job.templateId,
    material_id: job.materialId,
    bbox_mm: { x: job.bboxXmm ?? 0, y: job.bboxYmm ?? 0, z: job.bboxZmm ?? 0 },
    estimated_minutes: job.estimatedMinutes ?? 0,
    mass_g: job.massG,
    volume_ml: job.volumeMl,
    cut_area_cm2: job.cutAreaCm2,
  };
  if (kind === "job.failed") {
    return {
      event: "job.failed",
      event_id: eventId,
      sent_at: new Date().toISOString(),
      job: body,
      failure: {
        reason: failure?.reason ?? job.failureReason ?? "Print failed",
        previous_machine_id: failure?.previousMachineId ?? null,
        actor: "staff",
      },
      machines,
      callback: callback(job.id, "schedule"),
    };
  }
  return {
    event: "job.accepted",
    event_id: eventId,
    sent_at: new Date().toISOString(),
    job: body,
    failure: null,
    machines,
    callback: callback(job.id, "schedule"),
  };
}

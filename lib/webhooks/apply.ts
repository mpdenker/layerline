import { z } from "zod";
import { prisma } from "../db";
import { cents } from "../format";
import { CATALOG, isTemplateId, type Process, type TemplateId } from "../design/catalog";
import { realizeDesign, type DesignDraft } from "../design/pipeline";
import { parsePrompt, reasonFor, type ParseResult } from "../design/parse";
import { bedFits } from "../design/pipeline";
import { planSchedule } from "../scheduling/schedule";

export type CallbackResult = {
  ok: boolean;
  idempotent?: boolean;
  error?: string;
  event_id?: string;
  job_id: string;
  status?: string;
  statusCode: number;
};

const designSchema = z.object({
  event_id: z.string().min(1),
  process: z.enum(["fdm", "resin", "laser"]).optional(),
  process_reason: z.string().optional(),
  template_id: z.string().optional(),
  parameters: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  svg_source: z.string().nullable().optional(),
  bbox_mm: z.object({ x: z.number(), y: z.number(), z: z.number() }).optional(),
  mass_g: z.number().nullable().optional(),
  volume_ml: z.number().nullable().optional(),
  cut_area_cm2: z.number().nullable().optional(),
  estimated_minutes: z.number().optional(),
  material_id: z.string().optional(),
  material_cost: z.number().optional(),
  machine_cost: z.number().optional(),
  handling_cost: z.number().optional(),
  markup: z.number().optional(),
  minimum_order: z.number().optional(),
  quote_amount: z.number().optional(),
  assumptions: z.array(z.string()).optional(),
  printability_notes: z.string().optional(),
  stl_base64: z.string().nullable().optional(),
  svg_text: z.string().nullable().optional(),
});

const scheduleSchema = z.object({
  event_id: z.string().min(1),
  machine_id: z.string().min(1).optional(),
  scheduled_start: z.string().datetime().optional(),
  scheduled_end: z.string().datetime().optional(),
  reason: z.string().optional(),
});

export type DesignBody = z.infer<typeof designSchema>;
export type ScheduleBody = z.infer<typeof scheduleSchema>;

export function parseDesignBody(input: unknown) {
  return designSchema.safeParse(input);
}

export function parseScheduleBody(input: unknown) {
  return scheduleSchema.safeParse(input);
}

export async function applyDesignCallback(jobId: string, body: DesignBody, internalDraft?: DesignDraft): Promise<CallbackResult> {
  const seen = await prisma.webhookEvent.findUnique({ where: { eventId: body.event_id } });
  if (seen) {
    const job = await prisma.job.findUnique({ where: { id: jobId } });
    return { ok: true, idempotent: true, event_id: body.event_id, job_id: jobId, status: job?.status, statusCode: 200 };
  }

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return { ok: false, error: "not_found", event_id: body.event_id, job_id: jobId, statusCode: 404 };
  if (job.status !== "designing") {
    return { ok: false, error: "job_not_designing", event_id: body.event_id, job_id: jobId, status: job.status, statusCode: 409 };
  }

  const authoritative = body.process != null && body.quote_amount != null;
  const draft = internalDraft ?? (await realizeDesign(await parsedFrom(job.prompt, job.processOverride, body)));
  const process = (body.process ?? draft.process) as Process;
  const stl = body.stl_base64 ? Buffer.from(body.stl_base64, "base64") : draft.stl;
  const svg = body.svg_text ?? body.svg_source ?? draft.svgSource;
  const bbox = body.bbox_mm ?? draft.bbox;
  const quoteAmount = body.quote_amount ?? draft.price.quoteAmount;
  const assumptions = body.assumptions ?? draft.price.assumptions;
  const lines = authoritative ? linesFromBody(body, draft) : draft.price.lines;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.webhookEvent.create({ data: { eventId: body.event_id, jobId, kind: "design" } });
      await tx.job.update({
        where: { id: jobId },
        data: {
          status: "quoted",
          process,
          processReason: body.process_reason ?? draft.processReason,
          templateId: body.template_id && isTemplateId(body.template_id) ? body.template_id : draft.templateId,
          parameters: (body.parameters as object) ?? draft.params,
          svgSource: svg,
          stlData: stl ? new Uint8Array(stl) : null,
          bboxXmm: bbox.x,
          bboxYmm: bbox.y,
          bboxZmm: bbox.z,
          massG: body.mass_g === undefined ? draft.massG : body.mass_g,
          volumeMl: body.volume_ml === undefined ? draft.volumeMl : body.volume_ml,
          cutAreaCm2: body.cut_area_cm2 === undefined ? draft.cutAreaCm2 : body.cut_area_cm2,
          estimatedMinutes: body.estimated_minutes ?? draft.estimatedMinutes,
          materialId: body.material_id ?? draft.materialId,
          materialCost: body.material_cost ?? draft.price.materialCost,
          machineCost: body.machine_cost ?? draft.price.machineCost,
          handlingCost: body.handling_cost ?? draft.price.handlingCost,
          markup: body.markup ?? draft.price.markup,
          minimumOrder: body.minimum_order ?? draft.price.minimumOrder,
          quoteAmount,
          assumptions,
          quoteLines: lines,
          printabilityNotes: body.printability_notes ?? draft.printabilityNotes,
          designEventId: body.event_id,
          failureReason: null,
        },
      });
      await tx.jobEvent.create({
        data: {
          jobId,
          type: "design_callback",
          actor: "bot",
          reason: body.process_reason ?? draft.processReason,
          payload: { event_id: body.event_id, process, quote_amount: quoteAmount, template_id: draft.templateId },
        },
      });
      await tx.jobEvent.create({
        data: { jobId, type: "status_change", actor: "bot", reason: "Design quoted the part.", payload: { from: "designing", to: "quoted" } },
      });
    });
  } catch (error) {
    if (isUnique(error)) {
      return { ok: true, idempotent: true, event_id: body.event_id, job_id: jobId, status: "quoted", statusCode: 200 };
    }
    throw error;
  }

  return { ok: true, idempotent: false, event_id: body.event_id, job_id: jobId, status: "quoted", statusCode: 200 };
}

export async function applyScheduleCallback(jobId: string, body: ScheduleBody): Promise<CallbackResult> {
  const seen = await prisma.webhookEvent.findUnique({ where: { eventId: body.event_id } });
  if (seen) {
    const job = await prisma.job.findUnique({ where: { id: jobId } });
    return { ok: true, idempotent: true, event_id: body.event_id, job_id: jobId, status: job?.status, statusCode: 200 };
  }
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return { ok: false, error: "not_found", event_id: body.event_id, job_id: jobId, statusCode: 404 };
  if (job.status !== "accepted" && job.status !== "failed") {
    return { ok: false, error: "job_not_schedulable", event_id: body.event_id, job_id: jobId, status: job.status, statusCode: 409 };
  }

  let machineId = body.machine_id;
  let start = body.scheduled_start;
  let end = body.scheduled_end;
  let reason = body.reason;

  if (!machineId || !start || !end) {
    const plan = await planSchedule(job, { preferMachineId: machineId });
    if ("error" in plan) {
      await prisma.jobEvent.create({
        data: { jobId, type: "schedule_callback", actor: "bot", reason: "No online machine fits this part.", payload: { event_id: body.event_id, error: plan.error } },
      });
      return { ok: false, error: plan.error, event_id: body.event_id, job_id: jobId, status: job.status, statusCode: 422 };
    }
    machineId = plan.machineId;
    start = plan.scheduledStart;
    end = plan.scheduledEnd;
    reason = reason || plan.reason;
  }

  const machine = await prisma.machine.findUnique({ where: { id: machineId } });
  if (!machine) return { ok: false, error: "not_found", event_id: body.event_id, job_id: jobId, statusCode: 404 };
  if (machine.status !== "online") {
    return { ok: false, error: "machine_offline", event_id: body.event_id, job_id: jobId, statusCode: 422 };
  }
  if (machine.type !== job.process) {
    return { ok: false, error: "machine_type_mismatch", event_id: body.event_id, job_id: jobId, statusCode: 422 };
  }
  if (job.bboxXmm == null || job.bboxYmm == null || job.bboxZmm == null || !bedFits(machine, { x: job.bboxXmm, y: job.bboxYmm, z: job.bboxZmm })) {
    return { ok: false, error: "machine_cannot_fit", event_id: body.event_id, job_id: jobId, statusCode: 422 };
  }

  const startDate = new Date(start);
  const endDate = new Date(end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    return { ok: false, error: "invalid_body", event_id: body.event_id, job_id: jobId, statusCode: 400 };
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.webhookEvent.create({ data: { eventId: body.event_id, jobId, kind: "schedule" } });
      await tx.job.update({
        where: { id: jobId },
        data: {
          status: "queued",
          machineId,
          scheduledStart: startDate,
          scheduledEnd: endDate,
          scheduleEventId: body.event_id,
          failureReason: job.status === "failed" ? job.failureReason : null,
        },
      });
      await tx.jobEvent.create({
        data: {
          jobId,
          type: "schedule_callback",
          actor: "bot",
          reason: reason ?? `Queued on ${machine.name}.`,
          payload: { event_id: body.event_id, machine_id: machineId, scheduled_start: start, scheduled_end: end },
        },
      });
      await tx.jobEvent.create({
        data: {
          jobId,
          type: "status_change",
          actor: "bot",
          reason: `Queued on ${machine.name}.`,
          payload: { to: "queued", machine_id: machineId },
        },
      });
    });
  } catch (error) {
    if (isUnique(error)) {
      const current = await prisma.job.findUnique({ where: { id: jobId } });
      return { ok: true, idempotent: true, event_id: body.event_id, job_id: jobId, status: current?.status, statusCode: 200 };
    }
    throw error;
  }

  return { ok: true, idempotent: false, event_id: body.event_id, job_id: jobId, status: "queued", statusCode: 200 };
}

async function parsedFrom(prompt: string, processOverride: string | null, body: DesignBody): Promise<ParseResult> {
  const override = (body.process ?? (processOverride as Process | null)) || null;
  const base = parsePrompt(prompt, override === "fdm" || override === "resin" || override === "laser" ? override : null);
  if (body.template_id && isTemplateId(body.template_id)) {
    const templateId = body.template_id as TemplateId;
    const meta = CATALOG[templateId];
    const process = (body.process ?? base.process) as Process;
    return {
      ...base,
      templateId,
      process,
      title: meta.title,
      processReason: body.process_reason ?? reasonFor(process, meta.title, meta.naturalProcess, processOverride as Process | null),
      params: { ...meta.defaults, ...base.params, ...(body.parameters ?? {}) } as Record<string, string | number>,
    };
  }
  if (body.process_reason) base.processReason = body.process_reason;
  if (body.parameters) base.params = { ...base.params, ...(body.parameters as Record<string, string | number>) };
  return base;
}

function linesFromBody(body: DesignBody, draft: DesignDraft) {
  if (body.material_cost == null || body.machine_cost == null || body.handling_cost == null || body.quote_amount == null) {
    return draft.price.lines;
  }
  const cost = cents(body.material_cost + body.machine_cost + body.handling_cost);
  const marked = cents(cost * (body.markup ?? draft.price.markup));
  return [
    { label: "Material", detail: "Provided by the design callback", amount: body.material_cost },
    { label: "Machine time", detail: "Provided by the design callback", amount: body.machine_cost },
    { label: "Handling", detail: "Provided by the design callback", amount: body.handling_cost },
    { label: "Cost", detail: "Material + machine + handling", amount: cost },
    { label: "Markup", detail: `${(body.markup ?? draft.price.markup).toFixed(1)}× cost`, amount: marked },
    { label: "Quote", detail: "Callback quote", amount: body.quote_amount },
  ];
}

function isUnique(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002";
}

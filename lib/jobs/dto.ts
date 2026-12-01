import { asLines, asParams, asStrings } from "../format";

type JobRow = {
  id: string;
  prompt: string;
  status: string;
  process: string | null;
  processReason: string | null;
  processOverride: string | null;
  templateId: string | null;
  parameters: unknown;
  svgSource: string | null;
  bboxXmm: number | null;
  bboxYmm: number | null;
  bboxZmm: number | null;
  massG: number | null;
  volumeMl: number | null;
  cutAreaCm2: number | null;
  estimatedMinutes: number | null;
  materialId: string | null;
  materialCost: number | null;
  machineCost: number | null;
  handlingCost: number | null;
  markup: number | null;
  minimumOrder: number | null;
  quoteAmount: number | null;
  assumptions: unknown;
  quoteLines: unknown;
  printabilityNotes: string | null;
  machineId: string | null;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  inCart: boolean;
  designApprovedAt: Date | null;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  stlData?: Buffer | Uint8Array | null;
  machine?: { id: string; name: string; type: string } | null;
  material?: { id: string; name: string; assumption: string | null } | null;
};

export type PublicJob = ReturnType<typeof toPublicJob>;

export function toPublicJob(job: JobRow) {
  const params = asParams(job.parameters);
  const context = typeof params.context === "string" && params.context ? params.context : null;
  return {
    id: job.id,
    prompt: job.prompt,
    status: job.status,
    process: job.process,
    process_reason: job.processReason,
    process_override: job.processOverride,
    template_id: job.templateId,
    parameters: params,
    context,
    has_stl: Boolean(job.stlData && (job.stlData as Uint8Array).byteLength > 0),
    has_svg: Boolean(job.svgSource),
    bbox_mm:
      job.bboxXmm == null
        ? null
        : { x: job.bboxXmm, y: job.bboxYmm ?? 0, z: job.bboxZmm ?? 0 },
    mass_g: job.massG,
    volume_ml: job.volumeMl,
    cut_area_cm2: job.cutAreaCm2,
    estimated_minutes: job.estimatedMinutes,
    material_id: job.materialId,
    material_name: job.material?.name ?? null,
    material_cost: job.materialCost,
    machine_cost: job.machineCost,
    handling_cost: job.handlingCost,
    markup: job.markup,
    minimum_order: job.minimumOrder,
    quote_amount: job.quoteAmount,
    assumptions: asStrings(job.assumptions),
    quote_lines: asLines(job.quoteLines),
    printability_notes: job.printabilityNotes,
    machine_id: job.machineId,
    machine_name: job.machine?.name ?? null,
    scheduled_start: job.scheduledStart?.toISOString() ?? null,
    scheduled_end: job.scheduledEnd?.toISOString() ?? null,
    in_cart: job.inCart,
    design_approved_at: job.designApprovedAt?.toISOString() ?? null,
    failure_reason: job.failureReason,
    created_at: job.createdAt.toISOString(),
    updated_at: job.updatedAt.toISOString(),
  };
}

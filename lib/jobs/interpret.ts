import { CATALOG, isTemplateId, type Process, type TemplateId } from "../design/catalog";
import { buildSolid } from "../design/build";
import { maybeDesign } from "../design/llm";
import { meshVolumeMm3 } from "../design/mesh";
import { applyTweak, isTweak, parsePrompt, reasonFor, type ParseResult } from "../design/parse";
import { asParams } from "../format";

export async function interpretPrompt(input: {
  prompt: string;
  processOverride: string | null;
  templateId?: string | null;
  parameters?: unknown;
}): Promise<ParseResult> {
  const override = input.processOverride === "fdm" || input.processOverride === "resin" || input.processOverride === "laser" ? input.processOverride : null;
  if (input.templateId && isTemplateId(input.templateId) && input.parameters) {
    const templateId = input.templateId as TemplateId;
    const meta = CATALOG[templateId];
    const process: Process = override ?? meta.naturalProcess;
    const params = cleanParams(asParams(input.parameters));
    return {
      templateId,
      process,
      processReason: reasonFor(process, meta.title, meta.naturalProcess, override),
      params,
      materialHint: hint(process, params),
      generic: false,
      title: meta.title,
    };
  }

  const rules = parsePrompt(input.prompt, override);
  if (rules.templateId === "scene" || rules.generic) {
    const designed = await maybeDesign(input.prompt, override);
    if (designed && designed.templateId !== "scene") return designed;
    if (designed?.templateId === "scene" && solidEnough(designed.params)) return designed;
  }
  return rules;
}

function solidEnough(params: Record<string, string | number>): boolean {
  try {
    const mesh = buildSolid("scene", params);
    return mesh.positions.length > 90 && meshVolumeMm3(mesh) > 40;
  } catch {
    return false;
  }
}

export function prepareRevision(
  job: { prompt: string; templateId: string | null; parameters: unknown; processOverride: string | null },
  message: string | null,
  override: Process | null,
): { prompt: string; templateId: string | null; parameters: Record<string, string | number> | null; processOverride: Process | null } {
  const keep = job.templateId && isTemplateId(job.templateId) && (!message || isTweak(message));
  if (keep && job.templateId && isTemplateId(job.templateId)) {
    const current = cleanParams(asParams(job.parameters));
    const params = message ? applyTweak(job.templateId, current, message) : current;
    return {
      prompt: message ? `${job.prompt}\n\nRevision: ${message}` : job.prompt,
      templateId: job.templateId,
      parameters: params,
      processOverride: override,
    };
  }
  return {
    prompt: message?.trim() || job.prompt,
    templateId: null,
    parameters: null,
    processOverride: override,
  };
}

function cleanParams(raw: Record<string, string | number | boolean | null>): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string" || typeof value === "number") params[key] = value;
  }
  return params;
}

function hint(process: Process, params: Record<string, string | number>): ParseResult["materialHint"] {
  if (process === "fdm") return "pla";
  if (process === "resin") return "resin-basic";
  if (params.finish === "acrylic") return "acrylic";
  return "birch";
}

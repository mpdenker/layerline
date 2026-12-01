import type { Process } from "./catalog";
import { isTemplateId, type TemplateId } from "./catalog";
import { trademarkDisclaimer } from "./compose";
import type { ParseResult } from "./parse";
import { sanitizeProgram, type Program } from "./program";

const CONTEXTS = new Set(["desk", "shelf", "wall", "tabletop", "door", "handlebar"]);

export function resultFromModel(raw: unknown, prompt: string, override: Process | null): ParseResult | null {
  const data = unwrap(raw);
  if (!data) return null;
  const program = sanitizeProgram({ parts: data.parts, stand: data.stand });
  if (!program) return null;
  const natural = data.process === "resin" || data.process === "laser" || data.process === "fdm" ? data.process : "fdm";
  const process = override ?? natural;
  const text = clip(data.text, 40) || firstText(program) || "Design";
  const title = clip(data.title, 72) || "Custom design";
  const lead = clip(data.lead, 360) || `I'll make ${title.charAt(0).toLowerCase()}${title.slice(1)}.`;
  const disclaimer = trademarkDisclaimer(prompt, text) || clip(data.disclaimer, 280);
  const context = typeof data.context === "string" && CONTEXTS.has(data.context) ? data.context : "desk";
  const kind = clip(data.kind, 24) || "scene";
  return {
    templateId: "scene",
    process,
    processReason: clip(data.process_reason, 280) || reason(process, title),
    params: {
      program: JSON.stringify(program),
      title,
      lead,
      disclaimer,
      text,
      kind,
      context,
      scale: 1,
      width_mm: 80,
      note: "Built from a generated part list. Raised type uses the bundled font.",
    },
    materialHint: process === "fdm" ? "pla" : process === "resin" ? "resin-basic" : "birch",
    generic: false,
    title,
  };
}

export function templateAgrees(prompt: string, templateId: TemplateId): boolean {
  const lower = prompt.toLowerCase();
  if (/logo|emblem|crest|badge|keychain|figurine|dragon|phone stand/.test(lower)) return false;
  if (templateId === "gopro_mount") return /gopro|handlebar|action cam/.test(lower);
  if (templateId === "nameplate") return /nameplate|plaque/.test(lower);
  if (templateId === "sign") return /\bsign\b/.test(lower);
  if (templateId === "coaster") return /coaster/.test(lower);
  if (templateId === "mini_figure") return /mini|miniature|wizard|bust/.test(lower);
  if (templateId === "bracket") return /\bbracket\b/.test(lower);
  if (templateId === "hook") return /hook|hanger/.test(lower);
  if (templateId === "knob") return /knob|dial/.test(lower);
  if (templateId === "clip") return /\bclip\b/.test(lower);
  if (templateId === "enclosure") return /enclosure|project box|housing/.test(lower);
  if (templateId === "adapter") return /adapter|spacer|bushing/.test(lower);
  return false;
}

export function knownTemplate(value: unknown): TemplateId | null {
  return typeof value === "string" && isTemplateId(value) && value !== "scene" ? value : null;
}

function unwrap(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (Array.isArray(data.parts)) return data;
  return null;
}

function firstText(program: Program): string {
  const text = program.parts.find((part) => part.op === "text");
  return text && text.op === "text" ? text.text : "";
}

function reason(process: Process, title: string): string {
  if (process === "resin") return `${title} wants fine detail, so resin is the right process.`;
  if (process === "laser") return `${title} is flat, so it goes to the laser.`;
  return `${title} is a solid printable shape, so FDM in PLA is the right process.`;
}

function clip(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

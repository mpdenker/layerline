import { CATALOG, isTemplateId, type Process, type TemplateId } from "./catalog";
import { composePrompt, tweakScene } from "./compose";

export type ParseResult = {
  templateId: TemplateId;
  process: Process;
  processReason: string;
  params: Record<string, string | number>;
  materialHint: "pla" | "resin-basic" | "birch" | "acrylic";
  generic: boolean;
  title: string;
};

const TWEAK =
  /\b(make it|make the|make this|set the|set it|change|wider|taller|thicker|shorter|bigger|smaller|narrower|thinner)\b|\d+(?:\.\d+)?\s*mm/i;

export function isTweak(message: string): boolean {
  return TWEAK.test(message);
}

export function parsePrompt(prompt: string, override: Process | null): ParseResult {
  const text = prompt.trim();
  const lower = text.toLowerCase();
  const templateId = detectTemplate(lower);
  if (templateId === "scene") return composePrompt(text, override);
  const generic = false;
  const meta = CATALOG[templateId];
  const params: Record<string, string | number> = { ...meta.defaults };
  applyDimensions(templateId, text, params);
  applyFinish(lower, params);
  const process = override ?? meta.naturalProcess;
  return {
    templateId,
    process,
    processReason: reasonFor(process, meta.title, meta.naturalProcess, override),
    params,
    materialHint: materialFor(process, lower),
    generic,
    title: meta.title,
  };
}

export function applyTweak(
  templateId: TemplateId,
  params: Record<string, string | number>,
  message: string,
): Record<string, string | number> {
  if (templateId === "scene") return tweakScene(params, message);
  const next = { ...params };
  const meta = CATALOG[templateId];
  const mm = message.match(/(\d+(?:\.\d+)?)\s*mm/i);
  if (mm) {
    const target = specificParam(templateId, message) ?? meta.primaryParam;
    next[target] = Number(mm[1]);
  } else if (/\bbigger|larger|wider\b/i.test(message) && typeof next[meta.primaryParam] === "number") {
    next[meta.primaryParam] = round1(Number(next[meta.primaryParam]) * 1.15);
  } else if (/\bsmaller|shorter|narrower|thinner\b/i.test(message) && typeof next[meta.primaryParam] === "number") {
    next[meta.primaryParam] = round1(Number(next[meta.primaryParam]) * 0.85);
  }
  const say = message.match(/\b(?:say|says|reading|text)\s+["“]?(.+?)["”]?\s*$/i);
  if (say) next.text = cleanText(say[1]);
  applyFinish(message.toLowerCase(), next);
  return next;
}

function specificParam(templateId: TemplateId, message: string): string | null {
  const lower = message.toLowerCase();
  if (/bar|handlebar|diameter/.test(lower) && templateId === "gopro_mount") return "bar_diameter_mm";
  if (/plate/.test(lower) && templateId === "gopro_mount") return "plate_width_mm";
  if (/arm|taller|height/.test(lower) && templateId === "gopro_mount") return "arm_height_mm";
  if (/height|taller/.test(lower) && (templateId === "nameplate" || templateId === "sign")) return "height_mm";
  if (/width|wider/.test(lower)) return templateId === "coaster" ? "diameter_mm" : "width_mm";
  if (/shaft/.test(lower)) return "shaft_mm";
  return null;
}

function detectTemplate(lower: string): TemplateId {
  if (/gopro|action cam|handlebar/.test(lower)) return "gopro_mount";
  if (/coaster/.test(lower)) return "coaster";
  if (/\b(knob|dial)\b/.test(lower)) return "knob";
  if (/\b(hook|hanger)\b/.test(lower)) return "hook";
  if (/\b(enclosure|project box|housing)\b/.test(lower)) return "enclosure";
  if (/\bclip\b/.test(lower)) return "clip";
  if (/\b(adapter|spacer|bushing)\b/.test(lower)) return "adapter";
  if (/\bbracket\b/.test(lower)) return "bracket";
  if (/\b(miniature|\bmini\b|bust|dice tower)\b/.test(lower)) return "mini_figure";
  if (/\bwizard\b/.test(lower) && /\b(mini|miniature|tabletop|\d+\s*mm)\b/.test(lower)) return "mini_figure";
  if (/(nameplate|name plate)/.test(lower) && !/(logo|emblem|crest|shelf stand)/.test(lower)) return "nameplate";
  if (/\bplaque\b/.test(lower) && !/(logo|emblem|crest|shelf|stand|raised)/.test(lower)) return "nameplate";
  if (/\b(sign|paddle)\b/.test(lower) && !/(logo|emblem|crest)/.test(lower)) return "sign";
  if (/engrave/.test(lower) && /(acrylic|plywood|walnut|birch|wood)/.test(lower)) return "nameplate";
  if (/\bmount\b/.test(lower) && !/logo|emblem|crest|sign|plaque|phone|figurine/.test(lower)) return "bracket";
  return "scene";
}

function applyDimensions(templateId: TemplateId, text: string, params: Record<string, string | number>) {
  const pair = text.match(/(\d+(?:\.\d+)?)\s*(?:x|×)\s*(\d+(?:\.\d+)?)\s*mm/i);
  if (pair && (templateId === "nameplate" || templateId === "sign" || templateId === "enclosure" || templateId === "bracket")) {
    params.width_mm = Number(pair[1]);
    if (templateId === "enclosure" || templateId === "bracket") params.depth_mm = Number(pair[2]);
    else params.height_mm = Number(pair[2]);
  }

  const mm = [...text.matchAll(/(\d+(?:\.\d+)?)\s*mm/gi)].map((match) => Number(match[1]));
  if (templateId === "gopro_mount") {
    const bar = text.match(/(\d+(?:\.\d+)?)\s*mm[^\n]{0,24}(?:bar|handlebar)|(?:bar|handlebar)[^\n]{0,24}(\d+(?:\.\d+)?)\s*mm/i);
    if (bar) params.bar_diameter_mm = Number(bar[1] || bar[2]);
    else if (mm[0]) params.bar_diameter_mm = mm[0];
  } else if (templateId === "mini_figure" && mm[0]) {
    params.height_mm = mm[0];
  } else if (templateId === "knob" && mm[0]) {
    params.diameter_mm = mm[0];
  } else if (templateId === "coaster" && mm[0]) {
    params.diameter_mm = mm[0];
  } else if ((templateId === "hook" || templateId === "adapter") && mm[0]) {
    params[templateId === "adapter" ? "outer_mm" : "length_mm"] = mm[0];
  } else if (!pair && mm[0] && (templateId === "nameplate" || templateId === "sign" || templateId === "bracket" || templateId === "enclosure")) {
    params.width_mm = mm[0];
  }

  const plateText = extractPlateText(templateId, text);
  if (plateText) params.text = plateText;
}

function extractPlateText(templateId: TemplateId, text: string): string | null {
  if (templateId !== "nameplate" && templateId !== "sign" && templateId !== "coaster" && templateId !== "profile_tag") {
    return null;
  }
  const quoted = text.match(/["“]([^"”]+)["”]/);
  if (quoted) return cleanText(quoted[1]);
  const says = text.match(/\b(?:that says|says|reading)\s+(.+)$/i);
  if (says) return cleanText(says[1]);
  const forPhrase = text.match(/\bfor\s+(.+)$/i);
  if (forPhrase && !/handlebar|bike|the table|tabletop/i.test(forPhrase[1])) return cleanText(forPhrase[1]);
  return null;
}

function cleanText(value: string): string {
  return value.replace(/[.。]+$/, "").replace(/\s+/g, " ").trim();
}

function applyFinish(lower: string, params: Record<string, string | number>) {
  if (/walnut|wood-look|wood look/.test(lower)) params.finish = "walnut";
  else if (/acrylic|plexi/.test(lower)) params.finish = "acrylic";
}

function materialFor(process: Process, lower: string): ParseResult["materialHint"] {
  if (process === "fdm") return "pla";
  if (process === "resin") return "resin-basic";
  if (/acrylic|plexi/.test(lower)) return "acrylic";
  return "birch";
}

export function reasonFor(process: Process, title: string, natural: Process, override: Process | null): string {
  if (override && override !== natural) {
    if (process === "laser") {
      return `You asked for laser, so this becomes a flat cut instead of a printed ${title.toLowerCase()}.`;
    }
    if (process === "resin") {
      return `You switched this to resin, so the same form is priced and finished as a fine-detail print.`;
    }
    return `You switched this to FDM, so it is priced as a PLA part on a filament printer.`;
  }
  if (process === "fdm") {
    return `${title} is a functional part, so FDM in PLA is the right process.`;
  }
  if (process === "resin") {
    return `${title} wants fine detail, so resin is the right process.`;
  }
  return `${title} is a flat cut-and-engrave plate, so it goes to the laser.`;
}

export function coerceProcess(value: unknown): Process | null {
  if (value === "fdm" || value === "resin" || value === "laser") return value;
  if (value === "auto" || value === null || value === undefined || value === "") return null;
  return null;
}

export function coerceTemplate(value: unknown): TemplateId | null {
  if (typeof value === "string" && isTemplateId(value)) return value;
  return null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

import { CATALOG, type Process, type TemplateId } from "./catalog";
import { knownTemplate, resultFromModel, templateAgrees } from "./model";
import type { ParseResult } from "./parse";
import { reasonFor } from "./parse";

const DEFAULT_GATEWAY_MODEL = "google/gemini-3.5-flash";

const SYSTEM = [
  "You design a printable object for a fabrication shop. Reply with JSON only.",
  "Use millimetres. Keep the part between 20 mm and 180 mm.",
  "parts is an array of ops. Each op is one of:",
  "box {op,size:[x,y,z],at:[x,y,z],rot:[rx,ry,rz degrees]}",
  "cyl {op,r,h,at,rot,axis:x|y|z}",
  "cone {op,r,h,at,rot}",
  "sphere {op,r,at}",
  "tube {op,r,inner,h,at,rot,axis,arc:[startDeg,endDeg]}",
  "extrude {op,shape,w,h,r,depth,at,rot,hole:ring|keyhole,holeAt:[x,y],holeR}",
  "text {op,text,fontSize,depth,at,rot,maxWidth,role:label|sub,font:display|text}",
  "engrave {op,shape,w,h,depth,text,fontSize,recess,at,rot}",
  "shape is rect, roundrect, circle, shield, star, heart, diamond, hex, wing, crescent, or bolt.",
  "at is the center of the part. rot is degrees, applied before the move.",
  "stand:true means you authored a vertical plaque in the XY plane (up is +Y, thickness is +Z). The compiler rotates it upright.",
  "stand:false means Z is already up. Use that for figurines, stands, and flat keychains.",
  "Prefer 6 to 18 parts. Overlap is allowed. 2D holes (ring, keyhole, engrave) are real cutouts.",
  "Put any name, initials, or team words in text ops so the lettering is modeled, not painted on.",
  "process is fdm for solid objects, signs, keychains, and stands; resin for figurines and creatures; laser only for a truly flat plate.",
  "Never copy a trademarked logo. For a sports team or famous brand, build an original shield or crest, the name as text, and a simple geometric motif, and set disclaimer to say it is original and not the official mark.",
  'Schema: {"title":"","process":"fdm","process_reason":"","lead":"","disclaimer":"","context":"desk|shelf|wall|tabletop","kind":"emblem|keychain|stand|creature|plaque","text":"","stand":false,"parts":[]}',
  "lead is one or two sentences describing the exact object you built, in the first person, and it should invite a change of words or size.",
].join(" ");

export async function maybeDesign(prompt: string, override: Process | null): Promise<ParseResult | null> {
  if (process.env.LAYERLINE_DISABLE_GATEWAY === "1" && !xaiKey()) return null;
  try {
    if (gatewayOn()) {
      const viaGateway = await designViaGateway(prompt, override);
      if (viaGateway) return viaGateway;
    }
    if (xaiKey()) return await designViaXai(prompt, override);
  } catch {
    return null;
  }
  return null;
}

function gatewayOn(): boolean {
  if (process.env.LAYERLINE_DISABLE_GATEWAY === "1") return false;
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL === "1");
}

function xaiKey(): string {
  return process.env.XAI_API_KEY || process.env.GROK_API_KEY || "";
}

async function designViaGateway(prompt: string, override: Process | null): Promise<ParseResult | null> {
  const { generateText, Output } = await import("ai");
  const { z } = await import("zod");
  const vec = z.array(z.number()).max(3);
  const part = z
    .object({
      op: z.enum(["box", "cyl", "cone", "sphere", "tube", "extrude", "text", "engrave"]),
      size: vec.optional(),
      r: z.number().optional(),
      h: z.number().optional(),
      inner: z.number().optional(),
      at: vec.optional(),
      rot: vec.optional(),
      axis: z.enum(["x", "y", "z"]).optional(),
      arc: z.array(z.number()).max(2).optional(),
      shape: z.string().optional(),
      w: z.number().optional(),
      depth: z.number().optional(),
      hole: z.enum(["ring", "keyhole"]).optional(),
      holeAt: z.array(z.number()).max(2).optional(),
      holeR: z.number().optional(),
      text: z.string().optional(),
      fontSize: z.number().optional(),
      maxWidth: z.number().optional(),
      role: z.enum(["label", "sub"]).optional(),
      font: z.enum(["display", "text"]).optional(),
      recess: z.number().optional(),
      segments: z.number().optional(),
    })
    .passthrough();
  const schema = z.object({
    title: z.string(),
    process: z.enum(["fdm", "resin", "laser"]),
    process_reason: z.string(),
    lead: z.string(),
    disclaimer: z.string().optional(),
    context: z.string().optional(),
    kind: z.string().optional(),
    text: z.string().optional(),
    stand: z.boolean().optional(),
    parts: z.array(part).min(1).max(32),
  });
  try {
    const { output } = await generateText({
      model: process.env.LAYERLINE_MODEL || DEFAULT_GATEWAY_MODEL,
      output: Output.object({ schema, name: "layerline_design" }),
      system: SYSTEM,
      prompt,
      maxRetries: 0,
      temperature: 0.2,
      abortSignal: AbortSignal.timeout(12_000),
    });
    return resultFromModel(output, prompt, override);
  } catch (error) {
    const text = error instanceof Error && "text" in error ? (error as { text?: unknown }).text : null;
    if (typeof text === "string") return resultFromModel(extractJson(text), prompt, override);
    return null;
  }
}

async function designViaXai(prompt: string, override: Process | null): Promise<ParseResult | null> {
  const key = xaiKey();
  if (!key) return null;
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.XAI_MODEL || "grok-3-latest",
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content ?? "";
  const parsed = extractJson(content);
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  const fromParts = resultFromModel(record, prompt, override);
  if (fromParts) return fromParts;
  const templateId = knownTemplate(record.template_id);
  if (!templateId || !templateAgrees(prompt, templateId)) return null;
  return templateResult(templateId, record, prompt, override);
}

function templateResult(templateId: TemplateId, record: Record<string, unknown>, prompt: string, override: Process | null): ParseResult {
  const meta = CATALOG[templateId];
  const natural = meta.naturalProcess;
  const chosen = override ?? (record.process === "fdm" || record.process === "resin" || record.process === "laser" ? record.process : natural);
  const params: Record<string, string | number> = { ...meta.defaults };
  const incoming = record.parameters;
  if (incoming && typeof incoming === "object") {
    for (const [key, value] of Object.entries(incoming as Record<string, unknown>)) {
      if (typeof value === "number" || typeof value === "string") params[key] = value;
    }
  }
  const reason = typeof record.process_reason === "string" ? record.process_reason.trim() : "";
  return {
    templateId,
    process: chosen,
    processReason: reason || reasonFor(chosen, meta.title, natural, override),
    params,
    materialHint: chosen === "fdm" ? "pla" : chosen === "resin" ? "resin-basic" : "birch",
    generic: false,
    title: meta.title,
  };
}

function extractJson(content: string): unknown {
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

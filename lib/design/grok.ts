import { CATALOG, isTemplateId, type Process, type TemplateId } from "./catalog";
import { parsePrompt, type ParseResult } from "./parse";

export async function maybeGrok(prompt: string, override: Process | null): Promise<ParseResult | null> {
  const key = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
  if (!key) return null;
  const ids = Object.keys(CATALOG).join(", ");
  try {
    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.XAI_MODEL || "grok-3-latest",
        temperature: 0,
        messages: [
          {
            role: "system",
            content: [
              "You choose a Layerline fabrication template. Reply with JSON only.",
              `template_id must be one of: ${ids}.`,
              'process must be "fdm", "resin", or "laser".',
              "parameters is an object of millimetre numbers and optional text/finish.",
              'Schema: {"template_id":"","process":"","process_reason":"","parameters":{},"material_id":"pla|resin-basic|birch|acrylic"}',
              "Functional parts are fdm. Fine detail miniatures are resin. Flat signs, nameplates, and coasters are laser.",
            ].join(" "),
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content ?? "";
    const json = JSON.parse(content.match(/\{[\s\S]*\}/)?.[0] ?? content) as {
      template_id?: string;
      process?: string;
      process_reason?: string;
      parameters?: Record<string, string | number>;
      material_id?: string;
    };
    if (!json.template_id || !isTemplateId(json.template_id)) return null;
    const rules = parsePrompt(prompt, override);
    const templateId = json.template_id as TemplateId;
    const chosen = override ?? (json.process === "fdm" || json.process === "resin" || json.process === "laser" ? json.process : rules.process);
    const params = { ...CATALOG[templateId].defaults, ...rules.params, ...(json.parameters ?? {}) };
    return {
      templateId,
      process: chosen,
      processReason: json.process_reason?.trim() || rules.processReason,
      params,
      materialHint:
        json.material_id === "pla" || json.material_id === "resin-basic" || json.material_id === "birch" || json.material_id === "acrylic"
          ? json.material_id
          : rules.materialHint,
      generic: false,
      title: CATALOG[templateId].title,
    };
  } catch {
    return null;
  }
}

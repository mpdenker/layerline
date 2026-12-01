import { money } from "../format";
import type { PublicJob } from "./dto";

export function customerCopy(job: PublicJob): string {
  if (job.status === "failed") {
    return `I couldn't finish that one. ${job.failure_reason ?? "Try describing the part a little more specifically."}`;
  }
  if (job.status === "designing" || job.quote_amount == null) {
    return "Still working on the design.";
  }
  const qty =
    job.process === "laser"
      ? `${(job.cut_area_cm2 ?? 0).toFixed(1)} cm²`
      : job.process === "resin"
        ? `${(job.volume_ml ?? 0).toFixed(1)} mL`
        : `${(job.mass_g ?? 0).toFixed(1)} g`;
  return [lead(job), "", job.process_reason ?? "", "", `Quote ${money(job.quote_amount)} · ${qty} · ${job.estimated_minutes} min.`, "Open the model to orbit it. Tell me what to change — the words, the size, or the process — and I'll revise it."].join("\n");
}

function lead(job: PublicJob): string {
  const custom = typeof job.parameters.lead === "string" ? job.parameters.lead.trim() : "";
  if (custom) {
    const disclaimer = typeof job.parameters.disclaimer === "string" ? job.parameters.disclaimer.trim() : "";
    return disclaimer ? `${custom} ${disclaimer}` : custom;
  }
  if (job.template_id === "gopro_mount") {
    return `I'll design a slide-on collar for a ${job.parameters.bar_diameter_mm} mm bar, with a short arm and a three-finger camera plate.`;
  }
  if (job.template_id === "nameplate") {
    const finish = job.parameters.finish === "walnut" ? "walnut-look birch" : job.parameters.finish === "acrylic" ? "acrylic" : "birch";
    return `I'll cut a ${finish} nameplate that reads “${job.parameters.text}”.`;
  }
  if (job.template_id === "mini_figure") return `I'll model a ${job.parameters.height_mm} mm tabletop figure for resin.`;
  if (job.template_id === "coaster") {
    return job.parameters.text ? `I'll cut a coaster that reads “${job.parameters.text}”.` : `I'll cut a ${job.parameters.diameter_mm} mm coaster.`;
  }
  if (job.template_id === "sign") return `I'll cut a sign that reads “${job.parameters.text}”.`;
  if (job.template_id === "profile_tag") return "Laser cuts sheet stock, so I flattened this into a profile tag.";
  if (job.process_reason) return job.process_reason;
  return "Here's the design.";
}

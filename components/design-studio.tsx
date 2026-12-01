"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { QuoteBreakdown } from "@/components/quote-breakdown";
import { StatusPill } from "@/components/status-pill";
import { Viewer } from "@/components/viewer";
import { money, processLabel } from "@/lib/format";
import type { PublicJob } from "@/lib/jobs/dto";

export function DesignStudio({ job }: { job: PublicJob }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const quoted = job.status === "quoted";
  const editable = ["quoted", "failed", "cancelled", "designing"].includes(job.status);
  const cancellable = ["received", "designing", "quoted", "accepted", "queued"].includes(job.status);
  const color =
    job.parameters.finish === "walnut"
      ? "#c4895a"
      : job.material_id === "acrylic"
        ? "#b7e6f6"
        : job.material_id === "birch"
          ? "#c9a36a"
          : job.process === "resin"
            ? "#e6c08a"
            : "#d5dbe3";

  async function run(label: string, path: string, body?: unknown) {
    setBusy(label);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "That didn't go through.");
        return;
      }
      if (label === "cart") router.push("/cart");
      else router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)] lg:px-6">
      <div>
        {job.has_stl ? (
          <Viewer
            url={`/api/jobs/${job.id}/file?kind=stl&v=${encodeURIComponent(job.updated_at)}`}
            color={color}
            roughness={job.process === "resin" ? 0.22 : 0.4}
            context={job.context}
            params={job.parameters}
            bbox={job.bbox_mm}
            process={job.process}
          />
        ) : (
          <div className="grid h-[52vh] place-items-center rounded-[28px] border border-white/10 text-sm text-muted">
            The file is still generating.
          </div>
        )}
        <p className="mt-3 text-sm text-muted">{job.printability_notes}</p>
      </div>
      <aside className="glass h-fit rounded-[28px] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-cyan">{processLabel(job.process)}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{titleOf(job)}</h1>
          </div>
          <StatusPill status={job.status} />
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted">{job.process_reason}</p>
        <p className="mt-4 text-4xl font-semibold tabular-nums">{job.quote_amount != null ? money(job.quote_amount) : "—"}</p>
        <div className="mt-5">
          <QuoteBreakdown job={job} />
        </div>
        {quoted && (
          <div className="mt-5 flex flex-wrap gap-2">
            {(["fdm", "resin", "laser"] as const).map((process) => (
              <button
                key={process}
                type="button"
                disabled={busy !== null || job.process === process}
                onClick={() => run("switch", `/api/jobs/${job.id}/revise`, { process_override: process })}
                className="rounded-full border border-white/10 px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-muted hover:border-cyan/40 hover:text-ink disabled:opacity-40"
              >
                {processLabel(process)}
              </button>
            ))}
          </div>
        )}
        <div className="mt-5 flex flex-col gap-2">
          {quoted && !job.in_cart && (
            <button type="button" disabled={busy !== null} onClick={() => run("cart", `/api/jobs/${job.id}/cart`, { in_cart: true })} className="rounded-full bg-cyan px-4 py-3 text-sm font-medium text-[#06221c] disabled:opacity-50">
              {busy === "cart" ? "Adding…" : "Add to cart"}
            </button>
          )}
          {job.in_cart && (
            <Link href="/cart" className="rounded-full bg-cyan px-4 py-3 text-center text-sm font-medium text-[#06221c]">
              In cart
            </Link>
          )}
          {!quoted && job.status !== "designing" && (
            <Link href={`/jobs/${job.id}`} className="rounded-full bg-white px-4 py-3 text-center text-sm font-medium text-[#12141a]">
              Track job
            </Link>
          )}
          {editable && (
            <Link href={`/?edit=${job.id}`} className="rounded-full border border-white/15 px-4 py-3 text-center text-sm text-ink">
              Edit
            </Link>
          )}
          {cancellable && (
            <button type="button" disabled={busy !== null} onClick={() => run("cancel", `/api/jobs/${job.id}/cancel`)} className="rounded-full px-4 py-2 text-sm text-muted hover:text-ink">
              Cancel request
            </button>
          )}
          <div className="flex gap-3 text-sm">
            {job.has_stl && (
              <a className="text-cyan underline-offset-4 hover:underline" href={`/api/jobs/${job.id}/file?kind=stl`}>
                Download STL
              </a>
            )}
            {job.has_svg && (
              <a className="text-cyan underline-offset-4 hover:underline" href={`/api/jobs/${job.id}/file?kind=svg`}>
                Download SVG
              </a>
            )}
          </div>
        </div>
        {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
      </aside>
    </div>
  );
}

function titleOf(job: PublicJob): string {
  if (job.template_id === "gopro_mount") return "GoPro handlebar mount";
  if (job.template_id === "nameplate") return "Nameplate";
  if (job.template_id === "coaster") return "Coaster";
  if (job.template_id === "sign") return "Sign";
  if (job.template_id === "mini_figure") return "Tabletop miniature";
  if (job.template_id === "profile_tag") return "Profile tag";
  return job.template_id?.replaceAll("_", " ") ?? "Design";
}

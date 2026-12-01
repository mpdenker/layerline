"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { StatusPill } from "@/components/status-pill";

export type BoardJob = {
  id: string;
  prompt: string;
  status: string;
  process: string | null;
  machineName: string | null;
  quote: string | null;
  window: string | null;
  note: string | null;
  bridgeError: string | null;
};

const primary =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-cyan px-4 text-sm font-medium text-[#06221c] disabled:opacity-50 sm:w-auto";
const ghost =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-white/15 px-4 text-sm disabled:opacity-50 sm:w-auto";
const danger =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-rose-300/40 px-4 text-sm text-rose-200 disabled:opacity-50 sm:w-auto";
const done =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-white px-4 text-sm font-medium text-[#12141a] disabled:opacity-50 sm:w-auto";

export function JobActions({ job }: { job: BoardJob }) {
  const router = useRouter();
  const [reason, setReason] = useState("Layer shift");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const canFail = job.status === "queued" || job.status === "printing";

  async function post(path: string, action: string, body?: unknown) {
    setPending(action);
    setError(null);
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    setPending(null);
    if (!response.ok) {
      setError(typeof data.error === "string" ? data.error : "Action failed.");
      router.refresh();
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Link href={`/staff/jobs/${job.id}`} className={ghost}>
          Open job
        </Link>
        {job.status === "queued" && (
          <button type="button" disabled={pending !== null} onClick={() => post(`/api/staff/jobs/${job.id}/start`, "start")} className={primary}>
            {pending === "start" ? "Starting…" : "Start print"}
          </button>
        )}
        {canFail && (
          <button
            type="button"
            disabled={pending !== null || reason.trim().length === 0}
            onClick={() => post(`/api/staff/jobs/${job.id}/fail`, "fail", { reason: reason.trim() })}
            className={danger}
          >
            {pending === "fail" ? "Marking…" : "Mark failed"}
          </button>
        )}
        {job.status === "printing" && (
          <button type="button" disabled={pending !== null} onClick={() => post(`/api/staff/jobs/${job.id}/done`, "done")} className={done}>
            {pending === "done" ? "Saving…" : "Mark done"}
          </button>
        )}
      </div>
      {canFail && (
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-label="Failure reason"
          placeholder="Why did it fail?"
          className="min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-base sm:text-sm"
        />
      )}
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </div>
  );
}

export function BoardCard({ job }: { job: BoardJob }) {
  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm leading-snug">{job.prompt}</p>
        <StatusPill status={job.status} />
      </div>
      <p className="mt-2 text-sm text-muted">
        {job.machineName ?? "Unassigned"}
        {job.quote ? ` · ${job.quote}` : ""}
      </p>
      {job.window && <p className="mt-1 text-xs text-muted">{job.window}</p>}
      {job.note && <p className="mt-2 text-sm text-amber">{job.note}</p>}
      {job.bridgeError && <p className="mt-2 text-sm text-rose-300">Bridge: {job.bridgeError}</p>}
      <JobActions job={job} />
    </article>
  );
}

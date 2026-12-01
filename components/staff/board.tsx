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
};

export function JobActions({ job }: { job: BoardJob }) {
  const router = useRouter();
  const [reason, setReason] = useState("Layer shift");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function post(path: string, body?: unknown) {
    setPending(true);
    setError(null);
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    setPending(false);
    if (!response.ok) {
      setError(data.error ?? "Action failed.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2 text-xs">
        <Link href={`/staff/jobs/${job.id}`} className="rounded-full border border-white/15 px-3 py-1.5">
          Open job
        </Link>
        {job.status === "queued" && (
          <button type="button" disabled={pending} onClick={() => post(`/api/staff/jobs/${job.id}/start`)} className="rounded-full bg-cyan px-3 py-1.5 text-[#06221c]">
            Start print
          </button>
        )}
        {(job.status === "queued" || job.status === "printing") && (
          <button type="button" disabled={pending} onClick={() => post(`/api/staff/jobs/${job.id}/fail`, { reason })} className="rounded-full border border-rose-300/40 px-3 py-1.5 text-rose-200">
            Mark failed
          </button>
        )}
        {job.status === "printing" && (
          <button type="button" disabled={pending} onClick={() => post(`/api/staff/jobs/${job.id}/done`)} className="rounded-full bg-white px-3 py-1.5 text-[#12141a]">
            Mark done
          </button>
        )}
      </div>
      {(job.status === "queued" || job.status === "printing") && (
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-label="Failure reason"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-2 py-1.5 text-xs"
        />
      )}
      {error && <p className="text-xs text-rose-300">{error}</p>}
    </div>
  );
}

export function BoardCard({ job }: { job: BoardJob }) {
  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm">{job.prompt}</p>
        <StatusPill status={job.status} />
      </div>
      <p className="mt-1 text-xs text-muted">
        {job.machineName ?? "Unassigned"}
        {job.quote ? ` · ${job.quote}` : ""}
      </p>
      <JobActions job={job} />
    </article>
  );
}

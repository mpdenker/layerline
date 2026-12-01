"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const button = "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-white/15 px-4 text-sm disabled:opacity-50";
const solid = "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-white px-4 text-sm font-medium text-[#12141a] disabled:opacity-50";

export function StaffJobControls({
  jobId,
  status,
  approved,
  hasDesign,
  machines,
}: {
  jobId: string;
  status: string;
  approved: boolean;
  hasDesign: boolean;
  machines: Array<{ id: string; name: string; bed: string }>;
}) {
  const router = useRouter();
  const [machineId, setMachineId] = useState(machines[0]?.id ?? "");
  const [reason, setReason] = useState("Staff override");
  const [failReason, setFailReason] = useState("Layer shift");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const canOverride = ["queued", "accepted", "failed"].includes(status);
  const canReprint = ["failed", "printing", "queued", "ready_for_pickup"].includes(status);
  const canFail = status === "queued" || status === "printing";

  async function post(path: string, action: string, body?: unknown) {
    setError(null);
    setPending(action);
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
    <aside className="h-fit space-y-3 rounded-3xl border border-white/10 bg-white/[0.03] p-4">
      {hasDesign && !approved && (
        <button type="button" disabled={pending !== null} onClick={() => post(`/api/staff/jobs/${jobId}/approve`, "approve")} className={button}>
          {pending === "approve" ? "Saving…" : "Approve design"}
        </button>
      )}
      {approved && <p className="text-sm text-cyan">Design approved</p>}
      {status === "queued" && (
        <button type="button" disabled={pending !== null} onClick={() => post(`/api/staff/jobs/${jobId}/start`, "start")} className={solid}>
          {pending === "start" ? "Starting…" : "Start print"}
        </button>
      )}
      {status === "printing" && (
        <button type="button" disabled={pending !== null} onClick={() => post(`/api/staff/jobs/${jobId}/done`, "done")} className={solid}>
          {pending === "done" ? "Saving…" : "Mark done"}
        </button>
      )}
      {canFail && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!failReason.trim()) return;
            void post(`/api/staff/jobs/${jobId}/fail`, "fail", { reason: failReason.trim() });
          }}
        >
          <label className="block text-xs text-muted" htmlFor="fail-reason">
            Failure reason
          </label>
          <input
            id="fail-reason"
            value={failReason}
            onChange={(event) => setFailReason(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-base sm:text-sm"
          />
          <button type="submit" disabled={pending !== null || failReason.trim().length === 0} className={button}>
            {pending === "fail" ? "Marking…" : "Mark failed"}
          </button>
        </form>
      )}
      {canReprint && (
        <button type="button" disabled={pending !== null} onClick={() => post(`/api/staff/jobs/${jobId}/reprint`, "reprint")} className={button}>
          {pending === "reprint" ? "Reprinting…" : "Reprint"}
        </button>
      )}
      {canOverride && machines.length > 0 && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!machineId) return;
            void post(`/api/staff/jobs/${jobId}/machine`, "machine", { machine_id: machineId, reason });
          }}
        >
          <label className="block text-xs text-muted" htmlFor="machine">
            Override machine
          </label>
          <select
            id="machine"
            value={machineId}
            onChange={(event) => setMachineId(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-white/10 bg-black/40 px-2 text-base sm:text-sm"
          >
            {machines.map((machine) => (
              <option key={machine.id} value={machine.id}>
                {machine.name} · {machine.bed}
              </option>
            ))}
          </select>
          <input
            value={reason}
            aria-label="Override reason"
            onChange={(event) => setReason(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-base sm:text-sm"
          />
          <button type="submit" disabled={pending !== null} className={solid}>
            {pending === "machine" ? "Moving…" : "Override machine"}
          </button>
        </form>
      )}
      {canOverride && machines.length === 0 && (
        <p className="text-sm text-muted">No online machine of this type fits the part, so override is hidden.</p>
      )}
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </aside>
  );
}

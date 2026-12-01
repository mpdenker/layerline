"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function StaffJobControls({
  jobId,
  status,
  approved,
  machines,
}: {
  jobId: string;
  status: string;
  approved: boolean;
  machines: Array<{ id: string; name: string; status: string }>;
}) {
  const router = useRouter();
  const [machineId, setMachineId] = useState(machines[0]?.id ?? "");
  const [reason, setReason] = useState("Staff override");
  const [error, setError] = useState<string | null>(null);

  async function post(path: string, body?: unknown) {
    setError(null);
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(data.error ?? "Action failed.");
      return;
    }
    router.refresh();
  }

  return (
    <aside className="h-fit space-y-3 rounded-3xl border border-white/10 bg-white/[0.03] p-4">
      {!approved && (
        <button type="button" onClick={() => post(`/api/staff/jobs/${jobId}/approve`)} className="w-full rounded-full border border-white/15 py-2 text-sm">
          Approve design
        </button>
      )}
      {approved && <p className="text-sm text-cyan">Design approved</p>}
      {["failed", "printing", "queued", "ready_for_pickup"].includes(status) && (
        <button type="button" onClick={() => post(`/api/staff/jobs/${jobId}/reprint`)} className="w-full rounded-full border border-white/15 py-2 text-sm">
          Reprint
        </button>
      )}
      {machines.length > 0 && ["queued", "accepted", "failed"].includes(status) && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void post(`/api/staff/jobs/${jobId}/machine`, { machine_id: machineId, reason });
          }}
        >
          <label className="block text-xs text-muted" htmlFor="machine">
            Override machine
          </label>
          <select id="machine" value={machineId} onChange={(event) => setMachineId(event.target.value)} className="w-full rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-sm">
            {machines.map((machine) => (
              <option key={machine.id} value={machine.id}>
                {machine.name} ({machine.status})
              </option>
            ))}
          </select>
          <input value={reason} onChange={(event) => setReason(event.target.value)} className="w-full rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-sm" />
          <button type="submit" className="w-full rounded-full bg-white py-2 text-sm font-medium text-[#12141a]">
            Override machine
          </button>
        </form>
      )}
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </aside>
  );
}

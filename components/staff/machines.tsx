"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Row = { id: string; name: string; type: string; status: string; bed: string; bridge: string };

const field = "min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-base sm:text-sm";

export function MachineManager({ machines }: { machines: Row[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    type: "fdm",
    bed_x_mm: "220",
    bed_y_mm: "220",
    bed_z_mm: "250",
    status: "online",
    printer_api_url: "",
    printer_api_key: "",
    printer_kind: "",
  });

  async function toggle(id: string, status: string) {
    setPending(id);
    setError(null);
    const response = await fetch(`/api/staff/machines/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: status === "online" ? "offline" : "online" }),
    });
    setPending(null);
    if (!response.ok) {
      setError("Could not update that machine.");
      return;
    }
    router.refresh();
  }

  return (
    <main>
      <h1 className="text-2xl font-semibold">Machines</h1>
      <p className="mt-1 text-sm text-muted">Online machines of the job&apos;s type are the only ones the scheduler will book.</p>
      <ul className="mt-4 space-y-2">
        {machines.length === 0 && <li className="text-sm text-muted">No machines yet. Add one below.</li>}
        {machines.map((machine) => (
          <li key={machine.id} className="flex flex-col gap-3 rounded-2xl border border-white/10 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">{machine.name}</p>
              <p className="mt-1 text-sm text-muted">
                {machine.type.toUpperCase()} · {machine.bed} · {machine.status}
              </p>
              <p className="text-xs text-muted">{machine.bridge}</p>
            </div>
            <button
              type="button"
              disabled={pending === machine.id}
              onClick={() => toggle(machine.id, machine.status)}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/15 px-4 text-sm disabled:opacity-50"
            >
              {machine.status === "online" ? "Set offline" : "Set online"}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-8 grid gap-3 rounded-3xl border border-white/10 p-4 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          setPending("add");
          const response = await fetch("/api/staff/machines", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              name: form.name,
              type: form.type,
              status: form.status,
              bed_x_mm: Number(form.bed_x_mm),
              bed_y_mm: Number(form.bed_y_mm),
              bed_z_mm: Number(form.bed_z_mm),
              printer_api_url: form.printer_api_url,
              printer_api_key: form.printer_api_key,
              printer_kind: form.printer_kind || undefined,
            }),
          });
          setPending(null);
          if (!response.ok) {
            setError("Check the name, type, and bed sizes.");
            return;
          }
          setForm({ ...form, name: "", printer_api_url: "", printer_api_key: "" });
          router.refresh();
        }}
      >
        <h2 className="text-sm font-medium sm:col-span-2">Add machine</h2>
        <label className="block text-xs text-muted">
          Name
          <input required placeholder="Prusa MK4" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-xs text-muted">
          Type
          <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className={`${field} mt-1`}>
            <option value="fdm">FDM</option>
            <option value="resin">Resin</option>
            <option value="laser">Laser</option>
          </select>
        </label>
        <label className="block text-xs text-muted">
          Bed X mm
          <input inputMode="decimal" aria-label="Bed X mm" value={form.bed_x_mm} onChange={(event) => setForm({ ...form, bed_x_mm: event.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-xs text-muted">
          Bed Y mm
          <input inputMode="decimal" aria-label="Bed Y mm" value={form.bed_y_mm} onChange={(event) => setForm({ ...form, bed_y_mm: event.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-xs text-muted">
          Bed Z mm
          <input inputMode="decimal" aria-label="Bed Z mm" value={form.bed_z_mm} onChange={(event) => setForm({ ...form, bed_z_mm: event.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-xs text-muted">
          Starts
          <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} className={`${field} mt-1`}>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </select>
        </label>
        <label className="block text-xs text-muted sm:col-span-2">
          Printer API URL (optional, public tunnel)
          <input
            placeholder="https://printer.example"
            value={form.printer_api_url}
            onChange={(event) => setForm({ ...form, printer_api_url: event.target.value })}
            className={`${field} mt-1`}
          />
        </label>
        <label className="block text-xs text-muted">
          Printer API key
          <input
            type="password"
            autoComplete="off"
            value={form.printer_api_key}
            onChange={(event) => setForm({ ...form, printer_api_key: event.target.value })}
            className={`${field} mt-1`}
          />
        </label>
        <label className="block text-xs text-muted">
          Printer kind
          <select value={form.printer_kind} onChange={(event) => setForm({ ...form, printer_kind: event.target.value })} className={`${field} mt-1`}>
            <option value="">None</option>
            <option value="moonraker">Moonraker</option>
            <option value="octoprint">OctoPrint</option>
            <option value="prusalink">PrusaLink</option>
          </select>
        </label>
        <button type="submit" disabled={pending === "add"} className="inline-flex min-h-11 items-center justify-center rounded-full bg-cyan px-4 text-sm font-medium text-[#06221c] disabled:opacity-50 sm:col-span-2">
          {pending === "add" ? "Adding…" : "Add machine"}
        </button>
        {error && <p className="text-sm text-rose-300 sm:col-span-2">{error}</p>}
      </form>
    </main>
  );
}

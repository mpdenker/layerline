"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Row = { id: string; name: string; type: string; status: string; bed: string; bridge: string };

export function MachineManager({ machines }: { machines: Row[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", type: "fdm", bed_x_mm: "220", bed_y_mm: "220", bed_z_mm: "250", status: "online" });

  async function toggle(id: string, status: string) {
    const response = await fetch(`/api/staff/machines/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: status === "online" ? "offline" : "online" }),
    });
    if (!response.ok) setError("Could not update that machine.");
    else router.refresh();
  }

  return (
    <main>
      <h1 className="text-2xl font-semibold">Machines</h1>
      <ul className="mt-4 space-y-2">
        {machines.map((machine) => (
          <li key={machine.id} className="flex flex-col gap-2 rounded-2xl border border-white/10 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">{machine.name}</p>
              <p className="text-xs text-muted">
                {machine.type.toUpperCase()} · {machine.bed} · {machine.status} · {machine.bridge}
              </p>
            </div>
            <button type="button" onClick={() => toggle(machine.id, machine.status)} className="rounded-full border border-white/15 px-3 py-1.5 text-xs uppercase tracking-[0.14em]">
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
          const response = await fetch("/api/staff/machines", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              ...form,
              bed_x_mm: Number(form.bed_x_mm),
              bed_y_mm: Number(form.bed_y_mm),
              bed_z_mm: Number(form.bed_z_mm),
            }),
          });
          if (!response.ok) {
            setError("Check the name, type, and bed sizes.");
            return;
          }
          setForm({ ...form, name: "" });
          router.refresh();
        }}
      >
        <h2 className="sm:col-span-2 text-sm font-medium">Add machine</h2>
        <input required placeholder="Name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm" />
        <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm">
          <option value="fdm">FDM</option>
          <option value="resin">Resin</option>
          <option value="laser">Laser</option>
        </select>
        <input aria-label="Bed X mm" value={form.bed_x_mm} onChange={(event) => setForm({ ...form, bed_x_mm: event.target.value })} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm" />
        <input aria-label="Bed Y mm" value={form.bed_y_mm} onChange={(event) => setForm({ ...form, bed_y_mm: event.target.value })} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm" />
        <input aria-label="Bed Z mm" value={form.bed_z_mm} onChange={(event) => setForm({ ...form, bed_z_mm: event.target.value })} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm" />
        <button type="submit" className="rounded-full bg-cyan py-2 text-sm font-medium text-[#06221c]">
          Add machine
        </button>
        {error && <p className="text-sm text-rose-300 sm:col-span-2">{error}</p>}
      </form>
    </main>
  );
}

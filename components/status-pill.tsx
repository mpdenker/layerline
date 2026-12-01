const tone: Record<string, string> = {
  designing: "text-violet border-violet/30 bg-violet/10",
  quoted: "text-cyan border-cyan/30 bg-cyan/10",
  accepted: "text-cyan border-cyan/30 bg-cyan/10",
  queued: "text-amber border-amber/30 bg-amber/10",
  printing: "text-amber border-amber/40 bg-amber/15",
  ready_for_pickup: "text-emerald-300 border-emerald-300/30 bg-emerald-300/10",
  failed: "text-rose-300 border-rose-300/30 bg-rose-300/10",
  cancelled: "text-muted border-white/10 bg-white/5",
  received: "text-muted border-white/10 bg-white/5",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.14em] ${tone[status] ?? tone.received}`}>
      {status.replaceAll("_", " ")}
    </span>
  );
}

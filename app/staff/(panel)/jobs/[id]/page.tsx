import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusPill } from "@/components/status-pill";
import { StaffJobControls } from "@/components/staff/job-controls";
import { prisma } from "@/lib/db";
import { money } from "@/lib/format";
import { fittingMachines } from "@/lib/scheduling/schedule";

export default async function StaffJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await prisma.job.findUnique({
    where: { id },
    include: { machine: true, material: true, events: { orderBy: { createdAt: "asc" } } },
  });
  if (!job) notFound();
  const machines = await fittingMachines(job);
  const bridgeError = bridgeErrorAfterLastStart(job.events);

  return (
    <main className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section>
        <Link href="/staff" className="inline-flex min-h-11 items-center text-sm text-muted">
          Back to queue
        </Link>
        <div className="mt-3 flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold leading-tight">{job.prompt.split("\n")[0]}</h1>
          <StatusPill status={job.status} />
        </div>
        {job.processReason && <p className="mt-4 text-sm leading-relaxed text-ink">{job.processReason}</p>}
        {job.printabilityNotes && <p className="mt-2 text-sm text-muted">{job.printabilityNotes}</p>}
        {job.status === "failed" && job.failureReason && <p className="mt-3 text-sm text-amber">{job.failureReason}</p>}
        {bridgeError && job.status === "queued" && <p className="mt-3 text-sm text-rose-300">Bridge: {bridgeError}</p>}
        <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted">Process</dt>
            <dd className="mt-1">{job.process ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted">Quote</dt>
            <dd className="mt-1">{job.quoteAmount != null ? money(job.quoteAmount) : "—"}</dd>
          </div>
          <div>
            <dt className="text-muted">Bounding box</dt>
            <dd className="mt-1">{job.bboxXmm != null ? `${job.bboxXmm} × ${job.bboxYmm} × ${job.bboxZmm} mm` : "—"}</dd>
          </div>
          <div>
            <dt className="text-muted">Machine</dt>
            <dd className="mt-1">{job.machine?.name ?? "—"}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted">Slot</dt>
            <dd className="mt-1">
              {job.scheduledStart && job.scheduledEnd
                ? `${job.scheduledStart.toLocaleString()} – ${job.scheduledEnd.toLocaleString()}`
                : "—"}
            </dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {job.stlData && (
            <a className="inline-flex min-h-11 items-center justify-center rounded-full bg-cyan px-4 text-sm font-medium text-[#06221c]" href={`/api/jobs/${job.id}/file?kind=stl`}>
              Download STL
            </a>
          )}
          {job.svgSource && (
            <a className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/15 px-4 text-sm" href={`/api/jobs/${job.id}/file?kind=svg`}>
              Download SVG
            </a>
          )}
        </div>
        <h2 className="mt-8 text-sm uppercase tracking-[0.16em] text-muted">Timeline</h2>
        <ol className="mt-3 space-y-2">
          {job.events.length === 0 && <li className="text-sm text-muted">No events yet.</li>}
          {job.events.map((event) => (
            <li key={event.id} className="rounded-2xl border border-white/10 px-3 py-3 text-sm">
              <span className="text-muted">
                {event.createdAt.toLocaleString()} · {event.actor} · {event.type}
              </span>
              {event.reason && <p className="mt-1">{event.reason}</p>}
            </li>
          ))}
        </ol>
      </section>
      <StaffJobControls
        jobId={job.id}
        status={job.status}
        approved={Boolean(job.designApprovedAt)}
        hasDesign={Boolean(job.process)}
        machines={machines.map((machine) => ({
          id: machine.id,
          name: machine.name,
          bed: `${machine.bedXmm} × ${machine.bedYmm} × ${machine.bedZmm}`,
        }))}
      />
    </main>
  );
}

function bridgeErrorAfterLastStart(events: Array<{ type: string; reason: string | null; createdAt: Date }>): string | null {
  const ordered = [...events].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  for (const event of ordered) {
    if (event.type === "print_start") return null;
    if (event.type === "bridge_error" && event.reason) return event.reason;
  }
  return null;
}

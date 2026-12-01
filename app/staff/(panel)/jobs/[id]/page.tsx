import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusPill } from "@/components/status-pill";
import { StaffJobControls } from "@/components/staff/job-controls";
import { prisma } from "@/lib/db";
import { money } from "@/lib/format";

export default async function StaffJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await prisma.job.findUnique({
    where: { id },
    include: { machine: true, material: true, events: { orderBy: { createdAt: "asc" } } },
  });
  if (!job) notFound();
  const machines = job.process ? await prisma.machine.findMany({ where: { type: job.process }, orderBy: { name: "asc" } }) : [];

  return (
    <main className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section>
        <Link href="/staff" className="text-sm text-muted">
          Back to queue
        </Link>
        <div className="mt-3 flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold">{job.prompt.split("\n")[0]}</h1>
          <StatusPill status={job.status} />
        </div>
        <p className="mt-4 text-sm leading-relaxed text-ink">{job.processReason}</p>
        <p className="mt-2 text-sm text-muted">{job.printabilityNotes}</p>
        <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted">Process</dt>
            <dd>{job.process ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted">Quote</dt>
            <dd>{job.quoteAmount != null ? money(job.quoteAmount) : "—"}</dd>
          </div>
          <div>
            <dt className="text-muted">Bounding box</dt>
            <dd>
              {job.bboxXmm != null ? `${job.bboxXmm} × ${job.bboxYmm} × ${job.bboxZmm} mm` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Machine</dt>
            <dd>{job.machine?.name ?? "—"}</dd>
          </div>
        </dl>
        <div className="mt-4 flex gap-4 text-sm">
          {job.stlData && (
            <a className="text-cyan" href={`/api/jobs/${job.id}/file?kind=stl`}>
              Download STL
            </a>
          )}
          {job.svgSource && (
            <a className="text-cyan" href={`/api/jobs/${job.id}/file?kind=svg`}>
              Download SVG
            </a>
          )}
        </div>
        <h2 className="mt-8 text-sm uppercase tracking-[0.16em] text-muted">Event log</h2>
        <ol className="mt-3 space-y-2">
          {job.events.map((event) => (
            <li key={event.id} className="rounded-2xl border border-white/10 px-3 py-2 text-sm">
              <span className="text-muted">{event.createdAt.toLocaleString()} · {event.actor} · {event.type}</span>
              {event.reason && <p className="mt-1">{event.reason}</p>}
            </li>
          ))}
        </ol>
      </section>
      <StaffJobControls
        jobId={job.id}
        status={job.status}
        approved={Boolean(job.designApprovedAt)}
        machines={machines.map((machine) => ({ id: machine.id, name: machine.name, status: machine.status }))}
      />
    </main>
  );
}

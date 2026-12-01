import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusPill } from "@/components/status-pill";
import { QuoteBreakdown } from "@/components/quote-breakdown";
import { isStaff, readSessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money, processLabel } from "@/lib/format";
import { toPublicJob } from "@/lib/jobs/dto";
import { CancelJob } from "@/components/cancel-job";

const ORDER = ["received", "designing", "quoted", "accepted", "queued", "printing", "ready_for_pickup"];

export default async function JobStatusPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await readSessionId();
  const job = await prisma.job.findUnique({ where: { id }, include: { machine: true, material: true, notices: true } });
  if (!job) notFound();
  if (job.sessionId !== session && !(await isStaff())) notFound();
  if (session && job.sessionId === session) {
    await prisma.notice.updateMany({ where: { jobId: id, sessionId: session, read: false }, data: { read: true } });
  }
  const publicJob = toPublicJob(job);
  const failed = job.status === "failed" || job.status === "cancelled";

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-muted">{processLabel(job.process)}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{job.prompt.split("\n")[0]}</h1>
        </div>
        <StatusPill status={job.status} />
      </div>
      {job.status === "ready_for_pickup" && (
        <p className="mt-4 rounded-2xl border border-cyan/30 bg-cyan/10 px-4 py-3 text-sm">Ready for pickup at Layerline.</p>
      )}
      <ol className="mt-8 space-y-3">
        {ORDER.map((step) => {
          const index = ORDER.indexOf(job.status);
          const stepIndex = ORDER.indexOf(step);
          const on = !failed && stepIndex <= index;
          return (
            <li key={step} className={`flex items-center gap-3 text-sm ${on ? "text-ink" : "text-muted"}`}>
              <span className={`h-2.5 w-2.5 rounded-full ${on ? "bg-cyan" : "bg-white/15"}`} />
              {step.replaceAll("_", " ")}
            </li>
          );
        })}
      </ol>
      {job.machine && (
        <p className="mt-6 text-sm text-muted">
          {job.machine.name}
          {job.scheduledStart && job.scheduledEnd
            ? ` · ${job.scheduledStart.toLocaleString()} – ${job.scheduledEnd.toLocaleTimeString()}`
            : ""}
        </p>
      )}
      {job.failureReason && job.status === "failed" && <p className="mt-4 text-sm text-rose-300">{job.failureReason}</p>}
      <p className="mt-6 text-3xl font-semibold tabular-nums">{job.quoteAmount != null ? money(job.quoteAmount) : "—"}</p>
      <div className="mt-4">
        <QuoteBreakdown job={publicJob} />
      </div>
      <div className="mt-6 flex flex-wrap gap-4 text-sm">
        <Link href={`/design/${job.id}`} className="text-cyan">
          View quote
        </Link>
        <CancelJob id={job.id} status={job.status} />
      </div>
    </main>
  );
}

import Link from "next/link";
import { readSessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money, processLabel } from "@/lib/format";
import { StatusPill } from "@/components/status-pill";

export default async function JobsPage() {
  const session = await readSessionId();
  const jobs = session
    ? await prisma.job.findMany({ where: { sessionId: session }, orderBy: { createdAt: "desc" }, include: { machine: true, material: true } })
    : [];
  const notices = session ? await prisma.notice.findMany({ where: { sessionId: session }, orderBy: { createdAt: "desc" }, take: 8 }) : [];

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex items-end justify-between gap-3">
        <h1 className="font-display text-3xl tracking-tight">My jobs</h1>
        <Link href="/" className="text-sm text-cyan">
          New request
        </Link>
      </div>
      {notices.length > 0 && (
        <ul className="mt-6 space-y-2">
          {notices.map((notice) => (
            <li key={notice.id} className="rounded-2xl border border-cyan/30 bg-cyan/10 px-4 py-3 text-sm">
              <Link href={`/jobs/${notice.jobId}`}>{notice.message}</Link>
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-6 space-y-3">
        {jobs.length === 0 && <li className="text-sm text-muted">No jobs yet.</li>}
        {jobs.map((job) => (
          <li key={job.id} className="hud rounded-3xl bg-[#070814]/75 p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm">{job.prompt.split("\n")[0]}</p>
              <StatusPill status={job.status} />
            </div>
            <p className="mt-2 text-xs text-muted">
              {processLabel(job.process)}
              {job.quoteAmount != null ? ` · ${money(job.quoteAmount)}` : ""}
              {job.machine ? ` · ${job.machine.name}` : ""}
            </p>
            <Link href={`/jobs/${job.id}`} className="mt-3 inline-block text-sm text-cyan">
              View job
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

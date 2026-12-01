import { prisma } from "@/lib/db";
import { money } from "@/lib/format";
import { BoardCard, type BoardJob } from "@/components/staff/board";

const GROUPS = [
  { type: "fdm", label: "FDM" },
  { type: "resin", label: "Resin" },
  { type: "laser", label: "Laser" },
];

export default async function StaffBoardPage() {
  const jobs = await prisma.job.findMany({
    where: { status: { in: ["designing", "quoted", "accepted", "queued", "printing", "failed", "ready_for_pickup"] } },
    include: {
      machine: true,
      events: {
        where: { type: { in: ["bridge_error", "print_start"] } },
        orderBy: { createdAt: "desc" },
        take: 8,
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const incoming = jobs.filter((job) => !job.process);

  return (
    <main>
      <h1 className="text-2xl font-semibold">Queue</h1>
      <p className="mt-1 text-sm text-muted">Grouped by machine type. Start print is simulated unless the bridge is live.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {GROUPS.map((group) => {
          const rows = jobs.filter((job) => job.process === group.type);
          return (
            <section key={group.type}>
              <h2 className="text-xs uppercase tracking-[0.18em] text-muted">
                {group.label}
                <span className="ml-2 text-ink/80">{rows.length}</span>
              </h2>
              <div className="mt-3 space-y-3">
                {rows.length === 0 && <p className="text-sm text-muted">Empty.</p>}
                {rows.map((job) => (
                  <BoardCard key={job.id} job={toCard(job)} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {incoming.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xs uppercase tracking-[0.18em] text-muted">Waiting on a process</h2>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            {incoming.map((job) => (
              <BoardCard key={job.id} job={toCard(job)} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function toCard(job: {
  id: string;
  prompt: string;
  status: string;
  process: string | null;
  quoteAmount: number | null;
  failureReason: string | null;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  machine: { name: string } | null;
  events: Array<{ type: string; reason: string | null; createdAt: Date }>;
}): BoardJob {
  return {
    id: job.id,
    prompt: job.prompt.split("\n")[0],
    status: job.status,
    process: job.process,
    machineName: job.machine?.name ?? null,
    quote: job.quoteAmount != null ? money(job.quoteAmount) : null,
    window: windowLabel(job.scheduledStart, job.scheduledEnd),
    note: job.status === "failed" ? job.failureReason : null,
    bridgeError: latestBridgeError(job.events),
  };
}

function windowLabel(start: Date | null, end: Date | null): string | null {
  if (!start || !end) return null;
  const startText = start.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const endText = end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${startText} – ${endText}`;
}

function latestBridgeError(events: Array<{ type: string; reason: string | null; createdAt: Date }>): string | null {
  const ordered = [...events].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  for (const event of ordered) {
    if (event.type === "print_start") return null;
    if (event.type === "bridge_error" && event.reason) return event.reason;
  }
  return null;
}

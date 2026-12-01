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
    include: { machine: true },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <main>
      <h1 className="text-2xl font-semibold">Queue</h1>
      <p className="mt-1 text-sm text-muted">Grouped by machine type. Start print is simulated unless the bridge is live.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {GROUPS.map((group) => {
          const rows = jobs.filter((job) => job.process === group.type || (group.type === "fdm" && !job.process));
          return (
            <section key={group.type}>
              <h2 className="text-xs uppercase tracking-[0.18em] text-muted">{group.label}</h2>
              <div className="mt-3 space-y-3">
                {rows.length === 0 && <p className="text-sm text-muted">Empty.</p>}
                {rows.map((job) => {
                  const card: BoardJob = {
                    id: job.id,
                    prompt: job.prompt.split("\n")[0],
                    status: job.status,
                    process: job.process,
                    machineName: job.machine?.name ?? null,
                    quote: job.quoteAmount != null ? money(job.quoteAmount) : null,
                  };
                  return <BoardCard key={job.id} job={card} />;
                })}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
